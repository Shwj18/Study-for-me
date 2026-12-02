import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RotateCw, Trash2, GripVertical, CheckCircle2, AlertCircle, ScanLine } from 'lucide-react';
import type { PageItem } from '../types/study';
import { sfx } from '../audio/sfxEngine';

interface PageCardGridProps {
  pages: PageItem[];
  onReorder: (fromIndex: number, toIndex: number) => void;
  onRotate: (id: string) => void;
  onDelete: (id: string) => void;
  disabled?: boolean;
}

export const PageCardGrid: React.FC<PageCardGridProps> = ({
  pages,
  onReorder,
  onRotate,
  onDelete,
  disabled = false,
}) => {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  if (pages.length === 0) return null;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
      <AnimatePresence mode="popLayout">
        {pages.map((page, index) => {
          const isScanning = page.status === 'scanning';
          const isDone = page.status === 'done';
          const isError = page.status === 'error';
          const isDragOver = overIndex === index && dragIndex !== index;

          return (
            <motion.div
              key={page.id}
              layout
              initial={{ opacity: 0, scale: 0.9, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              whileHover={!disabled ? { y: -4, scale: 1.02 } : undefined}
              exit={{ opacity: 0, scale: 0.85 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              style={{ transformPerspective: 900 }}
              draggable={!disabled}
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => {
                e.preventDefault();
                if (!disabled) setOverIndex(index);
              }}
              onDragLeave={() => {
                if (overIndex === index) setOverIndex(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (!disabled && dragIndex !== null && dragIndex !== index) {
                  sfx.playRotateTick();
                  onReorder(dragIndex, index);
                }
                setDragIndex(null);
                setOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setOverIndex(null);
              }}
              className={`uiverse-bracket-card group relative flex flex-col rounded-xl border bg-zinc-950/80 overflow-hidden transition-all ${
                isScanning
                  ? 'border-cyan-400/80 shadow-[0_0_24px_rgba(34,211,238,0.22)]'
                  : isDragOver
                  ? 'border-violet-400 ring-2 ring-violet-400/40 scale-[1.02]'
                  : 'border-white/10 hover:border-white/25'
              } ${!disabled ? 'cursor-grab active:cursor-grabbing' : ''}`}
            >
              {/* Page Number & Drag Handle */}
              <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 bg-zinc-900/70">
                <div className="flex items-center gap-1.5">
                  {!disabled && <GripVertical className="w-3.5 h-3.5 text-zinc-500" />}
                  <span className="font-mono text-[11px] font-semibold text-zinc-300">
                    P.{String(index + 1).padStart(2, '0')}
                  </span>
                </div>

                <div className="flex items-center gap-1">
                  {isScanning && (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-cyan-300">
                      <ScanLine className="w-3 h-3 animate-pulse" />
                      {page.ocrProgress}%
                    </span>
                  )}
                  {isDone && (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  {isError && (
                    <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                  )}
                </div>
              </div>

              {/* Thumbnail + Laser Scan VFX */}
              <div className="relative aspect-[3/4] w-full bg-zinc-900/90 overflow-hidden flex items-center justify-center p-2">
                <img
                  src={page.previewUrl}
                  alt={page.name}
                  style={{ transform: `rotate(${page.rotation}deg)` }}
                  className="max-h-full max-w-full object-contain rounded transition-transform duration-300 select-none pointer-events-none"
                />

                {/* Laser Scan VFX Beam during OCR */}
                {isScanning && (
                  <div className="absolute inset-0 pointer-events-none overflow-hidden bg-cyan-950/20">
                    <div className="animate-laser-sweep absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_18px_4px_rgba(34,211,238,0.85)]" />
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(34,211,238,0.08),transparent_70%)]" />
                  </div>
                )}

                {/* Hover Controls */}
                {!disabled && (
                  <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      title="Rotate 90°"
                      onClick={(e) => {
                        e.stopPropagation();
                        sfx.playRotateTick();
                        onRotate(page.id);
                      }}
                      className="p-1.5 rounded-lg bg-zinc-950/90 border border-white/15 text-zinc-200 hover:text-cyan-300 hover:border-cyan-400/50 transition-colors cursor-pointer"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Remove page"
                      onClick={(e) => {
                        e.stopPropagation();
                        sfx.playJumpClick();
                        onDelete(page.id);
                      }}
                      className="p-1.5 rounded-lg bg-zinc-950/90 border border-white/15 text-zinc-200 hover:text-rose-400 hover:border-rose-400/50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Footer filename */}
              <div className="px-2.5 py-1.5 border-t border-white/5 bg-zinc-950/90">
                <p className="truncate font-mono text-[10px] text-zinc-400" title={page.name}>
                  {page.name}
                </p>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
