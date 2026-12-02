import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Timer, Play, Pause, RotateCcw, Coffee, Flame } from 'lucide-react';
import { sfx } from '../audio/sfxEngine';

const FOCUS_SECONDS = 25 * 60;
const BREAK_SECONDS = 5 * 60;

export const PomodoroTimer: React.FC = () => {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<'focus' | 'break'>('focus');
  const [secondsLeft, setSecondsLeft] = useState(FOCUS_SECONDS);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          sfx.playTimerChime();
          const nextMode = mode === 'focus' ? 'break' : 'focus';
          setMode(nextMode);
          setRunning(false);
          return nextMode === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, mode]);

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const switchMode = (next: 'focus' | 'break') => {
    sfx.playJumpClick();
    setRunning(false);
    setMode(next);
    setSecondsLeft(next === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          sfx.playJumpClick();
          setExpanded((v) => !v);
        }}
        className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-all cursor-pointer ${
          running
            ? 'border-cyan-400/50 bg-cyan-500/10 text-cyan-300 shadow-[0_0_15px_rgba(34,211,238,0.18)]'
            : 'border-white/10 bg-white/5 text-zinc-300 hover:border-white/25'
        }`}
        title="Focus Timer (25/5 Pomodoro)"
      >
        <Timer className={`w-3.5 h-3.5 ${running ? 'animate-pulse text-cyan-400' : 'text-zinc-400'}`} />
        <span>
          {mins}:{secs}
        </span>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 28 }}
            className="absolute right-0 mt-2 w-60 rounded-xl border border-white/15 bg-zinc-950/95 backdrop-blur-xl p-3.5 shadow-2xl z-50"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                Focus Timer
              </span>
              <div className="flex items-center gap-1 rounded-lg bg-white/5 p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => switchMode('focus')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono transition-colors cursor-pointer ${
                    mode === 'focus' ? 'bg-cyan-500/20 text-cyan-300' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Flame className="w-3 h-3" />
                  25m
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('break')}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono transition-colors cursor-pointer ${
                    mode === 'break' ? 'bg-violet-500/20 text-violet-300' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Coffee className="w-3 h-3" />
                  5m
                </button>
              </div>
            </div>

            <div className="text-center font-mono text-3xl font-semibold tracking-tight text-zinc-100 my-2">
              {mins}:{secs}
            </div>

            <div className="flex items-center justify-center gap-2 mt-3">
              <button
                type="button"
                onClick={() => {
                  sfx.playJumpClick();
                  setRunning((r) => !r);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-medium text-xs transition-colors cursor-pointer"
              >
                {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{running ? 'Pause' : 'Start'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  sfx.playRotateTick();
                  setRunning(false);
                  setSecondsLeft(mode === 'focus' ? FOCUS_SECONDS : BREAK_SECONDS);
                }}
                className="p-1.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-zinc-300 transition-colors cursor-pointer"
                title="Reset timer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
