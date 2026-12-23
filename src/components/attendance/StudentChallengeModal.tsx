import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Camera, CheckCircle2, Clock, HelpCircle } from 'lucide-react';
import { formatRemainingSeconds } from '../../lib/attendance/codeEngine';
import { iosSpringSheet, playSoftChime } from '../../lib/motion';
import type { RandomChallenge } from '../../types/eduquench';

interface StudentChallengeModalProps {
  challenge: RandomChallenge | null;
  onAnswer: (
    challengeId: string,
    options?: { answerText?: string; selfieConsent?: boolean }
  ) => Promise<{ ok: boolean; code?: string; message: string }>;
  onExpired: (challengeId: string) => void;
}

export const StudentChallengeModal: React.FC<StudentChallengeModalProps> = ({
  challenge,
  onAnswer,
  onExpired,
}) => {
  const [answerText, setAnswerText] = useState('');
  const [selfieConsent, setSelfieConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [remainingMs, setRemainingMs] = useState(60_000);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const expiredFiredRef = useRef<string | null>(null);

  useEffect(() => {
    if (!challenge) {
      setFeedback(null);
      setAnswerText('');
      setSelfieConsent(false);
      return;
    }
    setFeedback(null);
    setAnswerText('');
    setSelfieConsent(false);
  }, [challenge?.id]);

  useEffect(() => {
    if (!challenge) return;
    const expiresMs = new Date(challenge.expiresAt).getTime();

    const tick = () => {
      const left = Math.max(0, expiresMs - Date.now());
      setRemainingMs(left);
      if (left === 0 && expiredFiredRef.current !== challenge.id) {
        expiredFiredRef.current = challenge.id;
        onExpired(challenge.id);
        setFeedback({
          ok: false,
          msg: 'Too late — the timer ran out and this check was recorded as missed.',
        });
      }
    };

    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [challenge, onExpired]);

  const visible = Boolean(challenge && challenge.id !== dismissedId);
  const totalMs = Math.max(1000, (challenge?.durationSeconds ?? 60) * 1000);
  const progressPct = Math.min(100, Math.max(0, (remainingMs / totalMs) * 100));
  const isUrgent = remainingMs > 0 && remainingMs <= 15_000;
  const isExpired = remainingMs === 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge || isExpired) return;
    setSubmitting(true);
    setFeedback(null);
    const res = await onAnswer(challenge.id, {
      answerText: challenge.type === 'question' ? answerText : undefined,
      selfieConsent: challenge.type === 'optional_selfie' ? selfieConsent : undefined,
    });
    setSubmitting(false);
    setFeedback({ ok: res.ok, msg: res.message });
    playSoftChime(res.ok);
    if (res.ok) {
      window.setTimeout(() => setDismissedId(challenge.id), 900);
    }
  };

  return (
    <AnimatePresence>
      {visible && challenge && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="student-challenge-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            transition={iosSpringSheet}
            onSubmit={(e) => void handleSubmit(e)}
            className="tone-paper w-full max-w-md overflow-hidden p-6 shadow-2xl"
          >
            {/* Header & live countdown */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--tone-accent)]">
                  <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.9} />
                  <span>Live attendance check</span>
                </p>
                <h2
                  id="student-challenge-title"
                  className="mt-1.5 text-[20px] font-semibold leading-snug text-[var(--tone-ink)]"
                >
                  {challenge.prompt}
                </h2>
              </div>

              <span
                aria-live="polite"
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[13px] font-semibold tabular-nums ${
                  isExpired
                    ? 'bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                    : isUrgent
                      ? 'bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]'
                      : 'bg-[var(--tone-accent-wash)] text-[var(--tone-accent)]'
                }`}
              >
                <Clock className="h-3.5 w-3.5" strokeWidth={1.9} />
                <span>{formatRemainingSeconds(remainingMs)}</span>
              </span>
            </div>

            {/* Countdown progress bar */}
            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[var(--tone-border)]/70">
              <div
                className={`h-full rounded-full transition-[width] duration-200 ease-linear ${
                  isExpired
                    ? 'bg-[var(--tone-danger)]'
                    : isUrgent
                      ? 'bg-[var(--tone-warning)]'
                      : 'bg-[var(--tone-accent)]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Response controls based on challenge type */}
            <div className="mt-5 space-y-3">
              {challenge.type === 'question' && (
                <label className="block text-[13px] font-medium text-[var(--tone-ink-muted)]">
                  Your answer
                  <input
                    type="text"
                    autoFocus
                    required
                    disabled={isExpired || submitting}
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                    placeholder="Type your answer..."
                    className="mt-1.5 h-12 w-full rounded-[12px] border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-4 text-base text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus-visible:outline-2 focus-visible:outline-[var(--tone-accent)] disabled:opacity-60"
                  />
                </label>
              )}

              {challenge.type === 'optional_selfie' && (
                <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/50 p-3 text-[13px] text-[var(--tone-ink-muted)]">
                  <input
                    type="checkbox"
                    checked={selfieConsent}
                    disabled={isExpired || submitting}
                    onChange={(e) => setSelfieConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--tone-accent)]"
                  />
                  <Camera className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-accent)]" strokeWidth={1.7} />
                  <span>
                    Optional: consent to a short-lived selfie check (automatically deleted after
                    verification).
                  </span>
                </label>
              )}

              {feedback && (
                <div
                  className={`flex items-start gap-2 rounded-xl border p-3 text-[13px] font-medium ${
                    feedback.ok
                      ? 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                      : 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                  }`}
                >
                  {feedback.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.9} />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.9} />
                  )}
                  <span>{feedback.msg}</span>
                </div>
              )}
            </div>

            <div className="mt-6 flex gap-2.5">
              {isExpired ? (
                <button
                  type="button"
                  onClick={() => setDismissedId(challenge.id)}
                  className="min-h-[48px] flex-1 rounded-full border border-[var(--tone-border-strong)] text-[14.5px] font-medium text-[var(--tone-ink)]"
                >
                  Dismiss
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[15px] font-medium text-[var(--tone-ink-on-accent)] shadow-[0_6px_18px_rgba(11,61,145,0.22)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" strokeWidth={1.9} />
                  <span>
                    {submitting
                      ? 'Submitting…'
                      : challenge.type === 'question'
                        ? 'Submit answer'
                        : 'Tap to confirm I am here'}
                  </span>
                </button>
              )}
            </div>
            <p className="mt-3 text-center text-[11.5px] text-[var(--tone-ink-subtle)]">
              Responses are timestamped and tied to your registered device as attendance evidence.
            </p>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
