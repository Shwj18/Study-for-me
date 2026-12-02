import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, AlertTriangle, ExternalLink } from 'lucide-react';
import type { OAuthProviderStatus } from '../hooks/useAuthSession';
import { sfx } from '../audio/sfxEngine';

interface AuthModalProps {
  open: boolean;
  providers: OAuthProviderStatus;
  onClose: () => void;
}

const PROVIDER_ENV_HINTS: Record<
  'google' | 'github',
  { label: string; keys: string[]; callbackPath: string; consoleName: string }
> = {
  google: {
    label: 'Google',
    keys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    callbackPath: '/api/auth/google/callback',
    consoleName: 'Google Cloud Console',
  },
  github: {
    label: 'GitHub',
    keys: ['GITHUB_ID', 'GITHUB_SECRET'],
    callbackPath: '/api/auth/github/callback',
    consoleName: 'GitHub Developer Settings',
  },
};

const GoogleIcon = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
    />
  </svg>
);

const GitHubIcon = () => (
  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.11.78-.25.78-.55 0-.27-.01-1.17-.01-2.12-3.2.69-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.02 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.16-1.18 3.16-1.18.63 1.59.24 2.76.12 3.05.74.81 1.18 1.83 1.18 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14 0 1.54-.01 2.79-.01 3.17 0 .31.21.67.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z" />
  </svg>
);

export const AuthModal: React.FC<AuthModalProps> = ({ open, providers, onClose }) => {
  const [missingProvider, setMissingProvider] = useState<'google' | 'github' | null>(null);

  const handleOAuthRedirect = (provider: 'google' | 'github') => {
    sfx.playJumpClick();
    if (!providers[provider]) {
      setMissingProvider(provider);
      return;
    }
    window.location.href = `/api/auth/${provider}`;
  };

  const handleClose = () => {
    setMissingProvider(null);
    onClose();
  };

  const hint = missingProvider ? PROVIDER_ENV_HINTS[missingProvider] : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/15 bg-[#09090b] p-6 shadow-[0_0_50px_rgba(34,211,238,0.12)]"
          >
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <h2 className="text-lg font-semibold text-zinc-100">
                  Sign in to lumen.study
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Passwordless OAuth 2.0 to save &amp; search your PDFs anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-white/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => handleOAuthRedirect('google')}
                className="w-full flex items-center justify-between py-2.5 px-4 rounded-xl border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] text-sm font-medium text-zinc-100 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <GoogleIcon />
                  <span>Continue with Google</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-zinc-500" />
              </button>

              <button
                type="button"
                onClick={() => handleOAuthRedirect('github')}
                className="w-full flex items-center justify-between py-2.5 px-4 rounded-xl border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] text-sm font-medium text-zinc-100 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <GitHubIcon />
                  <span>Continue with GitHub</span>
                </span>
                <ExternalLink className="w-3.5 h-3.5 text-zinc-500" />
              </button>
            </div>

            {hint && (
              <div className="mt-4 rounded-xl border border-amber-500/35 bg-amber-950/25 p-3.5 text-xs text-amber-200 space-y-1.5">
                <div className="flex items-center gap-2 font-medium text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{hint.label} OAuth keys missing in .env.local</span>
                </div>
                <p className="text-[11px] text-amber-200/80 leading-relaxed">
                  Add <code className="font-mono text-amber-100">{hint.keys.join(' & ')}</code> to{' '}
                  <code className="font-mono text-amber-100">.env.local</code> (see{' '}
                  <code className="font-mono text-amber-100">.env.example</code>) with callback URL{' '}
                  <code className="font-mono text-amber-100">
                    {window.location.origin}
                    {hint.callbackPath}
                  </code>{' '}
                  in {hint.consoleName}, then restart <code className="font-mono">npm run auth:server</code>.
                </p>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
