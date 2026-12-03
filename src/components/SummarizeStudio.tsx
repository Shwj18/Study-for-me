import React, { useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileUp,
  Sparkles,
  Download,
  Languages,
  Layers,
  Copy,
  Check,
  Terminal,
  FileText,
  X,
  BookOpen,
} from 'lucide-react';
import type { CompiledDocument, OcrLanguageMode } from '../types/study';
import type {
  SummaryDensity,
  SummaryLanguage,
  SummaryResult,
  SummaryModel,
} from '../engine/summarizerEngine';
import { CyberGlowButton, UiverseRadarLoader } from './UiverseElements';
import { sfx } from '../audio/sfxEngine';

interface SummarizeStudioProps {
  ocrLang: OcrLanguageMode;
  activeDoc: CompiledDocument | null;
}

const TARGET_LANGUAGES: Array<{ value: SummaryLanguage; label: string }> = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'Arabic (العربية)' },
  { value: 'auto', label: 'Auto (Match Source)' },
  { value: 'fr', label: 'French (Français)' },
  { value: 'es', label: 'Spanish (Español)' },
  { value: 'de', label: 'German (Deutsch)' },
  { value: 'tr', label: 'Turkish (Türkçe)' },
];

const SUMMARY_MODELS: Array<{ value: SummaryModel; label: string; hint: string }> = [
  { value: 'bitrix/bitrixgpt-5.5', label: 'BitrixGPT 5.5', hint: 'Fast + balanced' },
  { value: 'bitrix/bitrixgpt-5.6-agent', label: 'BitrixGPT 5.6 Agent', hint: 'Long-context agent' },
  { value: 'bitrix/bitrixgpt-5.5-thinking', label: 'BitrixGPT 5.5 Thinking', hint: 'Deep reasoning' },
];

export const SummarizeStudio: React.FC<SummarizeStudioProps> = ({
  ocrLang,
  activeDoc,
}) => {
  const [files, setFiles] = useState<File[]>([]);
  const [targetLang, setTargetLang] = useState<SummaryLanguage>('en');
  const [density, setDensity] = useState<SummaryDensity>('ultra');
  const [model, setModel] = useState<SummaryModel>('bitrix/bitrixgpt-5.5');
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [ticker, setTicker] = useState({ stage: '', percent: 0 });
  const [result, setResult] = useState<SummaryResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const addFiles = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const valid = Array.from(list).filter(
      (f) =>
        f.type.startsWith('image/') ||
        f.type === 'application/pdf' ||
        f.name.toLowerCase().endsWith('.pdf')
    );
    if (valid.length === 0) return;
    sfx.playDropWhoosh();
    setErrorMsg(null);
    setFiles((prev) => [...prev, ...valid]);
  };

  const downloadSummaryPdf = (summary: SummaryResult) => {
    const blob = new Blob([new Uint8Array(summary.pdfBytes)], {
      type: 'application/pdf',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${summary.title.replace(/\s+/g, '_')}_Summary.pdf`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const runSummarize = async (useActiveDoc = false) => {
    if (loading) return;
    if (!useActiveDoc && files.length === 0) return;

    setLoading(true);
    setErrorMsg(null);
    sfx.playJumpClick();
    setTicker({ stage: 'Preparing files for summarization...', percent: 5 });

    try {
      const { summarizeFilesOrDoc } = await import('../engine/summarizerEngine');
      const res = await summarizeFilesOrDoc(
        {
          files: useActiveDoc ? undefined : files,
          existingDoc: useActiveDoc ? activeDoc : null,
          ocrLang,
          targetLang,
          density,
          model,
        },
        (stage, percent) => setTicker({ stage, percent })
      );
      setResult(res);
      // Deliver the summarized PDF immediately after generation.
      downloadSummaryPdf(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Summarization failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadSummaryPdf = () => {
    if (!result) return;
    sfx.playJumpClick();
    downloadSummaryPdf(result);
  };

  const handleCopy = async () => {
    if (!result) return;
    sfx.playJumpClick();
    await navigator.clipboard.writeText(result.pagesText.join('\n\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const reductionPct = result
    ? Math.max(
        0,
        Math.round((1 - result.summaryWordCount / Math.max(1, result.originalWordCount)) * 100)
      )
    : 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Upload & Options Card */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          addFiles(e.dataTransfer.files);
        }}
        className={`rounded-2xl border p-6 transition-all backdrop-blur-xl ${
          isDragging
            ? 'border-cyan-400/80 bg-cyan-950/20 shadow-[0_0_35px_rgba(34,211,238,0.16)]'
            : 'border-white/10 bg-zinc-950/75'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/*,application/pdf,.pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="uiverse-holo-badge inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-violet-500/35 text-violet-200 font-mono text-[11px] uppercase tracking-wider mb-2">
              <Sparkles className="w-3 h-3 text-violet-300" />
              <span>Minimum-Page Study Summarizer</span>
            </div>
            <h2 className="text-lg md:text-xl font-semibold text-zinc-100">
              Upload photos or PDFs to summarize
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Extracts key concepts, definitions &amp; formulas in your chosen language, packed into the least number of pages.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <CyberGlowButton
              type="button"
              onClick={() => {
                sfx.playJumpClick();
                inputRef.current?.click();
              }}
              innerClassName="px-4 py-2 text-xs font-medium"
            >
              <FileUp className="w-4 h-4 text-cyan-400" />
              <span>Select Photos / PDF</span>
            </CyberGlowButton>

            {activeDoc && (
              <button
                type="button"
                disabled={loading}
                onClick={() => void runSummarize(true)}
                className="uiverse-key-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-mono text-zinc-200 disabled:opacity-50 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-violet-400" />
                <span>Summarize Active PDF</span>
              </button>
            )}
          </div>
        </div>

        {/* Selected Files Chips */}
        {files.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {files.map((f, idx) => (
              <span
                key={`${f.name}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-white/10 bg-white/5 text-xs font-mono text-zinc-300"
              >
                <FileText className="w-3.5 h-3.5 text-cyan-400" />
                <span className="max-w-[180px] truncate">{f.name}</span>
                <button
                  type="button"
                  onClick={() =>
                    setFiles((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Language, Compression & Compile Controls */}
        <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5">
              <Languages className="w-3.5 h-3.5 text-cyan-400" />
              <span className="font-mono text-[11px] text-zinc-400">Output:</span>
              <select
                value={targetLang}
                onChange={(e) => {
                  sfx.playJumpClick();
                  setTargetLang(e.target.value as SummaryLanguage);
                }}
                disabled={loading}
                className="bg-transparent text-xs font-mono text-zinc-100 focus:outline-none cursor-pointer"
              >
                {TARGET_LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value} className="bg-zinc-950">
                    {l.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/20 bg-cyan-500/[0.04]">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              <span className="font-mono text-[11px] text-zinc-400">Model:</span>
              <select
                value={model}
                onChange={(e) => {
                  sfx.playJumpClick();
                  setModel(e.target.value as SummaryModel);
                }}
                disabled={loading}
                className="bg-transparent text-xs font-mono text-zinc-100 focus:outline-none cursor-pointer"
                title={SUMMARY_MODELS.find((item) => item.value === model)?.hint}
              >
                {SUMMARY_MODELS.map((item) => (
                  <option key={item.value} value={item.value} className="bg-zinc-950">
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 bg-white/5">
              <Layers className="w-3.5 h-3.5 text-violet-400" />
              <span className="font-mono text-[11px] text-zinc-400">Density:</span>
              <select
                value={density}
                onChange={(e) => {
                  sfx.playJumpClick();
                  setDensity(e.target.value as SummaryDensity);
                }}
                disabled={loading}
                className="bg-transparent text-xs font-mono text-zinc-100 focus:outline-none cursor-pointer"
              >
                <option value="ultra" className="bg-zinc-950">
                  Ultra-Compact (Min Pages)
                </option>
                <option value="concise" className="bg-zinc-950">
                  Concise
                </option>
                <option value="detailed" className="bg-zinc-950">
                  Detailed Key Points
                </option>
              </select>
            </div>
          </div>

          <CyberGlowButton
            type="button"
            disabled={loading || files.length === 0}
            onClick={() => void runSummarize(false)}
          >
            {loading ? (
              <UiverseRadarLoader size={16} />
            ) : (
              <Sparkles className="w-4 h-4 text-cyan-400" />
            )}
            <span>{loading ? 'Summarizing...' : 'Summarize in Min Pages'}</span>
          </CyberGlowButton>
        </div>
      </div>

      {/* Live Terminal Progress Ticker */}
      <AnimatePresence>
        {loading && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="rounded-xl border border-cyan-500/40 bg-zinc-950/90 p-3.5 shadow-[0_0_25px_rgba(34,211,238,0.12)]"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 font-mono text-xs text-cyan-300">
                <UiverseRadarLoader size={15} />
                <Terminal className="w-3.5 h-3.5" />
                <span>&gt; {ticker.stage}</span>
              </div>
              <span className="font-mono text-xs text-zinc-400">{ticker.percent}%</span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <motion.div
                className="uiverse-shimmer-bar h-full bg-gradient-to-r from-cyan-400 to-violet-400"
                initial={{ width: 0 }}
                animate={{ width: `${ticker.percent}%` }}
                transition={{ duration: 0.25 }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs font-mono text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Summary Output Pages */}
      {result && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-white/10 bg-zinc-950/80 backdrop-blur-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div>
              <h3 className="text-base font-semibold text-zinc-100">
                {result.title} — Summary
              </h3>
              <p className="font-mono text-[11px] text-cyan-300 mt-0.5">
                {result.sourcePageCount} source page{result.sourcePageCount > 1 ? 's' : ''} →{' '}
                {result.summaryPageCount} summary page{result.summaryPageCount > 1 ? 's' : ''} •{' '}
                {reductionPct}% shorter ({result.summaryWordCount} words)
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="uiverse-key-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono text-zinc-200 cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-zinc-400" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadSummaryPdf}
                className="uiverse-liquid-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-cyan-500 text-zinc-950 font-semibold text-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Summary PDF</span>
              </button>
            </div>
          </div>

          <div className="space-y-4">
            {result.pagesText.map((pageText, idx) => (
              <div
                key={idx}
                className="uiverse-bracket-card rounded-xl border border-white/10 bg-white/[0.02] p-4"
              >
                <div className="font-mono text-[10px] uppercase tracking-wider text-violet-300 mb-2">
                  Summary Page {idx + 1} / {result.pagesText.length}
                </div>
                <div
                  dir="auto"
                  className="text-sm text-zinc-200 leading-relaxed whitespace-pre-line"
                >
                  {pageText}
                </div>
              </div>
            ))}
          </div>
        </motion.div>
      )}
    </div>
  );
};
