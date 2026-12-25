import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Share,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  useConnectivityDetails,
  usePWAInstall,
  useServiceWorkerUpdate,
} from '../lib/pwa';
import { formatEAT } from '../lib/verification';
import { iosSpringSheet } from '../lib/motion';
import { BrandLogo } from './BrandLogo';

const INSTALL_DISMISSED_KEY = 'eduquench-pwa-dismissed';

export const PwaPrompts: React.FC = () => {
  const { isOnline, justReconnected, lastOnlineAt } = useConnectivityDetails();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const {
    needRefresh,
    offlineReady,
    updateApp,
    dismissUpdate,
    dismissOfflineReady,
  } = useServiceWorkerUpdate();

  const [showCard, setShowCard] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(INSTALL_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (isInstalled || dismissed) return;
    if (!isInstallable && !isIOS) return;
    const timer = window.setTimeout(() => setShowCard(true), 6000);
    return () => window.clearTimeout(timer);
  }, [dismissed, isInstallable, isInstalled, isIOS]);

  // Auto-hide the one-time "offline ready" confirmation after 4.5s
  useEffect(() => {
    if (!offlineReady) return;
    const timer = window.setTimeout(() => dismissOfflineReady(), 4500);
    return () => window.clearTimeout(timer);
  }, [dismissOfflineReady, offlineReady]);

  const dismiss = () => {
    setShowCard(false);
    setDismissed(true);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, 'true');
    } catch {
      // Ignore
    }
  };

  return (
    <>
      {/* Clear Offline Indicator (positioned above mobile bottom nav) */}
      <AnimatePresence>
        {!isOnline && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={iosSpringSheet}
            className="no-print fixed bottom-20 left-3 right-3 z-50 mx-auto flex max-w-md items-start gap-2.5 rounded-2xl border border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] px-4 py-2.5 text-[12.5px] text-[var(--tone-warning)] shadow-md backdrop-blur-sm sm:right-auto sm:mx-0 md:bottom-4 md:left-4"
          >
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.9} />
            <div className="min-w-0">
              <p className="font-semibold leading-snug">
                You’re offline — showing last saved schedule
              </p>
              <p className="mt-0.5 text-[11.5px] opacity-90">
                Some data may be outdated
                {lastOnlineAt ? ` · Saved ${formatEAT(lastOnlineAt)}` : ''}.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Brief Reconnected Toast */}
      <AnimatePresence>
        {isOnline && justReconnected && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={iosSpringSheet}
            className="no-print fixed bottom-20 left-3 z-50 flex items-center gap-2 rounded-full border border-[var(--tone-success)]/35 bg-[var(--tone-paper)] px-4 py-2 text-[12.5px] font-medium text-[var(--tone-success)] shadow-md md:bottom-4 md:left-4"
          >
            <Wifi className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            <span>Back online — syncing latest data</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* One-time Offline Ready Confirmation */}
      <AnimatePresence>
        {isOnline && !justReconnected && offlineReady && !needRefresh && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 14 }}
            transition={iosSpringSheet}
            className="no-print fixed bottom-20 left-3 z-40 flex items-center gap-2 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 py-2 text-[12px] font-medium text-[var(--tone-ink-muted)] shadow-md md:bottom-4 md:left-4"
          >
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--tone-success)]" />
            <span>Ready for offline viewing</span>
            <button
              type="button"
              onClick={dismissOfflineReady}
              aria-label="Dismiss offline ready message"
              className="ml-1 rounded-full p-0.5 text-[var(--tone-ink-subtle)] hover:text-[var(--tone-ink)]"
            >
              <X className="h-3 w-3" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Safe App Update Prompt (never force-reloads mid-lesson) */}
      <AnimatePresence>
        {needRefresh && (
          <motion.aside
            role="status"
            aria-live="polite"
            aria-label="App update ready"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={iosSpringSheet}
            className="no-print tone-paper fixed bottom-20 right-3 z-50 flex w-[calc(100vw-1.5rem)] max-w-[330px] items-center justify-between gap-3 px-4 py-3 shadow-lg md:bottom-4 md:right-4"
          >
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[var(--tone-ink)]">
                Update ready
              </p>
              <p className="text-[12px] text-[var(--tone-ink-muted)]">
                Refresh when convenient after your lesson.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => void updateApp()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-3.5 text-[12px] font-medium text-[var(--tone-ink-on-accent)]"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={2} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={dismissUpdate}
                aria-label="Dismiss update notification"
                className="rounded-full p-1 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Friendly, Non-Intrusive Install Eduquench Banner */}
      <AnimatePresence>
        {showCard && !isInstalled && !dismissed && !needRefresh && (
          <motion.aside
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={iosSpringSheet}
            aria-label="Install Eduquench app"
            className="no-print tone-paper fixed bottom-20 right-3 z-40 w-[calc(100vw-1.5rem)] max-w-[340px] p-4 md:bottom-4 md:right-4"
          >
            <div className="flex items-start gap-3">
              <BrandLogo size={38} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-[var(--tone-ink)]">
                  Install Eduquench
                </p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--tone-ink-muted)]">
                  Add to your phone for quick offline schedule, attendance, and receipt access on low
                  data.
                </p>
                <div className="mt-3 flex items-center gap-2">
                  {isInstallable ? (
                    <button
                      type="button"
                      onClick={() => void install()}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
                      <span>Install</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowIOSGuide(true)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
                    >
                      <Share className="h-3.5 w-3.5" strokeWidth={1.8} />
                      <span>How to install</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={dismiss}
                    className="inline-flex min-h-[38px] items-center rounded-full px-3 text-[12.5px] font-medium text-[var(--tone-ink-subtle)] hover:text-[var(--tone-ink)]"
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
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setShowIOSGuide(false)}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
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
                    On iOS Safari, saved schedules and attendance work offline after installing.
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
                    Tap the <strong className="text-[var(--tone-ink)]">Share</strong> icon in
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
                  <span>Open Eduquench from your home screen for full-screen access.</span>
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
