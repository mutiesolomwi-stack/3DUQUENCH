import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../lib/pwa';
import { iosSpringSheet } from '../lib/motion';

interface PWAInstallButtonProps {
  variant?: 'pill' | 'row';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'pill',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Hide completely once installed / running in standalone mode
  if (isInstalled) return null;
  if (!isInstallable && !isIOS) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'row' ? (
        <button
          type="button"
          onClick={handleClick}
          className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)] px-4 text-[13px] font-medium text-[var(--tone-accent)] transition-colors hover:bg-[var(--tone-accent)] hover:text-[var(--tone-ink-on-accent)] ${className}`}
        >
          {isInstallable ? (
            <Download className="h-4 w-4 shrink-0" strokeWidth={1.8} />
          ) : (
            <Smartphone className="h-4 w-4 shrink-0" strokeWidth={1.8} />
          )}
          <span>{isInstallable ? 'Install Eduquench app' : 'Add to iPhone Home Screen'}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] ${className}`}
        >
          {isInstallable ? (
            <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
          ) : (
            <Share className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
          )}
          <span>{isInstallable ? 'Install app' : 'Install on iOS'}</span>
        </button>
      )}

      <AnimatePresence>
        {showIOSGuide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowIOSGuide(false)}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper w-full max-w-sm p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3
                    id="ios-install-title"
                    className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]"
                  >
                    Add Eduquench to Home Screen
                  </h3>
                  <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
                    Quick access to your saved class schedule and attendance on iPhone or iPad.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close installation guide"
                  className="rounded-full p-1.5 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-[13.5px] text-[var(--tone-ink-muted)]">
                <li className="flex gap-3">
                  <span className="font-mono-code tabular-nums text-[var(--tone-accent)]">01</span>
                  <span>
                    Tap the <strong className="text-[var(--tone-ink)]">Share</strong> button in
                    Safari’s toolbar.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono-code tabular-nums text-[var(--tone-accent)]">02</span>
                  <span>
                    Scroll down and select{' '}
                    <strong className="text-[var(--tone-ink)]">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="font-mono-code tabular-nums text-[var(--tone-accent)]">03</span>
                  <span>Launch Eduquench from your home screen for full-screen access.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 h-11 w-full rounded-full bg-[var(--tone-accent)] text-[13.5px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
              >
                Got it
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
