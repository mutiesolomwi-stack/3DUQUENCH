import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Loader2, RefreshCw, Sparkles, X } from 'lucide-react';
import { iosSpringSheet } from '../../lib/motion';

interface UpdateBannerProps {
  visible: boolean;
  isUpdating: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}

/**
 * Non-intrusive, mobile-first update banner displayed whenever a newer
 * service worker version is waiting to take control.
 */
export const UpdateBanner: React.FC<UpdateBannerProps> = ({
  visible,
  isUpdating,
  onUpdate,
  onDismiss,
}) => {
  return (
    <AnimatePresence>
      {visible && (
        <motion.aside
          role="alert"
          aria-live="assertive"
          aria-label="New version available"
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.98 }}
          transition={iosSpringSheet}
          className="no-print tone-paper fixed bottom-20 left-3 right-3 z-50 mx-auto max-w-md overflow-hidden rounded-[20px] border border-[var(--tone-accent-border)] p-4 shadow-xl sm:left-auto sm:right-4 sm:mx-0 sm:w-[360px] md:bottom-4"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]">
              <Sparkles className="h-4 w-4" strokeWidth={1.9} />
            </div>

            <div className="min-w-0 flex-1">
              <h3 className="text-[14.5px] font-semibold leading-snug text-[var(--tone-ink)]">
                New version available
              </h3>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-[var(--tone-ink-muted)]">
                A new version of Eduquench is ready. Please update to continue.
              </p>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  disabled={isUpdating}
                  onClick={onUpdate}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[13px] font-semibold text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] disabled:opacity-70"
                >
                  {isUpdating ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                      <span>Updating…</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>Update Now</span>
                    </>
                  )}
                </button>

                {!isUpdating && (
                  <button
                    type="button"
                    onClick={onDismiss}
                    className="inline-flex min-h-[40px] items-center rounded-full px-3 text-[12.5px] font-medium text-[var(--tone-ink-subtle)] hover:text-[var(--tone-ink)]"
                  >
                    Later
                  </button>
                )}
              </div>
            </div>

            {!isUpdating && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss update banner"
                className="rounded-full p-1 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]"
              >
                <X className="h-4 w-4" strokeWidth={1.8} />
              </button>
            )}
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
};
