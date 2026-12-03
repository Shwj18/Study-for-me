import * as pdfjsLib from 'pdfjs-dist';
import { createWorker } from 'tesseract.js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type {
  CompiledDocument,
  CompiledPageMeta,
  LessonHeading,
  OcrLanguageMode,
  OcrWordBox,
} from '../types/study';
import {
  detectHeadingsOnPage,
  extractWordBoxes,
  normalizeRecognizedText,
  normalizeOcrText,
  preprocessCanvasForOcr,
  toWinAnsiSafe,
} from './ocrPdfCompiler';
import { sfx } from '../audio/sfxEngine';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export interface ImportPdfCallbacks {
  onTicker: (stage: string, currentPage: number, totalPages: number, percent: number) => void;
}

/**
 * Imports an existing PDF file:
 * 1. Extracts any embedded text layer + word coordinates via pdfjs-dist.
 * 2. Smart Fallback: if the PDF is scanned/image-only (< 15 chars/page avg),
 *    runs preprocessed Tesseract.js OCR on rendered pages and embeds a searchable text layer.
 */
export async function importExistingPdf(
  file: File,
  languageMode: OcrLanguageMode,
  callbacks: ImportPdfCallbacks
): Promise<CompiledDocument> {
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const title = file.name.replace(/\.pdf$/i, '') || 'Imported_Document';

  callbacks.onTicker('Reading PDF structure & text layer...', 0, 1, 8);
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(rawBytes) });
  const pdfProxy = await loadingTask.promise;
  const totalPages = pdfProxy.numPages;

  const extractedPages: CompiledPageMeta[] = [];
  const allHeadings: LessonHeading[] = [];
  let totalChars = 0;

  for (let i = 1; i <= totalPages; i++) {
    const page = await pdfProxy.getPage(i);
    const viewport = page.getViewport({ scale: 1 });
    const textContent = await page.getTextContent();

    const words: OcrWordBox[] = [];
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str.trim()) continue;
      const str = item.str.replace(/\s+/g, ' ').trim();
      const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
      const fontHeight = Math.max(6, Math.hypot(tx[2], tx[3]) || item.height || 12);
      const itemW = Math.max(4, item.width || str.length * fontHeight * 0.5);

      const normX = Math.max(0, Math.min(0.98, tx[4] / viewport.width));
      const normH = Math.max(0.008, Math.min(0.15, fontHeight / viewport.height));
      const normY = Math.max(
        0,
        Math.min(0.98, (tx[5] - fontHeight * 0.85) / viewport.height)
      );
      const normW = Math.max(0.004, Math.min(1 - normX, itemW / viewport.width));

      // Split multi-word text runs proportionally across bounding box
      const parts = str.split(' ').filter(Boolean);
      const totalLen = Math.max(1, str.length);
      let cursorX = normX;

      for (const part of parts) {
        const partW = (part.length / totalLen) * normW;
        words.push({
          text: part,
          x: cursorX,
          y: normY,
          w: Math.max(0.003, partW),
          h: normH,
          confidence: 99,
          lineHeightRatio: normH,
        });
        cursorX += ((part.length + 1) / totalLen) * normW;
      }
    }

    const fullText = normalizeOcrText(words);
    totalChars += fullText.length;

    extractedPages.push({
      pageNumber: i,
      width: viewport.width,
      height: viewport.height,
      words,
      fullText,
    });
    allHeadings.push(...detectHeadingsOnPage(words, i));
  }

  // If PDF already has a real embedded text layer, return immediately
  const avgCharsPerPage = totalChars / Math.max(1, totalPages);
  if (avgCharsPerPage >= 15) {
    callbacks.onTicker('Text layer indexed!', totalPages, totalPages, 100);
    await loadingTask.destroy();
    sfx.playPdfReadyChime();

    return {
      id: `doc-${Date.now()}`,
      title,
      createdAt: Date.now(),
      pdfBytes: rawBytes,
      pages: extractedPages,
      headings: allHeadings,
      languageMode,
    };
  }

  // Smart Fallback: Scanned / image-only PDF -> render & run preprocessed OCR
  callbacks.onTicker(
    `No text layer detected — running OCR (${languageMode.toUpperCase()})...`,
    1,
    totalPages,
    12
  );

  let activePageIdx = 0;
  const worker = await createWorker(languageMode, 1, {
    logger: (msg) => {
      if (msg.status === 'recognizing text') {
        const pct = Math.round((msg.progress ?? 0) * 100);
        const overall = Math.round(((activePageIdx + (msg.progress ?? 0)) / totalPages) * 82) + 14;
        callbacks.onTicker(
          `OCR fallback: Page ${activePageIdx + 1}/${totalPages} (${pct}%)`,
          activePageIdx + 1,
          totalPages,
          overall
        );
      }
    },
  });

  const pdfDoc = await PDFDocument.load(rawBytes);
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const ocrPages: CompiledPageMeta[] = [];
  const ocrHeadings: LessonHeading[] = [];

  try {
    const pdfLibPages = pdfDoc.getPages();
    for (let i = 0; i < totalPages; i++) {
      activePageIdx = i;
      const page = await pdfProxy.getPage(i + 1);
      const viewport = page.getViewport({ scale: 2 });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable');

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      const preprocessed = preprocessCanvasForOcr(canvas);

      const { data } = await worker.recognize(preprocessed.dataUrl, {}, { blocks: true, text: true });
      const words = extractWordBoxes(data, preprocessed.width, preprocessed.height);
      const fullText = normalizeRecognizedText(data.text, words);
      sfx.playScannerTick();

      const pdfPage = pdfLibPages[i];
      const { width: pageWidth, height: pageHeight } = pdfPage.getSize();
      for (const word of words) {
        const safeText = toWinAnsiSafe(word.text);
        if (!safeText) continue;
        const fontSize = Math.max(4, Math.min(72, word.h * pageHeight * 0.85));
        const pdfX = word.x * pageWidth;
        const pdfY = pageHeight - (word.y + word.h * 0.85) * pageHeight;
        try {
          pdfPage.drawText(safeText, {
            x: Math.max(0, pdfX),
            y: Math.max(0, pdfY),
            size: fontSize,
            font: helvetica,
            color: rgb(0, 0, 0),
            opacity: 0,
          });
        } catch {
          // ignore unencodable glyphs
        }
      }

      const pageNumber = i + 1;
      ocrPages.push({
        pageNumber,
        width: pageWidth,
        height: pageHeight,
        words,
        fullText,
      });
      ocrHeadings.push(...detectHeadingsOnPage(words, pageNumber));
    }
  } finally {
    await worker.terminate();
    await loadingTask.destroy();
  }

  callbacks.onTicker('Saving searchable PDF...', totalPages, totalPages, 98);
  const updatedBytes = await pdfDoc.save();
  callbacks.onTicker('Ready!', totalPages, totalPages, 100);
  sfx.playPdfReadyChime();

  return {
    id: `doc-${Date.now()}`,
    title,
    createdAt: Date.now(),
    pdfBytes: updatedBytes,
    pages: ocrPages,
    headings: ocrHeadings,
    languageMode,
  };
}
