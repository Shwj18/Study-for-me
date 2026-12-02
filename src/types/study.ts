export type OcrLanguageMode = 'eng+ara' | 'eng' | 'ara';

export interface OcrWordBox {
  text: string;
  /** Normalized coordinates (0..1) relative to page image width & height */
  x: number;
  y: number;
  w: number;
  h: number;
  confidence: number;
  lineHeightRatio: number;
}

export interface LessonHeading {
  id: string;
  title: string;
  pageNumber: number;
  yRatio: number;
}

export interface PageItem {
  id: string;
  name: string;
  previewUrl: string;
  file: File;
  rotation: 0 | 90 | 180 | 270;
  status: 'pending' | 'scanning' | 'done' | 'error';
  ocrProgress: number;
  words?: OcrWordBox[];
  fullText?: string;
}

export interface CompiledPageMeta {
  pageNumber: number;
  width: number;
  height: number;
  words: OcrWordBox[];
  fullText: string;
}

export interface CompiledDocument {
  id: string;
  title: string;
  createdAt: number;
  pdfBytes: Uint8Array;
  pages: CompiledPageMeta[];
  headings: LessonHeading[];
  languageMode: OcrLanguageMode;
}

export interface SearchMatch {
  id: string;
  pageNumber: number;
  snippet: string;
  matchedText: string;
  boxes: OcrWordBox[];
  score: number;
}

export interface OcrStatusTicker {
  active: boolean;
  currentPage: number;
  totalPages: number;
  stage: string;
  percent: number;
}

export type AuthProvider = 'google' | 'github' | 'email';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  provider: AuthProvider;
  createdAt: number;
}

