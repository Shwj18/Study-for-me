import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, FolderOpen, Search, Trash2, FileText, LogOut } from 'lucide-react';
import type { SavedLibraryEntry } from '../storage/libraryDb';
import type { CompiledDocument, UserProfile } from '../types/study';
import { sfx } from '../audio/sfxEngine';

interface LibraryDrawerProps {
  open: boolean;
  user: UserProfile | null;
  entries: SavedLibraryEntry[];
  onClose: () => void;
  onOpenDoc: (doc: CompiledDocument) => void;
  onDeleteEntry: (key: string) => void;
  onClearAll: () => void;
  onSignOut: () => void;
}

export const LibraryDrawer: React.FC<LibraryDrawerProps> = ({
  open,
  user,
  entries,
  onClose,
  onOpenDoc,
  onDeleteEntry,
  onClearAll,
  onSignOut,
}) => {
  const [filter, setFilter] = useState('');

  const filtered = entries.filter((e) => {
    if (!filter.trim()) return true;
    const q = filter.toLowerCase();
    return (
      e.doc.title.toLowerCase().includes(q) ||
      e.doc.pages.some((p) => p.fullText.toLowerCase().includes(q))
    );
  });

  return (
    <AnimatePresence>
      {open && user && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end"
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-full border-l border-white/15 bg-zinc-950/95 p-5 flex flex-col gap-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-cyan-400 shrink-0" />
                  <h2 className="text-sm font-semibold text-zinc-100 truncate">
                    Saved PDF Library
                  </h2>
                </div>
                <p className="text-[11px] font-mono text-zinc-400 truncate mt-0.5">
                  {user.email} ({user.provider})
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    sfx.playJumpClick();
                    onSignOut();
                    onClose();
                  }}
                  title="Sign out"
                  className="p-1.5 rounded-lg border border-white/10 bg-white/5 text-zinc-400 hover:text-rose-400 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filter across saved PDF titles and OCR text */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-cyan-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  dir="auto"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter saved PDFs or search text..."
                  className="uiverse-spotlight-input w-full pl-8 pr-3 py-2 rounded-xl border border-white/10 bg-white/[0.04] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
                />
              </div>
              {entries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm('Delete all saved PDFs from your history?')) {
                      sfx.playJumpClick();
                      onClearAll();
                    }
                  }}
                  title="Delete all history"
                  className="px-2.5 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-[11px] font-mono text-rose-300 transition-colors cursor-pointer shrink-0"
                >
                  Clear All
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {filtered.length === 0 ? (
                <div className="py-12 text-center font-mono text-xs text-zinc-500">
                  {entries.length === 0
                    ? 'No saved PDFs yet. Compile a PDF and click "Save to Library"!'
                    : 'No saved PDFs match your filter.'}
                </div>
              ) : (
                filtered.map((entry) => (
                  <div
                    key={entry.key}
                    className="group rounded-xl border border-white/10 bg-white/[0.03] hover:border-cyan-400/45 hover:bg-cyan-500/5 p-3 transition-all flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        sfx.playJumpClick();
                        onOpenDoc(entry.doc);
                        onClose();
                      }}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-violet-400 shrink-0" />
                        <span className="text-xs font-medium text-zinc-100 truncate">
                          {entry.doc.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 font-mono text-[10px] text-zinc-500">
                        <span>{entry.doc.pages.length} pages</span>
                        <span>•</span>
                        <span>{new Date(entry.savedAt).toLocaleDateString()}</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        sfx.playJumpClick();
                        onDeleteEntry(entry.key);
                      }}
                      title="Delete from library"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
