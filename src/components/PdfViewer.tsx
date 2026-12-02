import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { motion } from 'framer-motion';
import { ZoomIn, ZoomOut } from 'lucide-react';
import type { CompiledDocument, OcrWordBox } from '../types/study';
import { sfx } from '../audio/sfxEngine';
import { CyberToggleSwitch } from './UiverseElements';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface PdfPageCanvasProps {
  pdfDoc: pdfjsLib.PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  tiltEnabled: boolean;
  highlightBoxes: OcrWordBox[];
  isTargetPage: boolean;
  registerRef: (pageNumber: number, el: HTMLDivElement | null) => void;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = ({
  pdfDoc,
  pageNumber,
  zoom,
  tiltEnabled,
  highlightBoxes,
  isTargetPage,
  registerRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dims, setDims] = useState({ width: 0, height: 0 });
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  useEffect(() => {
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    async function render() {
      const page = await pdfDoc.getPage(pageNumber);
      if (cancelled) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: zoom });
      const scaledViewport = page.getViewport({ scale: zoom * dpr });

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      canvas.width = scaledViewport.width;
      canvas.height = scaledViewport.height;
      setDims({ width: viewport.width, height: viewport.height });

      renderTask = page.render({
        canvasContext: ctx,
        viewport: scaledViewport,
        canvas,
      });

      try {
        await renderTask.promise;
      } catch {
        // Ignore cancelled render tasks during rapid zoom
      }
    }

    void render();

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, pageNumber, zoom]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!tiltEnabled) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -y * 10, ry: x * 10 });
  };

  return (
    <motion.div
      ref={(el) => registerRef(pageNumber, el)}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
      animate={
        tiltEnabled
          ? { rotateX: tilt.rx, rotateY: tilt.ry }
          : { rotateX: 0, rotateY: 0 }
      }
      transition={{ type: 'spring', stiffness: 260, damping: 24 }}
      style={{ transformPerspective: 1200 }}
      className={`relative mx-auto rounded-xl overflow-hidden border transition-shadow duration-300 bg-zinc-900 ${
        isTargetPage
          ? 'border-cyan-400/70 shadow-[0_0_35px_rgba(34,211,238,0.18)]'
          : 'border-white/10 shadow-2xl'
      }`}
    >
      {/* Page Header Strip */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-950/90 border-b border-white/10">
        <span className="font-mono text-[11px] text-zinc-400">
          PAGE {String(pageNumber).padStart(2, '0')}
        </span>
        {highlightBoxes.length > 0 && (
          <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-300">
            {highlightBoxes.length} match{highlightBoxes.length > 1 ? 'es' : ''}
          </span>
        )}
      </div>

      {/* Canvas + Glowing Keyword Highlight Layer */}
      <div
        className="relative mx-auto"
        style={{
          width: dims.width ? `${dims.width}px` : '100%',
          maxWidth: '100%',
          aspectRatio: dims.width && dims.height ? `${dims.width} / ${dims.height}` : undefined,
        }}
      >
        <canvas
          ref={canvasRef}
          className="block w-full h-full"
        />

        {/* Specular 3D Sheen Overlay when 3D Tilt is active */}
        {tiltEnabled && (
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-200"
            style={{
              background: `radial-gradient(circle at ${(tilt.ry / 10 + 0.5) * 100}% ${
                (-tilt.rx / 10 + 0.5) * 100
              }%, rgba(34,211,238,0.12), transparent 55%)`,
            }}
          />
        )}

        {/* Coordinate-based glowing highlight overlays */}
        <div className="absolute inset-0 pointer-events-none">
          {highlightBoxes.map((box, idx) => (
            <motion.div
              key={`${pageNumber}-${idx}-${box.x}-${box.y}`}
              initial={{ opacity: 0, scale: 1.25 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 26 }}
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${box.w * 100}%`,
                height: `${box.h * 100}%`,
              }}
              className="absolute rounded-sm border border-cyan-400 bg-cyan-400/20 animate-match-pulse"
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
};

interface PdfViewerProps {
  doc: CompiledDocument;
  activeQuery: string;
  targetJump: { pageNumber: number; boxes: OcrWordBox[]; timestamp: number } | null;
}

export const PdfViewer: React.FC<PdfViewerProps> = ({ doc, activeQuery, targetJump }) => {
  const [pdfProxy, setPdfProxy] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [zoom, setZoom] = useState(0.95);
  const [tiltEnabled, setTiltEnabled] = useState(false);
  const pageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    // Clone bytes because pdf.js transfers/detaches the ArrayBuffer to its worker
    const copy = new Uint8Array(doc.pdfBytes);
    const loadingTask = pdfjsLib.getDocument({ data: copy });
    loadingTask.promise
      .then((loaded) => {
        if (active) setPdfProxy(loaded);
      })
      .catch((err) => {
        if (active) console.error('PDF load error:', err);
      });

    return () => {
      active = false;
      void loadingTask.destroy();
    };
  }, [doc]);

  useEffect(() => {
    if (!targetJump) return;
    const el = pageRefs.current.get(targetJump.pageNumber);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [targetJump]);

  const registerRef = (pageNumber: number, el: HTMLDivElement | null) => {
    if (el) {
      pageRefs.current.set(pageNumber, el);
    } else {
      pageRefs.current.delete(pageNumber);
    }
  };

  // Compute highlights per page: either from activeQuery or targetJump
  const queryTokens = activeQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return (
    <div className="flex flex-col h-full rounded-2xl border border-white/10 bg-zinc-950/70 backdrop-blur-xl overflow-hidden">
      {/* Viewer Toolbar */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 bg-zinc-900/60">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-zinc-300 truncate max-w-[180px] sm:max-w-xs">
            {doc.title}
          </span>
          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-zinc-400">
            {doc.pages.length}p
          </span>
        </div>

        <div className="flex items-center gap-3">
          <CyberToggleSwitch
            checked={tiltEnabled}
            onChange={() => {
              sfx.playJumpClick();
              setTiltEnabled((v) => !v);
            }}
            label="3D Tilt"
            activeColor="violet"
          />

          <div className="flex items-center rounded-lg border border-white/10 bg-white/5">
            <button
              type="button"
              onClick={() => {
                sfx.playJumpClick();
                setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))));
              }}
              className="p-1.5 text-zinc-300 hover:text-cyan-300 cursor-pointer"
              title="Zoom out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 font-mono text-[11px] text-zinc-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => {
                sfx.playJumpClick();
                setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))));
              }}
              className="p-1.5 text-zinc-300 hover:text-cyan-300 cursor-pointer"
              title="Zoom in"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Page Stream */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 bg-cyber-grid"
      >
        {!pdfProxy ? (
          <div className="h-full flex items-center justify-center font-mono text-xs text-zinc-400">
            Rendering searchable PDF pages...
          </div>
        ) : (
          doc.pages.map((meta) => {
            const boxes: OcrWordBox[] =
              targetJump && targetJump.pageNumber === meta.pageNumber && targetJump.boxes.length > 0
                ? targetJump.boxes
                : queryTokens.length > 0
                ? meta.words.filter((w) =>
                    queryTokens.some((t) => w.text.toLowerCase().includes(t))
                  )
                : [];

            return (
              <PdfPageCanvas
                key={meta.pageNumber}
                pdfDoc={pdfProxy}
                pageNumber={meta.pageNumber}
                zoom={zoom}
                tiltEnabled={tiltEnabled}
                highlightBoxes={boxes}
                isTargetPage={targetJump?.pageNumber === meta.pageNumber}
                registerRef={registerRef}
              />
            );
          })
        )}
      </div>
    </div>
  );
};
