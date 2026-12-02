import React, { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, X, CornerDownLeft } from 'lucide-react';
import type { SearchMatch } from '../types/study';
import { sfx } from '../audio/sfxEngine';

interface CommandSearchModalProps {
  open: boolean;
  query: string;
  onQueryChange: (q: string) => void;
  matches: SearchMatch[];
  onSelectMatch: (match: SearchMatch) => void;
  onClose: () => void;
}

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({
  open,
  query,
  onQueryChange,
  matches,
  onSelectMatch,
  onClose,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
        >
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-cyan-500/30 bg-zinc-950/95 shadow-[0_0_50px_rgba(34,211,238,0.16)] overflow-hidden"
          >
            {/* Input Row */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/10">
              <Search className="w-4 h-4 text-cyan-400 shrink-0" />
              <input
                ref={inputRef}
                type="text"
                dir="auto"
                value={query}
                onChange={(e) => onQueryChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') onClose();
                  if (e.key === 'Enter' && matches.length > 0) {
                    sfx.playJumpClick();
                    onSelectMatch(matches[0]);
                    onClose();
                  }
                }}
                placeholder="Search any word, formula, or Arabic/English phrase..."
                className="flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => onQueryChange('')}
                  className="p-1 rounded-md text-zinc-400 hover:text-zinc-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <kbd className="uiverse-kbd-cap hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-zinc-300">
                ESC
              </kbd>
            </div>

            {/* Real-time Results */}
            <div className="max-h-[52vh] overflow-y-auto p-2 space-y-1">
              {!query.trim() ? (
                <div className="py-10 text-center font-mono text-xs text-zinc-500">
                  Type to search across all indexed pages in real time.
                </div>
              ) : matches.length === 0 ? (
                <div className="py-10 text-center font-mono text-xs text-zinc-500">
                  No matches found for &ldquo;{query}&rdquo;
                </div>
              ) : (
                matches.map((match, idx) => (
                  <motion.button
                    key={match.id}
                    type="button"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      type: 'spring',
                      stiffness: 420,
                      damping: 30,
                      delay: Math.min(idx * 0.025, 0.2),
                    }}
                    onClick={() => {
                      sfx.playJumpClick();
                      onSelectMatch(match);
                      onClose();
                    }}
                    className="w-full text-left flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border border-transparent hover:border-cyan-400/35 hover:bg-cyan-500/10 transition-all group cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-400/30 text-violet-300">
                          PAGE {match.pageNumber}
                        </span>
                        <span className="font-mono text-[11px] text-cyan-300 truncate">
                          {match.matchedText}
                        </span>
                      </div>
                      <p dir="auto" className="text-xs text-zinc-400 truncate">
                        ...{match.snippet}...
                      </p>
                    </div>
                    <CornerDownLeft className="w-3.5 h-3.5 text-zinc-500 group-hover:text-cyan-300 shrink-0" />
                  </motion.button>
                ))
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
