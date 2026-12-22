import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../lib/pwa';
import { iosSpringSheet } from '../lib/motion';
import { BrandLogo } from './BrandLogo';

export const PwaPrompts: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showCard, setShowCard] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem('eduquench-pwa-dismissed') === 'true';
    } catch {
      return false;
    }
  });
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (isInstalled || dismissed) return;
    if (!isInstallable && !isIOS) return;
    const timer = window.setTimeout(() => setShowCard(true), 12000);
    return () => window.clearTimeout(timer);
  }, [dismissed, isInstallable, isInstalled, isIOS]);

  const dismiss = () => {
    setShowCard(false);
    setDismissed(true);
    try {
      localStorage.setItem('eduquench-pwa-dismissed', 'true');
    } catch {
      // Ignore
    }
  };

  return (
    <>
      {/* Subtle Offline Indicator */}
      <AnimatePresence>
        {!isOnline && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={iosSpringSheet}
            className="no-print fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-full border border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--tone-warning)] shadow-md"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
            <span>Offline mode — showing saved schedule &amp; records</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delayed Install Prompt Card */}
      <AnimatePresence>
        {showCard && !isInstalled && !dismissed && (
          <motion.aside
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={iosSpringSheet}
            aria-label="Install Eduquench app"
            className="no-print tone-paper fixed bottom-4 right-4 z-40 w-[calc(100vw-2rem)] max-w-[330px] p-4"
          >
            <div className="flex items-start gap-3">
              <BrandLogo size={38} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-[var(--tone-ink)]">
                  Install Eduquench
                </p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--tone-ink-muted)]">
                  Add to your home screen for low-data access and timely pop-up check alerts.
                </p>
                <div className="mt-3 flex items-center gap-2">
                  {isInstallable ? (
                    <button
                      type="button"
                      onClick={() => void install()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
                      <span>Install</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowIOSGuide(true)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
                    >
                      <Share className="h-3.5 w-3.5" strokeWidth={1.8} />
                      <span>How to install</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={dismiss}
                    className="inline-flex h-9 items-center rounded-full px-3 text-[12.5px] font-medium text-[var(--tone-ink-subtle)] hover:text-[var(--tone-ink)]"
                  >
                    Not now
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={dismiss}
                aria-label="Dismiss install prompt"
                className="rounded-full p-1 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]"
              >
                <X className="h-4 w-4" strokeWidth={1.7} />
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* iOS Safari Share-Sheet Guide Modal */}
      <AnimatePresence>
        {showIOSGuide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setShowIOSGuide(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper w-full max-w-sm p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                    Add to iPhone Home Screen
                  </h3>
                  <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
                    On iOS Safari, push alerts for attendance checks work after installing.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close guide"
                  className="rounded-full p-1 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ol className="mt-4 space-y-3 text-[13.5px] text-[var(--tone-ink-muted)]">
                <li className="flex gap-3">
                  <span className="font-mono-code tabular-nums text-[var(--tone-accent)]">01</span>
                  <span>
                    Tap the <strong className="text-[var(--tone-ink)]">Share</strong> icon in Safari’s toolbar.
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
                  <span>Open Eduquench from your home screen and allow check reminders.</span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 h-10 w-full rounded-full bg-[var(--tone-accent)] text-[13.5px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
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
