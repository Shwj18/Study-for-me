import { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Search,
  Download,
  Sparkles,
  BookOpen,
  Plus,
  Terminal,
  Languages,
  Trash2,
  ArrowLeft,
  LogIn,
  FolderOpen,
  BookmarkCheck,
  BookmarkPlus,
  LogOut,
  ChevronDown,
  X,
  FilePlus2,
  FileUp,
  History,
  FileText,
} from 'lucide-react';
import { Dropzone3D } from './components/Dropzone3D';
import { PageCardGrid } from './components/PageCardGrid';
import { CommandSearchModal } from './components/CommandSearchModal';
import { PomodoroTimer } from './components/PomodoroTimer';
import { AuthModal } from './components/AuthModal';
import { LibraryDrawer } from './components/LibraryDrawer';
import { SummarizeStudio } from './components/SummarizeStudio';
import {
  CyberGlowButton,
  UiverseRadarLoader,
  UiversePulseDot,
  UiverseAudioWave,
} from './components/UiverseElements';
import { searchCompiledDocument } from './engine/searchEngine';
import { useAuthSession } from './hooks/useAuthSession';

const PdfViewer = lazy(() =>
  import('./components/PdfViewer').then((m) => ({ default: m.PdfViewer }))
);
import { loadCompiledSession, saveCompiledSession, clearCompiledSession } from './storage/sessionDb';
import {
  clearUserLibraryPdfs,
  deleteLibraryPdf,
  savePdfToLibrary,
} from './storage/libraryDb';
import { sfx } from './audio/sfxEngine';
import { createSampleStudyFile } from './engine/samplePage';
import type {
  CompiledDocument,
  OcrLanguageMode,
  OcrStatusTicker,
  OcrWordBox,
  PageItem,
  SearchMatch,
} from './types/study';

export function App() {
  const [pages, setPages] = useState<PageItem[]>([]);
  const [languageMode, setLanguageMode] = useState<OcrLanguageMode>('eng+ara');
  const [docTitle, setDocTitle] = useState('Study_Notes_Compiled');
  const [compiledDoc, setCompiledDoc] = useState<CompiledDocument | null>(null);
  const [viewMode, setViewMode] = useState<'studio' | 'viewer' | 'summarize'>('studio');

  const [ticker, setTicker] = useState<OcrStatusTicker>({
    active: false,
    currentPage: 0,
    totalPages: 0,
    stage: '',
    percent: 0,
  });

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [targetJump, setTargetJump] = useState<{
    pageNumber: number;
    boxes: OcrWordBox[];
    timestamp: number;
  } | null>(null);
  const [muted, setMuted] = useState(() => sfx.isMuted());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    user,
    providers,
    libraryEntries,
    refreshLibrary,
    signOut,
  } = useAuthSession();
  const [authOpen, setAuthOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [syncBannerDismissed, setSyncBannerDismissed] = useState(false);
  const importPdfInputRef = useRef<HTMLInputElement>(null);

  // Restore last compiled PDF from IndexedDB on mount
  useEffect(() => {
    void loadCompiledSession().then((saved) => {
      if (saved && saved.pdfBytes?.length > 0) {
        setCompiledDoc(saved);
        setViewMode('viewer');
      }
    });
  }, []);

  // Global Ctrl+K / Cmd+K shortcut for Command Search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (compiledDoc) {
          sfx.playJumpClick();
          setSearchOpen((prev) => !prev);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [compiledDoc]);

  const handleFilesAdded = useCallback((files: File[]) => {
    setErrorMsg(null);
    setPages((prev) => {
      const seen = new Set(prev.map((page) => `${page.name}\u0000${page.file.size}\u0000${page.file.lastModified}`));
      const uniqueFiles = files.filter((file) => {
        const signature = `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
        if (seen.has(signature)) return false;
        seen.add(signature);
        return true;
      });
      const createdAt = Date.now();
      const newItems: PageItem[] = uniqueFiles.map((file, idx) => ({
        id: `pg-${createdAt}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        previewUrl: URL.createObjectURL(file),
        file,
        rotation: 0,
        status: 'pending',
        ocrProgress: 0,
      }));
      return [...prev, ...newItems];
    });
  }, []);

  const handleTrySample = useCallback(async () => {
    try {
      setErrorMsg(null);
      const sample = await createSampleStudyFile();
      pages.forEach((page) => URL.revokeObjectURL(page.previewUrl));
      const samplePage: PageItem = {
        id: `sample-${Date.now()}`,
        name: sample.name,
        previewUrl: URL.createObjectURL(sample),
        file: sample,
        rotation: 0,
        status: 'pending',
        ocrProgress: 0,
      };
      setPages([samplePage]);
      setDocTitle('Bilingual Matter Study Sample');
      setTicker({ active: true, currentPage: 1, totalPages: 1, stage: 'Starting bilingual sample OCR...', percent: 2 });
      const { compileSearchablePdf } = await import('./engine/ocrPdfCompiler');
      const result = await compileSearchablePdf([samplePage], 'eng+ara', 'Bilingual Matter Study Sample', {
        onPageState: (pageId, status, progress) => setPages((prev) => prev.map((page) => page.id === pageId ? { ...page, status, ocrProgress: progress } : page)),
        onTicker: (stage, currentPage, totalPages, percent) => setTicker({ active: true, stage, currentPage, totalPages, percent }),
      });
      setCompiledDoc(result);
      await saveCompiledSession(result);
      setViewMode('viewer');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create the sample page.');
    } finally {
      setTicker((current) => ({ ...current, active: false }));
    }
  }, [pages]);

  const handleReorder = useCallback((fromIdx: number, toIdx: number) => {
    setPages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const handleRotate = useCallback((id: string) => {
    setPages((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, rotation: ((p.rotation + 90) % 360) as 0 | 90 | 180 | 270 } : p
      )
    );
  }, []);

  const handleDelete = useCallback((id: string) => {
    setPages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }, []);

  const handleCompile = async () => {
    if (pages.length === 0 || ticker.active) return;
    setErrorMsg(null);
    sfx.playJumpClick();

    setPages((prev) => prev.map((p) => ({ ...p, status: 'pending', ocrProgress: 0 })));
    setTicker({
      active: true,
      currentPage: 1,
      totalPages: pages.length,
      stage: 'Booting OCR worker...',
      percent: 2,
    });

    try {
      const { compileSearchablePdf } = await import('./engine/ocrPdfCompiler');
      const result = await compileSearchablePdf(
        pages,
        languageMode,
        docTitle.trim() || 'Study_Notes_Compiled',
        {
          onPageState: (pageId, status, progress) => {
            setPages((prev) =>
              prev.map((p) => (p.id === pageId ? { ...p, status, ocrProgress: progress } : p))
            );
          },
          onTicker: (stage, currentPage, totalPages, percent) => {
            setTicker({ active: true, stage, currentPage, totalPages, percent });
          },
        }
      );

      setCompiledDoc(result);
      await saveCompiledSession(result);
      if (user) {
        await savePdfToLibrary(user.id, result);
        await refreshLibrary();
      }
      setViewMode('viewer');
    } catch (err) {
      console.error(err);
      setErrorMsg(err instanceof Error ? err.message : 'OCR compilation failed.');
    } finally {
      setTicker((t) => ({ ...t, active: false }));
    }
  };

  const handleDownloadPdf = () => {
    if (!compiledDoc) return;
    sfx.playJumpClick();
    const blob = new Blob([new Uint8Array(compiledDoc.pdfBytes)], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${compiledDoc.title.replace(/\s+/g, '_')}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearSession = async () => {
    sfx.playJumpClick();
    await clearCompiledSession();
    setCompiledDoc(null);
    setSearchQuery('');
    setTargetJump(null);
    setViewMode('studio');
  };

  const isCurrentDocSaved = useMemo(() => {
    if (!compiledDoc || !user) return false;
    return libraryEntries.some((e) => e.doc.id === compiledDoc.id);
  }, [compiledDoc, user, libraryEntries]);

  const handleSaveCurrentToLibrary = async () => {
    if (!compiledDoc) return;
    sfx.playJumpClick();
    if (!user) {
      setAuthOpen(true);
      return;
    }
    await savePdfToLibrary(user.id, compiledDoc);
    await refreshLibrary();
    sfx.playPdfReadyChime();
  };

  const handleNewPdf = async () => {
    if (ticker.active) return;
    sfx.playJumpClick();
    const hasUnsavedWork = pages.length > 0 && !compiledDoc;
    if (hasUnsavedWork && !window.confirm('Discard current pages and start a new PDF?')) {
      return;
    }
    pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPages([]);
    setCompiledDoc(null);
    setSearchQuery('');
    setTargetJump(null);
    setErrorMsg(null);
    setViewMode('studio');
    await clearCompiledSession();
  };

  const handleImportPdf = async (file: File) => {
    if (ticker.active) return;
    setErrorMsg(null);
    sfx.playDropWhoosh();
    setViewMode('studio');
    setTicker({
      active: true,
      currentPage: 1,
      totalPages: 1,
      stage: `Importing ${file.name}...`,
      percent: 5,
    });

    try {
      const { importExistingPdf } = await import('./engine/pdfImporter');
      const result = await importExistingPdf(file, languageMode, {
        onTicker: (stage, currentPage, totalPages, percent) => {
          setTicker({ active: true, stage, currentPage, totalPages, percent });
        },
      });
      setCompiledDoc(result);
      setSearchQuery('');
      setTargetJump(null);
      await saveCompiledSession(result);
      if (user) {
        await savePdfToLibrary(user.id, result);
        await refreshLibrary();
      }
      setViewMode('viewer');
    } catch (err) {
      console.error(err);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to import PDF.');
    } finally {
      setTicker((t) => ({ ...t, active: false }));
    }
  };

  const searchMatches = useMemo(
    () => searchCompiledDocument(compiledDoc, searchQuery),
    [compiledDoc, searchQuery]
  );

  const jumpToMatch = (match: SearchMatch) => {
    setTargetJump({
      pageNumber: match.pageNumber,
      boxes: match.boxes,
      timestamp: Date.now(),
    });
  };

  return (
    <div className="min-h-screen overflow-x-hidden flex flex-col bg-[#09090b] text-zinc-100">
      {/* Top Distraction-Free Header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#09090b]/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 min-h-14 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500 flex items-center justify-center shadow-[0_0_15px_rgba(34,211,238,0.35)]">
                <Sparkles className="w-4 h-4 text-zinc-950" />
              </div>
              <span className="font-mono font-semibold text-sm tracking-tight text-zinc-100">
                LUMEN<span className="text-cyan-400">//</span>OCR
              </span>
              <UiversePulseDot color={ticker.active ? 'violet' : 'emerald'} />
            </div>

            <div className="uiverse-segmented-pill flex items-center gap-1 rounded-lg p-0.5 sm:ml-2">
              <button
                type="button"
                onClick={() => {
                  sfx.playJumpClick();
                  setViewMode('studio');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                  viewMode === 'studio'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Pages
              </button>
              {compiledDoc && (
                <button
                  type="button"
                  onClick={() => {
                    sfx.playJumpClick();
                    setViewMode('viewer');
                  }}
                  className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                    viewMode === 'viewer'
                      ? 'bg-cyan-500/20 text-cyan-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  PDF Viewer
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  sfx.playJumpClick();
                  setViewMode('summarize');
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                  viewMode === 'summarize'
                    ? 'bg-violet-500/25 text-violet-200'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Summarize
              </button>
            </div>
          </div>

          {/* Command Palette Trigger */}
          {compiledDoc && (
            <button
              type="button"
              onClick={() => {
                sfx.playJumpClick();
                setSearchOpen(true);
              }}
              className="flex-1 max-w-md flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-white/10 bg-white/[0.04] hover:border-cyan-400/40 text-xs text-zinc-400 transition-all cursor-pointer"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="truncate">
                  {searchQuery ? `Searching: "${searchQuery}"` : 'Search pages, formulas, lessons...'}
                </span>
              </span>
              <kbd className="uiverse-kbd-cap hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-zinc-300">
                Ctrl+K
              </kbd>
            </button>
          )}

          {/* Right Controls: New PDF + Import PDF + Account Menu / Sign In + Pomodoro + SFX Mute */}
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 sm:gap-2">
            <input
              ref={importPdfInputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportPdf(file);
                e.target.value = '';
              }}
            />

            {(pages.length > 0 || compiledDoc) && (
              <button
                type="button"
                disabled={ticker.active}
                onClick={handleNewPdf}
                className="uiverse-key-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg disabled:opacity-50 text-xs font-mono text-zinc-200 cursor-pointer"
                title="Start a new PDF"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden md:inline">New PDF</span>
              </button>
            )}

            <button
              type="button"
              disabled={ticker.active}
              onClick={() => {
                sfx.playJumpClick();
                importPdfInputRef.current?.click();
              }}
              className="uiverse-key-btn inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg disabled:opacity-50 text-xs font-mono text-zinc-200 cursor-pointer"
              title="Import an existing PDF"
            >
              <FileUp className="w-3.5 h-3.5 text-violet-400" />
              <span className="hidden md:inline">Import PDF</span>
            </button>

            {user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    sfx.playJumpClick();
                    setAccountMenuOpen((o) => !o);
                  }}
                  className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-white/15 bg-white/5 hover:border-cyan-400/40 text-xs text-zinc-200 transition-all cursor-pointer"
                >
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.name}
                      className="w-5 h-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-gradient-to-br from-cyan-400 to-violet-500 text-zinc-950 font-bold text-[10px] flex items-center justify-center">
                      {(user.name[0] || user.email[0]).toUpperCase()}
                    </span>
                  )}
                  <span className="hidden sm:inline max-w-[110px] truncate font-medium">
                    {user.name}
                  </span>
                  <ChevronDown className="w-3 h-3 text-zinc-400" />
                </button>

                <AnimatePresence>
                  {accountMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.96 }}
                      className="absolute right-0 mt-2 w-56 rounded-xl border border-white/15 bg-zinc-950/95 backdrop-blur-xl p-1.5 shadow-2xl z-50"
                    >
                      <div className="px-2.5 py-2 border-b border-white/10 mb-1">
                        <div className="text-xs font-medium text-zinc-100 truncate">
                          {user.name}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500 truncate">
                          {user.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          sfx.playJumpClick();
                          setAccountMenuOpen(false);
                          setLibraryOpen(true);
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs text-zinc-200 hover:bg-white/5 cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2">
                          <FolderOpen className="w-3.5 h-3.5 text-violet-400" />
                          Saved PDFs
                        </span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-300">
                          {libraryEntries.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          sfx.playJumpClick();
                          setAccountMenuOpen(false);
                          void signOut();
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  sfx.playJumpClick();
                  setAuthOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:border-cyan-400/40 text-xs font-mono text-zinc-200 transition-all cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}

            <div className="hidden min-[500px]:block"><PomodoroTimer /></div>

            <button
              type="button"
              onClick={() => setMuted(sfx.toggleMute())}
              className={`p-2 rounded-lg border transition-all cursor-pointer ${
                muted
                  ? 'border-white/10 bg-white/5 text-zinc-500 hover:text-zinc-300'
                  : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20'
              }`}
              title={muted ? 'Unmute UI SFX' : 'Mute UI SFX'}
              aria-label={muted ? 'Unmute SFX' : 'Mute SFX'}
            >
              <UiverseAudioWave active={!muted} />
            </button>
          </div>
        </div>
      </header>

      {/* Optional non-intrusive guest sync banner */}
      {!user && compiledDoc && !syncBannerDismissed && (
        <div className="border-b border-cyan-500/20 bg-cyan-950/20">
          <div className="max-w-7xl mx-auto px-4 py-2 flex items-center justify-between gap-3 text-xs">
            <span className="text-zinc-300">
              Sign in to sync your searchable PDFs across devices and keep your library saved.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  sfx.playJumpClick();
                  setAuthOpen(true);
                }}
                className="px-2.5 py-1 rounded-md bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-semibold text-[11px] cursor-pointer"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setSyncBannerDismissed(true)}
                className="p-1 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                aria-label="Dismiss sync banner"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5 flex flex-col gap-5">
        {viewMode === 'summarize' ? (
          <>
            {!compiledDoc && pages.length === 0 && (
              <div className="rounded-xl border border-violet-500/20 bg-zinc-950/60 px-4 py-6 text-center">
                <p className="text-sm text-zinc-300">Nothing to summarize yet.</p>
                <p className="mt-1 text-xs text-zinc-500">Upload a photo or PDF, or compile pages first, then summarize your material here.</p>
              </div>
            )}
            <SummarizeStudio ocrLang={languageMode} activeDoc={compiledDoc} />
          </>
        ) : viewMode === 'studio' || !compiledDoc ? (
          <>
            <Dropzone3D
              onFilesAdded={handleFilesAdded}
              onPdfImported={(file) => void handleImportPdf(file)}
              onTrySample={() => void handleTrySample()}
              compact={pages.length > 0}
            />

            {pages.length === 0 && !ticker.active && (
              <div className="rounded-xl border border-white/10 bg-zinc-950/60 px-4 py-5 text-center">
                <p className="text-sm text-zinc-300">Your pages will appear here.</p>
                <p className="mt-1 text-xs text-zinc-500">Upload a photo or PDF, or try the built-in sample to start OCR.</p>
              </div>
            )}

            {/* Action & Compiler Bar */}
            {pages.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-white/10 bg-zinc-950/80 backdrop-blur-xl"
              >
                <div className="flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={docTitle}
                    onChange={(e) => setDocTitle(e.target.value)}
                    disabled={ticker.active}
                    placeholder="Document title..."
                    className="uiverse-spotlight-input px-3 py-1.5 rounded-lg border border-white/10 bg-white/5 text-xs font-mono text-zinc-100 focus:outline-none w-44 sm:w-56"
                  />

                  <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5">
                    <Languages className="w-3.5 h-3.5 text-violet-400" />
                    <select
                      value={languageMode}
                      onChange={(e) => {
                        sfx.playJumpClick();
                        setLanguageMode(e.target.value as OcrLanguageMode);
                      }}
                      disabled={ticker.active}
                      className="bg-transparent text-xs font-mono text-zinc-200 focus:outline-none cursor-pointer"
                    >
                      <option value="eng+ara" className="bg-zinc-950">
                        ENG + ARA (Auto)
                      </option>
                      <option value="eng" className="bg-zinc-950">
                        English Only
                      </option>
                      <option value="ara" className="bg-zinc-950">
                        Arabic Only
                      </option>
                    </select>
                  </div>

                  <span className="font-mono text-xs text-zinc-400">
                    {pages.length} page{pages.length > 1 ? 's' : ''} ready
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {compiledDoc && (
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playJumpClick();
                        setViewMode('viewer');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-zinc-200 transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Open Last PDF</span>
                    </button>
                  )}

                  <CyberGlowButton
                    type="button"
                    disabled={ticker.active}
                    onClick={handleCompile}
                  >
                    {ticker.active ? (
                      <UiverseRadarLoader size={16} />
                    ) : (
                      <Sparkles className="w-4 h-4 text-cyan-400" />
                    )}
                    <span>{ticker.active ? 'Compiling...' : 'Compile Searchable PDF'}</span>
                  </CyberGlowButton>
                </div>
              </motion.div>
            )}

            {/* Live Terminal-Style OCR Status Ticker */}
            <AnimatePresence>
              {ticker.active && (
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

            {/* Interactive Page Organizer Cards */}
            <PageCardGrid
              pages={pages}
              onReorder={handleReorder}
              onRotate={handleRotate}
              onDelete={handleDelete}
              disabled={ticker.active}
            />

            {/* Recent PDFs / History for Signed-In Users */}
            {user && libraryEntries.length > 0 && (
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl border border-white/10 bg-zinc-950/75 backdrop-blur-xl p-4"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <History className="w-4 h-4 text-violet-400" />
                    <h3 className="font-mono text-xs uppercase tracking-wider text-zinc-300">
                      Recent PDFs &amp; History
                    </h3>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playJumpClick();
                        setLibraryOpen(true);
                      }}
                      className="font-mono text-[11px] text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      View all ({libraryEntries.length})
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!user) return;
                        if (!window.confirm('Delete all saved PDFs from your history?')) return;
                        sfx.playJumpClick();
                        await clearUserLibraryPdfs(user.id);
                        await refreshLibrary();
                      }}
                      className="font-mono text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {libraryEntries.slice(0, 4).map((entry, idx) => (
                    <motion.div
                      key={entry.key}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      whileHover={{ y: -3, scale: 1.01 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 26, delay: idx * 0.04 }}
                      className="uiverse-bracket-card relative p-3 rounded-xl border border-white/10 bg-white/[0.03] hover:border-cyan-400/50 hover:bg-cyan-500/10 hover:shadow-[0_0_20px_rgba(34,211,238,0.12)] transition-all group"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          sfx.playPageFlip();
                          setCompiledDoc(entry.doc);
                          setSearchQuery('');
                          setTargetJump(null);
                          setViewMode('viewer');
                        }}
                        className="w-full text-left cursor-pointer pr-6"
                      >
                        <div className="flex items-center gap-2 mb-1.5">
                          <FileText className="w-4 h-4 text-violet-400 group-hover:text-cyan-300 shrink-0 transition-colors" />
                          <span className="text-xs font-medium text-zinc-100 truncate">
                            {entry.doc.title}
                          </span>
                        </div>
                        <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500">
                          <span>{entry.doc.pages.length} pages</span>
                          <span>{new Date(entry.savedAt).toLocaleDateString()}</span>
                        </div>
                      </button>

                      <button
                        type="button"
                        title="Delete from history"
                        onClick={async (e) => {
                          e.stopPropagation();
                          sfx.playJumpClick();
                          await deleteLibraryPdf(entry.key);
                          await refreshLibrary();
                        }}
                        className="absolute top-2.5 right-2.5 p-1 rounded-md text-zinc-500 hover:text-rose-400 hover:bg-white/10 opacity-70 group-hover:opacity-100 transition-all cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </motion.div>
                  ))}
                </div>
              </motion.section>
            )}
          </>
        ) : (
          /* Split-Screen Searchable PDF Study Studio */
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[calc(100vh-7.5rem)]">
            {/* Left Sidebar: Search Results + Quick-Jump Lesson Index */}
            <aside className="lg:col-span-4 xl:col-span-3 flex flex-col gap-3 rounded-2xl border border-white/10 bg-zinc-950/75 backdrop-blur-xl p-3.5 max-h-[calc(100vh-7.5rem)]">
              {/* Top Actions */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    sfx.playJumpClick();
                    setViewMode('studio');
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-xs font-mono text-zinc-300 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <Plus className="w-3 h-3 text-cyan-400" />
                  <span>Add Pages</span>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleSaveCurrentToLibrary}
                    title={isCurrentDocSaved ? 'Saved in your library' : 'Save PDF to your account library'}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-colors cursor-pointer ${
                      isCurrentDocSaved
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : 'border-violet-500/35 bg-violet-500/10 hover:bg-violet-500/20 text-violet-200'
                    }`}
                  >
                    {isCurrentDocSaved ? (
                      <BookmarkCheck className="w-3.5 h-3.5" />
                    ) : (
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden xl:inline">{isCurrentDocSaved ? 'Saved' : 'Save'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    className="uiverse-liquid-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 text-zinc-950 font-semibold text-xs cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearSession}
                    title="Clear saved session"
                    className="p-1.5 rounded-lg border border-white/10 bg-white/5 hover:text-rose-400 text-zinc-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Inline Real-Time Search */}
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  dir="auto"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Instant search in PDF..."
                  className="uiverse-spotlight-input w-full pl-8 pr-3 py-2 rounded-xl border border-white/10 bg-white/[0.04] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                />
              </div>

              {/* Quick-Jump Lesson Index Pills */}
              {compiledDoc.headings.length > 0 && (
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">
                    Quick-Jump Lesson Index
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                    {compiledDoc.headings.map((h) => (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          sfx.playJumpClick();
                          setTargetJump({
                            pageNumber: h.pageNumber,
                            boxes: [],
                            timestamp: Date.now(),
                          });
                        }}
                        className="uiverse-lesson-pill inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-violet-500/30 bg-violet-500/10 hover:bg-violet-500/20 text-[11px] text-violet-200 cursor-pointer max-w-full"
                      >
                        <span className="font-mono text-[10px] text-violet-400">
                          P{h.pageNumber}
                        </span>
                        <span dir="auto" className="truncate">
                          {h.title}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Search Matches List */}
              <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                <div className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  {searchQuery.trim()
                    ? `${searchMatches.length} Match${searchMatches.length === 1 ? '' : 'es'}`
                    : `Indexed Pages (${compiledDoc.pages.length})`}
                </div>

                {searchQuery.trim() ? (
                  searchMatches.length === 0 ? (
                    <p className="text-xs font-mono text-zinc-500 py-6 text-center">
                      No matches found.
                    </p>
                  ) : (
                    searchMatches.map((match, idx) => (
                      <motion.button
                        key={match.id}
                        type="button"
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: Math.min(idx * 0.02, 0.2) }}
                        onClick={() => {
                          sfx.playJumpClick();
                          jumpToMatch(match);
                        }}
                        className="w-full text-left p-2.5 rounded-xl border border-white/10 bg-white/[0.03] hover:border-cyan-400/50 hover:bg-cyan-500/10 transition-all cursor-pointer"
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-mono text-[10px] text-cyan-300">
                            PAGE {match.pageNumber}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-500 truncate max-w-[120px]">
                            {match.matchedText}
                          </span>
                        </div>
                        <p dir="auto" className="text-[11px] text-zinc-400 line-clamp-2">
                          ...{match.snippet}...
                        </p>
                      </motion.button>
                    ))
                  )
                ) : (
                  compiledDoc.pages.map((pg) => (
                    <button
                      key={pg.pageNumber}
                      type="button"
                      onClick={() => {
                        sfx.playJumpClick();
                        setTargetJump({
                          pageNumber: pg.pageNumber,
                          boxes: [],
                          timestamp: Date.now(),
                        });
                      }}
                      className="w-full text-left p-2.5 rounded-xl border border-white/5 bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05] transition-all cursor-pointer"
                    >
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="font-mono text-[11px] text-zinc-200">
                          Page {String(pg.pageNumber).padStart(2, '0')}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {pg.words.length} words
                        </span>
                      </div>
                      <p dir="auto" className="text-[11px] text-zinc-500 truncate">
                        {pg.fullText || 'No text detected'}
                      </p>
                    </button>
                  ))
                )}
              </div>
            </aside>

            {/* Right Pane: PDF Viewer */}
            <section className="lg:col-span-8 xl:col-span-9 min-h-[70vh] max-h-[calc(100vh-7.5rem)]">
              <Suspense
                fallback={
                  <div className="h-full flex items-center justify-center rounded-2xl border border-white/10 bg-zinc-950/70 font-mono text-xs text-zinc-400">
                    Loading PDF viewer...
                  </div>
                }
              >
                <PdfViewer
                  doc={compiledDoc}
                  activeQuery={searchQuery}
                  targetJump={targetJump}
                />
              </Suspense>
            </section>
          </div>
        )}
      </main>

      <CommandSearchModal
        open={searchOpen}
        query={searchQuery}
        onQueryChange={setSearchQuery}
        matches={searchMatches}
        onSelectMatch={jumpToMatch}
        onClose={() => setSearchOpen(false)}
      />

      <AuthModal
        open={authOpen}
        providers={providers}
        onClose={() => setAuthOpen(false)}
      />

      <LibraryDrawer
        open={libraryOpen}
        user={user}
        entries={libraryEntries}
        onClose={() => setLibraryOpen(false)}
        onOpenDoc={(doc) => {
          sfx.playPageFlip();
          setCompiledDoc(doc);
          setSearchQuery('');
          setTargetJump(null);
          setViewMode('viewer');
        }}
        onDeleteEntry={async (key) => {
          await deleteLibraryPdf(key);
          await refreshLibrary();
        }}
        onClearAll={async () => {
          if (!user) return;
          await clearUserLibraryPdfs(user.id);
          await refreshLibrary();
        }}
        onSignOut={() => {
          void signOut();
        }}
      />
    </div>
  );
}

export default App;
