import React from 'react';

interface CyberGlowButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
  innerClassName?: string;
}

/**
 * Uiverse-style rotating conic-gradient neon border button.
 */
export const CyberGlowButton: React.FC<CyberGlowButtonProps> = ({
  children,
  className = '',
  innerClassName = 'px-4 py-2 text-xs sm:text-sm font-semibold',
  disabled,
  ...props
}) => {
  return (
    <button
      {...props}
      disabled={disabled}
      className={`uiverse-glow-btn cursor-pointer disabled:opacity-50 disabled:pointer-events-none ${className}`}
    >
      <span className={`uiverse-glow-btn-inner ${innerClassName}`}>{children}</span>
    </button>
  );
};

interface CyberToggleSwitchProps {
  checked: boolean;
  onChange: () => void;
  label?: string;
  activeColor?: 'cyan' | 'violet';
}

/**
 * Uiverse-style sleek neon pill toggle switch.
 */
export const CyberToggleSwitch: React.FC<CyberToggleSwitchProps> = ({
  checked,
  onChange,
  label,
  activeColor = 'violet',
}) => {
  const glowBg =
    activeColor === 'cyan'
      ? 'bg-cyan-500/25 border-cyan-400/70 shadow-[0_0_12px_rgba(34,211,238,0.3)]'
      : 'bg-violet-500/25 border-violet-400/70 shadow-[0_0_12px_rgba(167,139,250,0.3)]';
  const knobColor =
    activeColor === 'cyan'
      ? 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.9)]'
      : 'bg-violet-400 shadow-[0_0_8px_rgba(167,139,250,0.9)]';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="inline-flex items-center gap-2 cursor-pointer select-none group"
    >
      <span
        className={`relative w-9 h-5 rounded-full border transition-all duration-200 ${
          checked ? glowBg : 'bg-zinc-900 border-white/15 group-hover:border-white/30'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full transition-transform duration-200 ${
            checked ? `translate-x-4 ${knobColor}` : 'translate-x-0 bg-zinc-400'
          }`}
        />
      </span>
      {label && (
        <span
          className={`font-mono text-[11px] transition-colors ${
            checked ? 'text-zinc-100' : 'text-zinc-400 group-hover:text-zinc-200'
          }`}
        >
          {label}
        </span>
      )}
    </button>
  );
};

/**
 * Uiverse-style dual-ring cyber radar loader for OCR processing.
 */
export const UiverseRadarLoader: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <span
    className="relative inline-flex items-center justify-center shrink-0"
    style={{ width: size, height: size }}
    aria-hidden="true"
  >
    <span className="uiverse-radar-outer absolute inset-0 rounded-full border-2 border-transparent border-t-cyan-400 border-r-cyan-400/40" />
    <span className="uiverse-radar-inner absolute inset-[3px] rounded-full border-2 border-transparent border-b-violet-400 border-l-violet-400/40" />
  </span>
);

/**
 * Uiverse-style concentric sonar pulse status dot.
 */
export const UiversePulseDot: React.FC<{ color?: 'cyan' | 'emerald' | 'violet' }> = ({
  color = 'cyan',
}) => {
  const dotColor =
    color === 'emerald'
      ? 'bg-emerald-400'
      : color === 'violet'
      ? 'bg-violet-400'
      : 'bg-cyan-400';

  return (
    <span className="relative inline-flex h-2 w-2 shrink-0">
      <span className={`uiverse-sonar-ring absolute inset-0 rounded-full ${dotColor}`} />
      <span className={`relative inline-flex rounded-full h-2 w-2 ${dotColor}`} />
    </span>
  );
};

/**
 * Uiverse-style animated 4-bar equalizer visualizer for the SFX mute/unmute button.
 */
export const UiverseAudioWave: React.FC<{ active: boolean }> = ({ active }) => {
  const delays = ['0ms', '180ms', '90ms', '260ms'];
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5 w-4 justify-center" aria-hidden="true">
      {delays.map((delay, i) => (
        <span
          key={i}
          style={active ? { animationDelay: delay } : undefined}
          className={`w-[2.5px] rounded-full transition-all duration-200 ${
            active
              ? 'h-full bg-cyan-400 uiverse-eq-bar'
              : 'h-[3px] bg-zinc-500'
          }`}
        />
      ))}
    </span>
  );
};
