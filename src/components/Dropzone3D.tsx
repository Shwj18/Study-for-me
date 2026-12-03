import React, { useRef, useState, useCallback, Component } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { motion } from 'framer-motion';
import { Camera, FileUp, Sparkles, Layers, Play } from 'lucide-react';
import { sfx } from '../audio/sfxEngine';
import { CyberGlowButton } from './UiverseElements';

interface SceneProps {
  isDragging: boolean;
  absorbPulse: number;
  pointerPos: { x: number; y: number };
}

function FloatingDocumentStack({ isDragging, absorbPulse, pointerPos }: SceneProps) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const pulseRef = useRef(0);

  useFrame((state, delta) => {
    const t = state.clock.getElapsedTime();

    if (absorbPulse > 0) {
      pulseRef.current = Math.max(pulseRef.current, 1);
    }
    pulseRef.current = Math.max(0, pulseRef.current - delta * 2.4);

    if (groupRef.current) {
      const targetRotX = pointerPos.y * 0.35 + Math.sin(t * 0.9) * 0.06;
      const targetRotY = pointerPos.x * 0.45 + Math.cos(t * 0.7) * 0.08;
      groupRef.current.rotation.x = THREE.MathUtils.lerp(groupRef.current.rotation.x, targetRotX, 0.08);
      groupRef.current.rotation.y = THREE.MathUtils.lerp(groupRef.current.rotation.y, targetRotY, 0.08);

      // Absorb / drag scale reaction
      const targetScale = isDragging
        ? 1.14
        : 1 - pulseRef.current * 0.22;
      groupRef.current.scale.setScalar(
        THREE.MathUtils.lerp(groupRef.current.scale.x, targetScale, 0.14)
      );
      groupRef.current.position.y = Math.sin(t * 1.4) * 0.08;
    }

    if (ringRef.current) {
      ringRef.current.rotation.z += delta * (isDragging ? 1.5 : 0.35);
      ringRef.current.rotation.x = Math.PI / 2.4 + pointerPos.y * 0.2;
    }
  });

  const sheets = [
    { z: -0.22, rot: -0.14, color: '#a78bfa', opacity: 0.16 },
    { z: 0.0, rot: 0.06, color: '#38bdf8', opacity: 0.22 },
    { z: 0.22, rot: -0.03, color: '#22d3ee', opacity: 0.34 },
  ];

  return (
    <group>
      <ambientLight intensity={0.6} />
      <pointLight position={[3, 4, 4]} intensity={1.8} color="#22d3ee" />
      <pointLight position={[-3, -2, 3]} intensity={1.2} color="#a78bfa" />

      <group ref={groupRef}>
        {sheets.map((sheet, idx) => (
          <group key={idx} position={[0, 0, sheet.z]} rotation={[0, 0, sheet.rot]}>
            <mesh>
              <boxGeometry args={[1.55, 2.05, 0.025]} />
              <meshStandardMaterial
                color="#09090b"
                transparent
                opacity={0.78}
                metalness={0.5}
                roughness={0.25}
              />
            </mesh>
            <lineSegments>
              <edgesGeometry args={[new THREE.BoxGeometry(1.55, 2.05, 0.025)]} />
              <lineBasicMaterial
                color={isDragging ? '#22d3ee' : sheet.color}
                transparent
                opacity={isDragging ? 0.95 : sheet.opacity + 0.35}
              />
            </lineSegments>
            {/* Subtle simulated text lines on the front sheet */}
            {idx === 2 && (
              <group position={[0, 0.35, 0.02]}>
                {[-0.4, -0.15, 0.1, 0.35].map((yOffset, lineIdx) => (
                  <mesh key={lineIdx} position={[-0.1, -yOffset, 0]}>
                    <planeGeometry args={[lineIdx === 0 ? 0.95 : 0.72, 0.045]} />
                    <meshBasicMaterial
                      color={lineIdx === 0 ? '#22d3ee' : '#a78bfa'}
                      transparent
                      opacity={0.45}
                    />
                  </mesh>
                ))}
              </group>
            )}
          </group>
        ))}

        {/* Orbiting wireframe halo */}
        <mesh ref={ringRef}>
          <torusGeometry args={[1.65, 0.012, 12, 64]} />
          <meshBasicMaterial
            color={isDragging ? '#22d3ee' : '#a78bfa'}
            transparent
            opacity={isDragging ? 0.65 : 0.25}
          />
        </mesh>
      </group>
    </group>
  );
}

class WebGLErrorBoundary extends Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

interface Dropzone3DProps {
  onFilesAdded: (files: File[]) => void;
  onPdfImported?: (file: File) => void;
  onTrySample?: () => void;
  compact?: boolean;
}

export const Dropzone3D: React.FC<Dropzone3DProps> = ({
  onFilesAdded,
  onPdfImported,
  onTrySample,
  compact = false,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [absorbPulse, setAbsorbPulse] = useState(0);
  const [pointerPos, setPointerPos] = useState({ x: 0, y: 0 });
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleFiles = useCallback(
    (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0) return;
      const allFiles = Array.from(fileList);
      const pdfFile = allFiles.find(
        (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
      );
      if (pdfFile && onPdfImported) {
        sfx.playDropWhoosh();
        setAbsorbPulse((p) => p + 1);
        onPdfImported(pdfFile);
        return;
      }

      const images = allFiles.filter((f) => f.type.startsWith('image/'));
      if (images.length === 0) return;
      sfx.playDropWhoosh();
      setAbsorbPulse((p) => p + 1);
      onFilesAdded(images);
    },
    [onFilesAdded, onPdfImported]
  );

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    setPointerPos({ x, y });
  };

  return (
    <motion.div
      layout
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onMouseMove={onMouseMove}
      onMouseLeave={() => setPointerPos({ x: 0, y: 0 })}
      className={`relative overflow-hidden rounded-2xl border transition-all duration-300 ${
        isDragging
          ? 'border-cyan-400/80 bg-cyan-950/20 shadow-[0_0_40px_rgba(34,211,238,0.18)]'
          : 'border-white/10 bg-zinc-950/60 hover:border-white/20'
      } backdrop-blur-xl ${compact ? 'p-4' : 'p-6 md:p-8'}`}
    >
      {/* Hidden Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className={`relative z-10 flex ${compact ? 'flex-row items-center justify-between gap-4' : 'flex-col items-center text-center gap-5'}`}>
        {!compact && (
          <div className="h-44 w-full max-w-[280px] relative">
            <WebGLErrorBoundary
              fallback={
                <div className="h-full w-full flex items-center justify-center">
                  <div className="h-28 w-20 rounded-lg border border-cyan-400/50 bg-zinc-900/80 flex items-center justify-center shadow-[0_0_25px_rgba(34,211,238,0.2)]">
                    <Layers className="w-8 h-8 text-cyan-400" />
                  </div>
                </div>
              }
            >
              <Canvas camera={{ position: [0, 0, 4.2], fov: 42 }} dpr={[1, 2]}>
                <FloatingDocumentStack
                  isDragging={isDragging}
                  absorbPulse={absorbPulse}
                  pointerPos={pointerPos}
                />
              </Canvas>
            </WebGLErrorBoundary>
          </div>
        )}

        <div className={compact ? 'text-left' : 'max-w-md'}>
          <div className="uiverse-holo-badge inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-cyan-500/35 text-cyan-200 font-mono text-[11px] uppercase tracking-wider mb-2">
            <Sparkles className="w-3 h-3 text-cyan-300" />
            <span>Zero-Upload Local OCR</span>
          </div>
          <h2 className={`font-semibold tracking-tight text-zinc-100 ${compact ? 'text-sm' : 'text-xl md:text-2xl'}`}>
            {isDragging ? 'Release to absorb files' : compact ? 'Drop more pages or import PDF' : 'Drop book pages, worksheets, or a PDF'}
          </h2>
          {!compact && (
            <>
              <p className="mt-1.5 text-xs md:text-sm text-zinc-400 leading-relaxed">
                Instant English + Arabic OCR with watermark suppression, or import an existing PDF.{' '}
                <span className="inline [@media(pointer:coarse)]:hidden">
                  Native{' '}
                  <kbd className="uiverse-kbd-cap px-1.5 py-0.5 text-[11px] font-mono text-zinc-200">
                    Ctrl+F
                  </kbd>{' '}
                  &amp;{' '}
                  <kbd className="uiverse-kbd-cap px-1.5 py-0.5 text-[11px] font-mono text-zinc-200">
                    Ctrl+K
                  </kbd>{' '}
                  search.
                </span>
                <span className="hidden [@media(pointer:coarse)]:inline text-cyan-300/90">
                  Search any page instantly.
                </span>
              </p>
              <p
                dir="rtl"
                lang="ar"
                className="mt-2 text-xs md:text-sm text-cyan-300/85 font-medium"
              >
                يدعم استخراج النصوص العربية والإنجليزية بدقة عالية — ابحث في أي صفحة فوراً
              </p>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <CyberGlowButton
            type="button"
            onClick={() => {
              sfx.playJumpClick();
              fileInputRef.current?.click();
            }}
            innerClassName="px-4 py-2 text-xs md:text-sm font-medium"
          >
            <FileUp className="w-4 h-4 text-cyan-400" />
            <span>Select Images / PDF</span>
          </CyberGlowButton>

          <button
            type="button"
            onClick={() => {
              sfx.playJumpClick();
              cameraInputRef.current?.click();
            }}
            className="uiverse-key-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-zinc-200 font-medium text-xs md:text-sm cursor-pointer"
          >
            <Camera className="w-4 h-4 text-violet-400" />
            <span>Snap Photo</span>
          </button>

          {!compact && onTrySample && (
            <button
              type="button"
              onClick={() => {
                sfx.playJumpClick();
                onTrySample();
              }}
              className="uiverse-key-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-cyan-300 font-medium text-xs md:text-sm cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 text-cyan-400" />
              <span>Try a sample page</span>
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
};
