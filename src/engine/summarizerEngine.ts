import { createWorker } from 'tesseract.js';
import { PDFDocument } from 'pdf-lib';
import type { CompiledDocument, OcrLanguageMode } from '../types/study';
import {
  extractWordBoxes,
  normalizeRecognizedText,
  preprocessCanvasForOcr,
} from './ocrPdfCompiler';
import { importExistingPdf } from './pdfImporter';
import { sfx } from '../audio/sfxEngine';

export type SummaryLanguage = 'auto' | 'en' | 'ar' | 'fr' | 'es' | 'de' | 'tr';
export type SummaryDensity = 'ultra' | 'concise' | 'detailed';
export type SummaryModel =
  | 'bitrix/bitrixgpt-5.5'
  | 'bitrix/bitrixgpt-5.6-agent'
  | 'bitrix/bitrixgpt-5.5-thinking';

export interface SummaryResult {
  id: string;
  title: string;
  language: SummaryLanguage;
  sourcePageCount: number;
  summaryPageCount: number;
  originalWordCount: number;
  summaryWordCount: number;
  pagesText: string[];
  pdfBytes: Uint8Array;
}

const STOP_WORDS = new Set([
  'the', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
  'do', 'does', 'did', 'a', 'an', 'and', 'or', 'but', 'if', 'then', 'else', 'when',
  'at', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'to', 'with', 'as', 'that',
  'this', 'these', 'those', 'it', 'its', 'they', 'their', 'we', 'our', 'you', 'your',
  'can', 'could', 'will', 'would', 'should', 'may', 'might', 'must', 'also', 'very',
  'من', 'في', 'على', 'إلى', 'عن', 'أن', 'إن', 'كان', 'كانت', 'هذا', 'هذه', 'التي', 'الذي',
  'مع', 'بين', 'أو', 'ثم', 'لا', 'ما', 'هو', 'هي', 'هم', 'كل', 'قد', 'لم', 'لن',
]);

/**
 * Extracts clean text from a mix of uploaded PDFs and image files.
 */
export async function extractSourceTextFromFiles(
  files: File[],
  ocrLang: OcrLanguageMode,
  onProgress: (stage: string, percent: number) => void
): Promise<{ text: string; sourcePageCount: number; title: string }> {
  const chunks: string[] = [];
  let totalPages = 0;
  const title = files[0]?.name.replace(/\.[^.]+$/, '') || 'Study_Summary';

  const pdfFiles = files.filter(
    (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
  );
  const imageFiles = files.filter((f) => f.type.startsWith('image/'));

  for (let i = 0; i < pdfFiles.length; i++) {
    const pdf = pdfFiles[i];
    const doc = await importExistingPdf(pdf, ocrLang, {
      onTicker: (stage, _cur, _tot, pct) => {
        onProgress(`PDF ${i + 1}/${pdfFiles.length}: ${stage}`, Math.round(pct * 0.55));
      },
    });
    totalPages += doc.pages.length;
    chunks.push(doc.pages.map((p) => p.fullText).join('\n\n'));
  }

  if (imageFiles.length > 0) {
    onProgress(`Initializing OCR (${ocrLang.toUpperCase()})...`, 10);
    let activeIdx = 0;
    const worker = await createWorker(ocrLang, 1, {
      logger: (msg) => {
        if (msg.status === 'recognizing text') {
          const pct = Math.round(
            ((activeIdx + (msg.progress ?? 0)) / imageFiles.length) * 55 + 10
          );
          onProgress(
            `Scanning image ${activeIdx + 1}/${imageFiles.length} (${Math.round(
              (msg.progress ?? 0) * 100
            )}%)...`,
            pct
          );
        }
      },
    });

    try {
      for (let i = 0; i < imageFiles.length; i++) {
        activeIdx = i;
        const bitmap = await createImageBitmap(imageFiles[i]);
        const scale = Math.min(1, 2200 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        }
        bitmap.close();

        const pre = preprocessCanvasForOcr(canvas);
        const { data } = await worker.recognize(pre.dataUrl, {}, { blocks: true, text: true });
        const words = extractWordBoxes(data, pre.width, pre.height);
        chunks.push(normalizeRecognizedText(data.text, words));
        totalPages += 1;
        sfx.playScannerTick();
      }
    } finally {
      await worker.terminate();
    }
  }

  return {
    text: chunks.join('\n\n').trim(),
    sourcePageCount: Math.max(1, totalPages),
    title,
  };
}

/**
 * Extractive key-sentence ranker (word frequency + definitions/formulas + position).
 */
function extractKeySentences(rawText: string, density: SummaryDensity): string[] {
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .trim();

  if (!normalized) return [];

  // Split into sentences (supports English & Arabic punctuation)
  const rawSentences = normalized
    .split(/(?<=[.!?؟])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 18 && /[\p{L}]/u.test(s));

  if (rawSentences.length === 0) return [normalized.slice(0, 500)];

  // Compute term frequencies
  const freq = new Map<string, number>();
  for (const s of rawSentences) {
    const tokens = s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
    for (const t of tokens) {
      if (!STOP_WORDS.has(t)) {
        freq.set(t, (freq.get(t) ?? 0) + 1);
      }
    }
  }

  const scored = rawSentences.map((sentence, idx) => {
    const tokens = sentence.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? [];
    let score = 0;
    for (const t of tokens) {
      score += freq.get(t) ?? 0;
    }
    score = tokens.length > 0 ? score / Math.sqrt(tokens.length) : 0;

    // Boost definitions, formulas, and numbered points
    if (/(:|=|\bis\b|\bare\b|\bmeans\b|\bdefined\b|تعريف|هو|هي)/i.test(sentence)) {
      score *= 1.35;
    }
    if (/^\d+[-.:)]/.test(sentence)) {
      score *= 1.25;
    }
    if (idx < 3) score *= 1.15;

    return { sentence, idx, score };
  });

  const targetCount =
    density === 'ultra'
      ? Math.min(8, Math.max(4, Math.ceil(rawSentences.length * 0.22)))
      : density === 'concise'
      ? Math.min(16, Math.max(6, Math.ceil(rawSentences.length * 0.38)))
      : Math.min(28, Math.max(10, Math.ceil(rawSentences.length * 0.58)));

  // Pick top sentences, then restore original reading order & deduplicate
  const top = [...scored]
    .sort((a, b) => b.score - a.score)
    .slice(0, targetCount)
    .sort((a, b) => a.idx - b.idx);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of top) {
    const key = item.sentence.toLowerCase().slice(0, 40);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(item.sentence);
    }
  }

  return unique;
}

function detectDominantLanguage(text: string): 'ar' | 'en' {
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latinChars = (text.match(/[a-zA-Z]/g) ?? []).length;
  return arabicChars > latinChars ? 'ar' : 'en';
}

/**
 * Translates summary bullets to the user's chosen language when needed.
 */
async function translateSentencesIfNeeded(
  sentences: string[],
  targetLang: SummaryLanguage
): Promise<string[]> {
  if (targetLang === 'auto' || sentences.length === 0) return sentences;
  const sourceLang = detectDominantLanguage(sentences.join(' '));
  if (sourceLang === targetLang) return sentences;

  try {
    const joined = sentences.join('\n');
    // Split into <= 1400 char chunks for reliable translation requests
    const translatedChunks: string[] = [];
    for (let i = 0; i < joined.length; i += 1400) {
      const slice = joined.slice(i, i + 1400);
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
        targetLang
      )}&dt=t&q=${encodeURIComponent(slice)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Translation unavailable');
      const data = (await res.json()) as Array<Array<[string]>>;
      const chunkText = (data[0] ?? []).map((seg) => seg[0]).join('');
      translatedChunks.push(chunkText);
    }
    return translatedChunks
      .join('')
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
  } catch {
    // Graceful fallback if offline
    return sentences;
  }
}

async function summarizeWithVibeCode(
  text: string,
  language: SummaryLanguage,
  density: SummaryDensity,
  model: SummaryModel
): Promise<string[]> {
  const response = await fetch('/api/vibe/summarize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language, density, model }),
  });
  const payload = (await response.json()) as { bullets?: unknown; error?: string };
  if (!response.ok) throw new Error(payload.error || 'VibeCode summarization failed.');
  const bullets = Array.isArray(payload.bullets)
    ? payload.bullets.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : [];
  if (bullets.length === 0) throw new Error('VibeCode returned an empty summary.');
  return bullets;
}

/**
 * Packs summary bullets into the least amount of crisp A4 pages via high-DPI canvas -> pdf-lib
 * so English, Arabic (RTL), French, Spanish, German, and Turkish render cleanly.
 */
async function buildCompactSummaryPdf(
  title: string,
  bullets: string[],
  targetLang: SummaryLanguage
): Promise<{ pagesText: string[]; pdfBytes: Uint8Array }> {
  const isRtl =
    targetLang === 'ar' ||
    (targetLang === 'auto' && detectDominantLanguage(bullets.join(' ')) === 'ar');

  // Compact A4 canvas dimensions (2x DPI for sharp text)
  const pageW = 1190;
  const pageH = 1684;
  const marginX = 64;
  const marginTop = 70;
  const marginBottom = 64;
  const maxLineWidth = pageW - marginX * 2;
  const lineHeight = 32;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`${title} — Summary`);
  pdfDoc.setCreator('LUMEN // OCR Summarizer');

  const pagesText: string[] = [];

  const createPageCanvas = (pageNum: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = pageW;
    canvas.height = pageH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageW, pageH);

    // Minimalist header bar
    ctx.fillStyle = '#09090b';
    ctx.fillRect(marginX, marginTop - 22, maxLineWidth, 3);

    ctx.fillStyle = '#09090b';
    ctx.font = 'bold 28px "Inter", "Noto Sans Arabic", sans-serif';
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    const headerTitle = pageNum === 1 ? `${title} — Summary` : `${title} (cont.)`;
    ctx.fillText(headerTitle, isRtl ? pageW - marginX : marginX, marginTop + 14);

    ctx.fillStyle = '#71717a';
    ctx.font = '18px "JetBrains Mono", monospace';
    ctx.textAlign = isRtl ? 'left' : 'right';
    ctx.fillText(`P.${pageNum}`, isRtl ? marginX : pageW - marginX, marginTop + 14);

    return { canvas, ctx, cursorY: marginTop + 62 };
  };

  let pageNum = 1;
  let { canvas, ctx, cursorY } = createPageCanvas(pageNum);
  let currentPageLines: string[] = [];

  const flushPage = async () => {
    pagesText.push(currentPageLines.join('\n'));
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.92)
    );
    const jpg = await pdfDoc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const pdfPage = pdfDoc.addPage([595, 842]);
    pdfPage.drawImage(jpg, { x: 0, y: 0, width: 595, height: 842 });
  };

  ctx.font = '22px "Inter", "Noto Sans Arabic", sans-serif';
  ctx.fillStyle = '#18181b';
  ctx.textAlign = isRtl ? 'right' : 'left';
  ctx.direction = isRtl ? 'rtl' : 'ltr';

  for (const bullet of bullets) {
    const prefixed = `• ${bullet}`;

    const words = prefixed.split(' ');
    let line = '';
    const wrappedLines: string[] = [];

    for (const word of words) {
      const testLine = line ? `${line} ${word}` : word;
      if (ctx.measureText(testLine).width > maxLineWidth && line) {
        wrappedLines.push(line);
        line = word;
      } else {
        line = testLine;
      }
    }
    if (line) wrappedLines.push(line);

    const blockHeight = wrappedLines.length * lineHeight + 12;
    if (cursorY + blockHeight > pageH - marginBottom) {
      await flushPage();
      pageNum += 1;
      ({ canvas, ctx, cursorY } = createPageCanvas(pageNum));
      ctx.font = '22px "Inter", "Noto Sans Arabic", sans-serif';
      ctx.fillStyle = '#18181b';
      ctx.textAlign = isRtl ? 'right' : 'left';
      ctx.direction = isRtl ? 'rtl' : 'ltr';
      currentPageLines = [prefixed];
    } else {
      currentPageLines.push(prefixed);
    }

    for (const wLine of wrappedLines) {
      ctx.fillText(wLine, isRtl ? pageW - marginX : marginX, cursorY);
      cursorY += lineHeight;
    }
    cursorY += 10;
  }

  await flushPage();
  const pdfBytes = await pdfDoc.save();
  return { pagesText, pdfBytes };
}

export async function summarizeFilesOrDoc(
  options: {
    files?: File[];
    existingDoc?: CompiledDocument | null;
    ocrLang: OcrLanguageMode;
    targetLang: SummaryLanguage;
    density: SummaryDensity;
    model: SummaryModel;
  },
  onProgress: (stage: string, percent: number) => void
): Promise<SummaryResult> {
  let rawText = '';
  let sourcePageCount = 1;
  let title = 'Study_Summary';

  if (options.files && options.files.length > 0) {
    const extracted = await extractSourceTextFromFiles(
      options.files,
      options.ocrLang,
      onProgress
    );
    rawText = extracted.text;
    sourcePageCount = extracted.sourcePageCount;
    title = extracted.title;
  } else if (options.existingDoc) {
    rawText = options.existingDoc.pages.map((p) => p.fullText).join('\n\n');
    sourcePageCount = options.existingDoc.pages.length;
    title = options.existingDoc.title;
  }

  if (!rawText.trim()) {
    throw new Error('No readable text found in the uploaded files.');
  }

  onProgress('Asking VibeCode to extract exam-ready concepts...', 72);
  let localizedBullets: string[];
  try {
    localizedBullets = await summarizeWithVibeCode(
      rawText,
      options.targetLang,
      options.density,
      options.model
    );
  } catch (err) {
    console.warn('VibeCode unavailable; using local extractive fallback.', err);
    onProgress('VibeCode unavailable — using local summary fallback...', 78);
    const keySentences = extractKeySentences(rawText, options.density);
    localizedBullets = await translateSentencesIfNeeded(keySentences, options.targetLang);
  }

  onProgress('Packing into minimum-page PDF...', 94);
  const { pagesText, pdfBytes } = await buildCompactSummaryPdf(
    title,
    localizedBullets,
    options.targetLang
  );

  onProgress('Summary ready!', 100);
  sfx.playPdfReadyChime();

  const originalWordCount = rawText.split(/\s+/).filter(Boolean).length;
  const summaryWordCount = localizedBullets
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;

  return {
    id: `sum-${Date.now()}`,
    title,
    language: options.targetLang,
    sourcePageCount,
    summaryPageCount: pagesText.length,
    originalWordCount,
    summaryWordCount,
    pagesText,
    pdfBytes,
  };
}
