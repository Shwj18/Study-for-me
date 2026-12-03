import { createWorker } from 'tesseract.js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type {
  CompiledDocument,
  CompiledPageMeta,
  LessonHeading,
  OcrLanguageMode,
  OcrWordBox,
  PageItem,
} from '../types/study';
import { sfx } from '../audio/sfxEngine';

interface NormalizedImage {
  ocrDataUrl: string;
  ocrWidth: number;
  ocrHeight: number;
  jpegBytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * Computes Otsu's optimal global threshold from a 256-bin grayscale histogram.
 */
function computeOtsuThreshold(histogram: Uint32Array, totalPixels: number): number {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * histogram[i];

  let sumB = 0;
  let wB = 0;
  let maxVariance = 0;
  let threshold = 160;

  for (let t = 0; t < 256; t++) {
    wB += histogram[t];
    if (wB === 0) continue;
    const wF = totalPixels - wB;
    if (wF === 0) break;

    sumB += t * histogram[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const betweenVar = wB * wF * (mB - mF) * (mB - mF);

    if (betweenVar > maxVariance) {
      maxVariance = betweenVar;
      threshold = t;
    }
  }

  return threshold;
}

export interface PreprocessedOcrImage {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Preprocesses a canvas ONLY for OCR input (original clean image is preserved for the PDF):
 * 1. Upscales low-res scans (< 1600px) up to 2x for crisp small text & Arabic diacritics.
 * 2. Converts to grayscale + applies Otsu-guided soft-knee thresholding to suppress diagonal watermarks.
 * 3. Applies a light 3x3 sharpening pass to enhance faint handwriting/print strokes.
 */
export function preprocessCanvasForOcr(sourceCanvas: HTMLCanvasElement): PreprocessedOcrImage {
  const scale = sourceCanvas.width < 1600 ? Math.min(2, 1600 / sourceCanvas.width) : 1;
  const w = Math.round(sourceCanvas.width * scale);
  const h = Math.round(sourceCanvas.height * scale);

  const ocrCanvas = document.createElement('canvas');
  ocrCanvas.width = w;
  ocrCanvas.height = h;
  const ctx = ocrCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      dataUrl: sourceCanvas.toDataURL('image/png'),
      width: sourceCanvas.width,
      height: sourceCanvas.height,
    };
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(sourceCanvas, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const totalPixels = w * h;
  const gray = new Uint8Array(totalPixels);
  const histogram = new Uint32Array(256);

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lum = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    gray[p] = lum;
    histogram[lum]++;
  }

  const otsu = computeOtsuThreshold(histogram, totalPixels);
  const whiteCut = Math.min(242, Math.max(130, otsu * 0.92));
  const blackCut = Math.max(20, otsu * 0.52);
  const span = Math.max(1, whiteCut - blackCut);

  // Soft-knee contrast stretch: fades light watermarks to 255 while keeping dark text sharp
  const stretched = new Uint8Array(totalPixels);
  for (let p = 0; p < totalPixels; p++) {
    const v = gray[p];
    if (v >= whiteCut) {
      stretched[p] = 255;
    } else if (v <= blackCut) {
      stretched[p] = 0;
    } else {
      stretched[p] = Math.round(((v - blackCut) / span) * 255);
    }
  }

  // Subtle 3x3 sharpening pass (keeps borders untouched)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const center = stretched[idx];
      const neighbors =
        stretched[idx - 1] +
        stretched[idx + 1] +
        stretched[idx - w] +
        stretched[idx + w];
      const sharp = Math.max(0, Math.min(255, Math.round(center * 1.36 - neighbors * 0.09)));
      const outIdx = idx * 4;
      data[outIdx] = sharp;
      data[outIdx + 1] = sharp;
      data[outIdx + 2] = sharp;
      data[outIdx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return {
    dataUrl: ocrCanvas.toDataURL('image/png'),
    width: w,
    height: h,
  };
}

/**
 * Renders an image file onto an offscreen canvas with the specified rotation,
 * exports a clean JPEG for PDF embedding, and produces a preprocessed PNG for OCR.
 */
async function normalizeImageWithRotation(
  file: File,
  rotation: 0 | 90 | 180 | 270
): Promise<NormalizedImage> {
  const bitmap = await createImageBitmap(file);
  const swap = rotation === 90 || rotation === 270;
  const width = swap ? bitmap.height : bitmap.width;
  const height = swap ? bitmap.width : bitmap.height;

  const maxDim = 2200;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const targetW = Math.round(width * scale);
  const targetH = Math.round(height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);

  ctx.save();
  ctx.translate(targetW / 2, targetH / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  const drawW = swap ? targetH : targetW;
  const drawH = swap ? targetW : targetH;
  ctx.drawImage(bitmap, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
  bitmap.close();

  const preprocessed = preprocessCanvasForOcr(canvas);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode JPEG'))),
      'image/jpeg',
      0.9
    );
  });
  const jpegBytes = new Uint8Array(await blob.arrayBuffer());

  return {
    ocrDataUrl: preprocessed.dataUrl,
    ocrWidth: preprocessed.width,
    ocrHeight: preprocessed.height,
    jpegBytes,
    width: targetW,
    height: targetH,
  };
}

/**
 * Filters out low-confidence watermark/symbol noise tokens while keeping valid words & numbers.
 */
function isValidOcrToken(text: string, confidence: number): boolean {
  const cleaned = text.trim();
  if (!cleaned) return false;

  // Reject pure symbol/pipe/underscore garbage
  const hasWordChar = /[\p{L}\p{N}]/u.test(cleaned);
  if (!hasWordChar) return false;

  // Reject single-char non-numeric noise unless high confidence
  if (cleaned.length === 1 && !/\d/.test(cleaned) && confidence < 75) return false;

  // Reject low-confidence tokens unless they are clean 2+ char alphanumeric/Arabic words
  if (confidence < 45) {
    const cleanWord = /^[\p{L}\p{N}]{2,}$/u.test(cleaned);
    if (!cleanWord || confidence < 30) return false;
  }

  return true;
}

/**
 * Extracts normalized, noise-filtered word bounding boxes from Tesseract.js RecognizeResult.
 */
export function extractWordBoxes(
  data: Awaited<ReturnType<Awaited<ReturnType<typeof createWorker>>['recognize']>>['data'],
  imgWidth: number,
  imgHeight: number
): OcrWordBox[] {
  const words: OcrWordBox[] = [];
  const blocks = data.blocks ?? [];

  for (const block of blocks) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        const lineH = line.bbox ? (line.bbox.y1 - line.bbox.y0) / imgHeight : 0.02;
        for (const w of line.words ?? []) {
          const text = (w.text ?? '').replace(/\s+/g, ' ').trim();
          const confidence = w.confidence ?? 0;
          if (!w.bbox || !isValidOcrToken(text, confidence)) continue;

          const x = Math.max(0, w.bbox.x0 / imgWidth);
          const y = Math.max(0, w.bbox.y0 / imgHeight);
          const width = Math.max(0.002, (w.bbox.x1 - w.bbox.x0) / imgWidth);
          const height = Math.max(0.004, (w.bbox.y1 - w.bbox.y0) / imgHeight);
          words.push({
            text,
            x,
            y,
            w: width,
            h: height,
            confidence,
            lineHeightRatio: lineH,
          });
        }
      }
    }
  }

  return words;
}

/**
 * Normalizes whitespace and joins broken hyphenated line wraps for cleaner search snippets.
 */
export function normalizeOcrText(words: OcrWordBox[]): string {
  return words
    .map((w) => w.text)
    .join(' ')
    .replace(/-\s+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Keeps Tesseract's line/paragraph order for downstream summarization while
 * applying conservative cleanup to OCR whitespace and line-wrap hyphens.
 */
export function normalizeRecognizedText(rawText: string, fallbackWords: OcrWordBox[] = []): string {
  const source = rawText.trim() || normalizeOcrText(fallbackWords);
  return source
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/-\n(?=[\p{L}\p{N}])/gu, '')
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

/**
 * Heuristic detector for chapter/lesson headings based on relative font height and keywords.
 */
export function detectHeadingsOnPage(words: OcrWordBox[], pageNumber: number): LessonHeading[] {
  if (words.length === 0) return [];

  const heights = words.map((w) => w.lineHeightRatio).sort((a, b) => a - b);
  const medianH = heights[Math.floor(heights.length / 2)] || 0.018;

  // Group words into horizontal lines using vertical center proximity
  const sortedByY = [...words].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: OcrWordBox[][] = [];

  for (const word of sortedByY) {
    const wordCenterY = word.y + word.h * 0.5;
    const matchLine = lines.find((line) => {
      const ref = line[0];
      const refCenterY = ref.y + ref.h * 0.5;
      const tol = Math.max(medianH * 0.75, Math.max(ref.h, word.h) * 0.55);
      return Math.abs(wordCenterY - refCenterY) <= tol;
    });
    if (matchLine) {
      matchLine.push(word);
    } else {
      lines.push([word]);
    }
  }

  const headings: LessonHeading[] = [];
  const keywordRegex =
    /^(?:(?:chapter|unit|lesson|module|section|part|lecture|topic|الدرس|الفصل|الوحدة|الباب)\b|\d+\s*[-.:)]\s*[\p{L}])/iu;

  for (const rawLine of lines) {
    const line = [...rawLine].sort((a, b) => a.x - b.x);
    if (line.length === 0 || line.length > 10) continue;

    const text = line.map((w) => w.text).join(' ').replace(/\s+/g, ' ').trim();
    if (text.length < 4 || text.length > 75) continue;
    if (!/[\p{L}]/u.test(text)) continue;

    // Skip sentence fragments starting with lowercase or ending with sentence punctuation
    if (/^[a-z]/.test(text)) continue;
    if (/[.,;]$/.test(text)) continue;

    const avgConfidence =
      line.reduce((acc, w) => acc + (w.confidence ?? 0), 0) / line.length;
    if (avgConfidence < 55) continue;

    const avgLineH = line.reduce((acc, w) => acc + w.lineHeightRatio, 0) / line.length;
    const isLarge = avgLineH >= medianH * 1.35 && avgLineH > 0.022;
    const matchesKeyword = keywordRegex.test(text);

    // Require at least 2 words unless it explicitly matches a chapter/lesson pattern
    if ((isLarge && line.length >= 2) || matchesKeyword) {
      headings.push({
        id: `h-${pageNumber}-${headings.length}`,
        title: text,
        pageNumber,
        yRatio: line[0].y,
      });
    }
  }

  return headings.slice(0, 4);
}

/**
 * WinAnsi safe filter for pdf-lib StandardFonts.Helvetica so non-Latin glyphs
 * never throw during PDF text-layer embedding.
 */
export function toWinAnsiSafe(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '');
}

export interface CompileCallbacks {
  onPageState: (pageId: string, status: PageItem['status'], progress: number) => void;
  onTicker: (stage: string, currentPage: number, totalPages: number, percent: number) => void;
}

export async function compileSearchablePdf(
  pages: PageItem[],
  languageMode: OcrLanguageMode,
  title: string,
  callbacks: CompileCallbacks
): Promise<CompiledDocument> {
  const totalPages = pages.length;
  callbacks.onTicker(`Initializing OCR engine (${languageMode.toUpperCase()})...`, 0, totalPages, 3);

  let activePageIdx = 0;
  const worker = await createWorker(languageMode, 1, {
    logger: (msg) => {
      if (msg.status === 'recognizing text' && pages[activePageIdx]) {
        const pct = Math.round((msg.progress ?? 0) * 100);
        callbacks.onPageState(pages[activePageIdx].id, 'scanning', pct);
        const overall = Math.round(((activePageIdx + (msg.progress ?? 0)) / totalPages) * 90) + 5;
        callbacks.onTicker(
          `Extracting text layer: Page ${activePageIdx + 1}/${totalPages} (${pct}%)`,
          activePageIdx + 1,
          totalPages,
          overall
        );
      }
    },
  });

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(title);
  pdfDoc.setCreator('LUMEN Zero-Bloat OCR Study Studio');
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

  const compiledPages: CompiledPageMeta[] = [];
  const allHeadings: LessonHeading[] = [];

  try {
    for (let i = 0; i < totalPages; i++) {
      activePageIdx = i;
      const item = pages[i];
      callbacks.onPageState(item.id, 'scanning', 5);
      callbacks.onTicker(
        `Enhancing & scanning Page ${i + 1}/${totalPages}...`,
        i + 1,
        totalPages,
        Math.round((i / totalPages) * 90) + 5
      );

      const normalized = await normalizeImageWithRotation(item.file, item.rotation);

      const { data } = await worker.recognize(normalized.ocrDataUrl, {}, { blocks: true, text: true });
      const words = extractWordBoxes(data, normalized.ocrWidth, normalized.ocrHeight);
      const fullText = normalizeRecognizedText(data.text, words);

      sfx.playScannerTick();

      const pageWidth = normalized.width * 0.75;
      const pageHeight = normalized.height * 0.75;
      const pdfPage = pdfDoc.addPage([pageWidth, pageHeight]);
      const jpgImage = await pdfDoc.embedJpg(normalized.jpegBytes);

      pdfPage.drawImage(jpgImage, {
        x: 0,
        y: 0,
        width: pageWidth,
        height: pageHeight,
      });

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
          // Ignore individual unencodable glyph clusters
        }
      }

      const pageNumber = i + 1;
      compiledPages.push({
        pageNumber,
        width: pageWidth,
        height: pageHeight,
        words,
        fullText,
      });

      allHeadings.push(...detectHeadingsOnPage(words, pageNumber));
      callbacks.onPageState(item.id, 'done', 100);
    }
  } finally {
    await worker.terminate();
  }

  callbacks.onTicker('Compiling searchable PDF binary...', totalPages, totalPages, 96);
  const pdfBytes = await pdfDoc.save();
  callbacks.onTicker('Ready!', totalPages, totalPages, 100);
  sfx.playPdfReadyChime();

  return {
    id: `doc-${Date.now()}`,
    title,
    createdAt: Date.now(),
    pdfBytes,
    pages: compiledPages,
    headings: allHeadings,
    languageMode,
  };
}
