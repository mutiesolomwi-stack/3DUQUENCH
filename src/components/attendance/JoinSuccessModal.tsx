import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  X,
} from 'lucide-react';
import { iosSpringSheet } from '../../lib/motion';

const AUTO_REDIRECT_SECONDS = 2;

export interface JoinSuccessModalProps {
  open: boolean;
  /** Class or session title displayed in the confirmation header. */
  className: string;
  /** Single-use join token returned by the join API. */
  joinToken: string;
  /** Destination Google Meet, Microsoft Teams, or Zoom meeting URL. */
  meetingUrl?: string | null;
  /** Called when the student chooses to stay on the current page or closes the modal. */
  onClose: () => void;
  /** Set to false to disable the 2-second automatic redirect countdown. */
  autoRedirect?: boolean;
}

/** Validates and normalizes a meeting URL, rejecting missing or non-HTTP(S) values. */
export function getSafeMeetingUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function getMeetingPlatformLabel(safeUrl: string | null): string {
  if (!safeUrl) return 'live class';
  const lower = safeUrl.toLowerCase();
  if (lower.includes('meet.google.com')) return 'Google Meet';
  if (lower.includes('teams.microsoft.com') || lower.includes('teams.live.com')) {
    return 'Microsoft Teams';
  }
  if (lower.includes('zoom.us')) return 'Zoom';
  return 'live class';
}

export const JoinSuccessModal: React.FC<JoinSuccessModalProps> = ({
  open,
  className,
  joinToken,
  meetingUrl,
  onClose,
  autoRedirect = true,
}) => {
  const safeMeetingUrl = useMemo(() => getSafeMeetingUrl(meetingUrl), [meetingUrl]);
  const platformLabel = useMemo(
    () => getMeetingPlatformLabel(safeMeetingUrl),
    [safeMeetingUrl]
  );

  const [countdown, setCountdown] = useState<number>(AUTO_REDIRECT_SECONDS);
  const [autoRedirectCancelled, setAutoRedirectCancelled] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [copied, setCopied] = useState(false);

  const hasValidUrl = Boolean(safeMeetingUrl);

  const handleEnterClass = useCallback(() => {
    if (!safeMeetingUrl) return;
    setAutoRedirectCancelled(true);
    setRedirecting(true);
    window.location.href = safeMeetingUrl;
  }, [safeMeetingUrl]);

  const handleStay = useCallback(() => {
    setAutoRedirectCancelled(true);
    setRedirecting(false);
    onClose();
  }, [onClose]);

  const handleCopyToken = async () => {
    if (!joinToken) return;
    try {
      await navigator.clipboard.writeText(joinToken);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable in constrained browsers
    }
  };

  // Reset countdown state whenever the modal opens with a new join token
  useEffect(() => {
    if (!open) return;
    setCountdown(AUTO_REDIRECT_SECONDS);
    setAutoRedirectCancelled(false);
    setRedirecting(false);
    setCopied(false);
  }, [open, joinToken, safeMeetingUrl]);

  // Allow dismissing with Escape (also cancels pending auto-redirect)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleStay();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleStay]);

  // 2-second auto-redirect countdown when a valid meeting URL exists
  useEffect(() => {
    if (!open || !hasValidUrl || !autoRedirect || autoRedirectCancelled || redirecting) {
      return;
    }

    if (countdown <= 0) {
      handleEnterClass();
      return;
    }

    const timer = window.setTimeout(() => {
      setCountdown((prev) => prev - 1);
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [open, hasValidUrl, autoRedirect, autoRedirectCancelled, redirecting, countdown, handleEnterClass]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          onClick={handleStay}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="join-success-title"
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={iosSpringSheet}
            onClick={(e) => e.stopPropagation()}
            className="tone-paper w-full max-w-md p-6"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--tone-success)]/12 text-[var(--tone-success)]">
                  <CheckCircle2 className="h-5 w-5" strokeWidth={1.9} />
                </span>
                <div>
                  <p className="text-[12.5px] font-semibold text-[var(--tone-success)]">
                    Verified &amp; ready to join
                  </p>
                  <h3
                    id="join-success-title"
                    className="mt-0.5 text-[19px] font-semibold leading-snug text-[var(--tone-ink)]"
                  >
                    {className || 'Live class session'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={handleStay}
                aria-label="Stay on this page and close modal"
                className="rounded-full p-1.5 text-[var(--tone-ink-subtle)] transition-colors hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Confirmation Copy */}
            <p className="mt-3.5 text-[13.5px] leading-relaxed text-[var(--tone-ink-muted)]">
              Your payment entitlement and registered device are verified, and your join event has
              been logged. Keep this single-use token handy:
            </p>

            {/* Single-Use Join Token */}
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] px-4 py-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--tone-ink-subtle)]">
                  Single-use join token
                </p>
                <span className="font-mono-code text-[18px] font-semibold tracking-[0.16em] text-[var(--tone-accent)]">
                  {joinToken}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyToken()}
                aria-label="Copy join token"
                className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--tone-accent-border)] bg-[var(--tone-paper)] px-3 text-[12px] font-medium text-[var(--tone-accent)] transition-colors hover:bg-[var(--tone-accent-soft)]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.8} />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            {/* Destination URL or Missing-URL Error */}
            {hasValidUrl ? (
              <div className="mt-3.5 space-y-2">
                <p className="flex items-start gap-1.5 break-all text-[12.5px] text-[var(--tone-ink-subtle)]">
                  <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
                  <span>
                    Destination ({platformLabel}):{' '}
                    <span className="text-[var(--tone-ink-muted)]">{safeMeetingUrl}</span>
                  </span>
                </p>

                {autoRedirect && !autoRedirectCancelled && !redirecting && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="flex items-center justify-between gap-2 rounded-lg bg-[var(--tone-paper-muted)]/70 px-3 py-2 text-[12.5px] text-[var(--tone-ink-muted)]"
                  >
                    <span className="tabular-nums">
                      Opening {platformLabel} in{' '}
                      <strong className="font-semibold text-[var(--tone-ink)]">
                        {countdown}s
                      </strong>
                      …
                    </span>
                    <button
                      type="button"
                      onClick={() => setAutoRedirectCancelled(true)}
                      className="text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
                    >
                      Pause
                    </button>
                  </div>
                )}

                {redirecting && (
                  <p
                    role="status"
                    aria-live="polite"
                    className="text-[12.5px] font-medium text-[var(--tone-accent)]"
                  >
                    Redirecting to {platformLabel}…
                  </p>
                )}
              </div>
            ) : (
              <div
                role="alert"
                className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-[var(--tone-danger)]/30 bg-[var(--tone-danger-soft)] px-3.5 py-3 text-[13px] text-[var(--tone-danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.9} />
                <div>
                  <p className="font-semibold">Meeting link is missing or invalid</p>
                  <p className="mt-0.5 text-[12px] opacity-90">
                    Your join token was recorded, but no valid {platformLabel} URL is set for this
                    session. Please stay on this page and notify your teacher.
                  </p>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={!hasValidUrl || redirecting}
                onClick={handleEnterClass}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full bg-[var(--tone-accent)] px-5 text-[14px] font-semibold text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>{redirecting ? `Opening ${platformLabel}…` : 'Enter Class Now'}</span>
                {!redirecting && <ArrowRight className="h-4 w-4" strokeWidth={2} />}
              </button>

              <button
                type="button"
                onClick={handleStay}
                className="inline-flex min-h-[42px] w-full items-center justify-center rounded-full border border-[var(--tone-border)] bg-transparent px-4 text-[13.5px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:border-[var(--tone-border-strong)] hover:text-[var(--tone-ink)]"
              >
                Stay on this page
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
