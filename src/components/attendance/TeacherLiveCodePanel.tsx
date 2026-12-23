import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  Copy,
  Maximize2,
  Minimize2,
  Play,
  Radio,
  ShieldAlert,
  Shuffle,
  Square,
  Timer,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { formatEAT } from '../../lib/verification';
import { pickRandomQuestion } from '../../lib/attendance/codeEngine';
import { iosSpringSheet, playSoftChime } from '../../lib/motion';
import type { ClassSession } from '../../types/eduquench';

interface TeacherLiveCodePanelProps {
  liveSession: ClassSession;
  rosterCount: number;
  verifiedCount: number;
  pendingReviewCount: number;
  refreshNonce?: number;
}

export const TeacherLiveCodePanel: React.FC<TeacherLiveCodePanelProps> = ({
  liveSession,
  rosterCount,
  verifiedCount,
  pendingReviewCount,
  refreshNonce = 0,
}) => {
  const { state, toggleSessionWindow, getLiveSessionCode, dispatchRandomChallenge } =
    useEduquench();

  const [rotatingCode, setRotatingCode] = useState('000000');
  const [roundNumber, setRoundNumber] = useState(0);
  const [countdown, setCountdown] = useState(30);
  const [progressPct, setProgressPct] = useState(100);
  const [roundSubmissions, setRoundSubmissions] = useState(0);
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // Manual check dispatcher state
  const [checkType, setCheckType] = useState<'tap' | 'question' | 'optional_selfie'>('tap');
  const [checkPrompt, setCheckPrompt] = useState(
    'Quick check: Tap Confirm if you can see the worked example on screen.'
  );
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [durationSeconds, setDurationSeconds] = useState<45 | 60>(60);
  const [autoCheckEnabled, setAutoCheckEnabled] = useState(false);
  const [sending, setSending] = useState(false);
  const [dispatchFeedback, setDispatchFeedback] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  // Count failed / rate-limited / device-mismatch events in this session
  const failedAttemptCount = (state.attendanceEvents || []).filter(
    (evt) =>
      evt.sessionId === liveSession.id &&
      (evt.eventType === 'rate_limited' ||
        evt.eventType === 'device_mismatch' ||
        (evt.eventType === 'code_submitted' && !evt.success))
  ).length;

  // Poll server-derived rotating code every second (client never accesses session_secret)
  useEffect(() => {
    let active = true;
    const tick = async () => {
      const res = await getLiveSessionCode(liveSession.id);
      if (!active) return;
      if (res.code) setRotatingCode(res.code);
      setRoundNumber(res.round);
      setCountdown(res.secondsRemaining);
      setProgressPct(res.progressPct);
      setRoundSubmissions(res.roundSubmissions);
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [getLiveSessionCode, liveSession.id, liveSession.windowOpen, refreshNonce]);

  // Optional automatic random check every 3 minutes while window is open
  useEffect(() => {
    if (!autoCheckEnabled || !liveSession.windowOpen) return;
    const interval = window.setInterval(() => {
      const q = pickRandomQuestion();
      void dispatchRandomChallenge(liveSession.id, q.prompt, 'question', {
        correctAnswer: q.correctAnswer,
        durationSeconds: 60,
      });
    }, 180_000);
    return () => window.clearInterval(interval);
  }, [autoCheckEnabled, dispatchRandomChallenge, liveSession.id, liveSession.windowOpen]);

  // Handle Escape key for fullscreen share mode
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  const handleCopyCode = async () => {
    if (!liveSession.windowOpen) return;
    try {
      await navigator.clipboard.writeText(rotatingCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted iframe
    }
  };

  const handleTypeSelect = (nextType: 'tap' | 'question' | 'optional_selfie') => {
    setCheckType(nextType);
    setDispatchFeedback(null);
    if (nextType === 'tap') {
      setCheckPrompt('Quick check: Tap Confirm if you can see the worked example on screen.');
      setCorrectAnswer('');
    } else if (nextType === 'question') {
      const q = pickRandomQuestion();
      setCheckPrompt(q.prompt);
      setCorrectAnswer(q.correctAnswer);
    } else {
      setCheckPrompt('Optional check: Confirm your presence (selfie consent optional).');
      setCorrectAnswer('');
    }
  };

  const handlePickRandomQuestion = () => {
    const q = pickRandomQuestion();
    setCheckType('question');
    setCheckPrompt(q.prompt);
    setCorrectAnswer(q.correctAnswer);
    setDispatchFeedback(null);
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setDispatchFeedback(null);
    const res = await dispatchRandomChallenge(liveSession.id, checkPrompt, checkType, {
      correctAnswer: checkType === 'question' ? correctAnswer : undefined,
      durationSeconds,
    });
    setSending(false);
    setDispatchFeedback({ ok: res.ok, msg: res.message });
    playSoftChime(res.ok);
    if (res.ok) {
      window.setTimeout(() => setDispatchFeedback(null), 4000);
    }
  };

  const formattedCode = liveSession.windowOpen
    ? `${rotatingCode.slice(0, 3)} ${rotatingCode.slice(3)}`
    : '— — —';

  return (
    <>
      <section className="grid gap-5 lg:grid-cols-12">
        {/* Live Rotating Code Card */}
        <div className="tone-paper p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                {liveSession.windowOpen
                  ? 'Attendance window open · 30s HMAC rotation'
                  : 'Attendance window closed'}
              </p>
              <h2 className="mt-1 text-[22px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                {liveSession.title}
              </h2>
              <p className="tabular-nums mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
                {formatEAT(liveSession.startsAt)} – {formatEAT(liveSession.endsAt)} ·{' '}
                {liveSession.checksSent} checks sent
              </p>
            </div>

            <button
              type="button"
              onClick={() => toggleSessionWindow(liveSession.id, !liveSession.windowOpen)}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-[13.5px] font-medium transition-transform active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tone-accent)] ${
                liveSession.windowOpen
                  ? 'border border-[var(--tone-border-strong)] bg-[var(--tone-paper-muted)] text-[var(--tone-ink)]'
                  : 'bg-[var(--tone-accent)] text-white hover:bg-[var(--tone-accent-hover)]'
              }`}
            >
              {liveSession.windowOpen ? (
                <>
                  <Square className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Close window</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Open window</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-5 rounded-2xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[12.5px] font-medium text-[var(--tone-ink-subtle)]">
                  Share this code in Google Meet or Teams
                  {liveSession.windowOpen && roundNumber > 0 ? ` · Round #${roundNumber}` : ''}
                </p>
                <p
                  aria-live="polite"
                  className="font-mono-code tabular-nums mt-1.5 text-[40px] font-semibold leading-none tracking-[0.2em] text-[var(--tone-accent)] sm:text-[48px]"
                >
                  {formattedCode}
                </p>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <p className="text-[12px] text-[var(--tone-ink-subtle)]">Rotates in</p>
                  <p className="tabular-nums text-[24px] font-semibold leading-tight text-[var(--tone-ink)]">
                    {countdown}s
                  </p>
                </div>

                {liveSession.windowOpen && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyCode()}
                      aria-label="Copy rotating code"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tone-accent)]"
                    >
                      {copied ? (
                        <Check className="h-4 w-4 text-[var(--tone-success)]" strokeWidth={2} />
                      ) : (
                        <Copy className="h-4 w-4" strokeWidth={1.7} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setFullscreen(true)}
                      aria-label="Open fullscreen share view"
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--tone-accent)]"
                    >
                      <Maximize2 className="h-4 w-4" strokeWidth={1.7} />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[var(--tone-border)]/70">
              <div
                className="h-full rounded-full bg-[var(--tone-accent)] transition-[width] duration-1000 ease-linear"
                style={{ width: liveSession.windowOpen ? `${progressPct}%` : '0%' }}
              />
            </div>

            <p className="mt-3 text-[12px] text-[var(--tone-ink-subtle)]">
              Accepts current round ± 1 only · One submission per student per round · Rate-limited to
              5 attempts per minute on registered devices.
            </p>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
            <div className="rounded-xl bg-[var(--tone-paper-muted)]/60 p-3">
              <p className="tabular-nums text-[20px] font-semibold text-[var(--tone-accent)]">
                {roundSubmissions}
              </p>
              <p className="text-[12px] text-[var(--tone-ink-subtle)]">This round</p>
            </div>
            <div className="rounded-xl bg-[var(--tone-paper-muted)]/60 p-3">
              <p className="tabular-nums text-[20px] font-semibold text-[var(--tone-success)]">
                {verifiedCount} / {rosterCount}
              </p>
              <p className="text-[12px] text-[var(--tone-ink-subtle)]">Verified</p>
            </div>
            <div className="rounded-xl bg-[var(--tone-paper-muted)]/60 p-3">
              <p className="tabular-nums text-[20px] font-semibold text-[var(--tone-ink)]">
                {pendingReviewCount}
              </p>
              <p className="text-[12px] text-[var(--tone-ink-subtle)]">To review</p>
            </div>
            <div className="rounded-xl bg-[var(--tone-paper-muted)]/60 p-3">
              <p
                className={`tabular-nums text-[20px] font-semibold ${
                  failedAttemptCount > 0 ? 'text-[var(--tone-danger)]' : 'text-[var(--tone-ink)]'
                }`}
              >
                {failedAttemptCount}
              </p>
              <p className="text-[12px] text-[var(--tone-ink-subtle)]">Blocked / failed</p>
            </div>
          </div>
        </div>

        {/* Manual & Scheduled Pop-Up Checks Dispatcher */}
        <form
          onSubmit={(e) => void handleDispatch(e)}
          className="tone-paper flex flex-col justify-between p-5 sm:p-6 lg:col-span-5"
        >
          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="flex items-center gap-2 text-[17px] font-semibold text-[var(--tone-ink)]">
                <Radio className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
                <span>Send random pop-up check</span>
              </h3>

              <button
                type="button"
                onClick={handlePickRandomQuestion}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-full border border-[var(--tone-border)] px-2.5 text-[11.5px] font-medium text-[var(--tone-ink-muted)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-ink)]"
              >
                <Shuffle className="h-3 w-3" strokeWidth={1.8} />
                <span>Random Q</span>
              </button>
            </div>

            <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
              Appears immediately as a countdown modal on connected students’ phones. Missed checks
              log as evidence.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                  ['tap', 'Tap to confirm'],
                  ['question', 'Short question'],
                  ['optional_selfie', 'Optional selfie'],
                ] as const
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handleTypeSelect(t)}
                  className={`min-h-[36px] rounded-full px-3.5 text-[12.5px] font-medium transition-colors ${
                    checkType === t
                      ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                      : 'border border-[var(--tone-border)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-accent-border)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="mt-3 block text-[12px] font-medium text-[var(--tone-ink-subtle)]">
              Challenge prompt
              <textarea
                rows={2}
                required
                value={checkPrompt}
                onChange={(e) => setCheckPrompt(e.target.value)}
                className="mt-1 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-3 text-base font-normal text-[var(--tone-ink)] focus:border-[var(--tone-accent)] sm:text-[13.5px]"
              />
            </label>

            {checkType === 'question' && (
              <label className="mt-2.5 block text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                Expected short answer (kept private on server)
                <input
                  type="text"
                  required
                  value={correctAnswer}
                  onChange={(e) => setCorrectAnswer(e.target.value)}
                  placeholder="e.g. 56"
                  className="mt-1 h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-base font-normal text-[var(--tone-ink)] focus:border-[var(--tone-accent)] sm:text-[13.5px]"
                />
              </label>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 text-[12.5px] text-[var(--tone-ink-muted)]">
                <Timer className="h-3.5 w-3.5 text-[var(--tone-accent)]" strokeWidth={1.7} />
                <span>Window:</span>
                {([45, 60] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDurationSeconds(sec)}
                    className={`rounded-full px-2.5 py-0.5 text-[12px] font-medium tabular-nums ${
                      durationSeconds === sec
                        ? 'bg-[var(--tone-accent-wash)] text-[var(--tone-accent)] border border-[var(--tone-accent-border)]'
                        : 'border border-[var(--tone-border)] text-[var(--tone-ink-subtle)]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-[12px] text-[var(--tone-ink-muted)]">
                <input
                  type="checkbox"
                  checked={autoCheckEnabled}
                  onChange={(e) => setAutoCheckEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[var(--tone-accent)]"
                />
                <span>Auto every 3 min</span>
              </label>
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <button
              type="submit"
              disabled={sending}
              className="min-h-[44px] w-full rounded-full bg-[var(--tone-accent)] text-[14px] font-medium text-white transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] disabled:opacity-60"
            >
              {sending ? 'Dispatching check…' : 'Dispatch check to class'}
            </button>
            {dispatchFeedback && (
              <p
                className={`text-center text-[12.5px] font-medium ${
                  dispatchFeedback.ok ? 'text-[var(--tone-success)]' : 'text-[var(--tone-danger)]'
                }`}
              >
                {dispatchFeedback.msg}
              </p>
            )}
          </div>
        </form>
      </section>

      {/* Fullscreen Share View for Projecting / Screen-sharing in Google Meet */}
      <AnimatePresence>
        {fullscreen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--tone-canvas)] p-6 text-center"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={iosSpringSheet}
              className="tone-paper w-full max-w-2xl p-8 sm:p-12"
            >
              <p className="text-[14px] font-medium text-[var(--tone-accent)]">
                {liveSession.title} · Live rotating attendance code
              </p>
              <p className="font-mono-code tabular-nums mt-6 text-[56px] font-semibold leading-none tracking-[0.22em] text-[var(--tone-accent)] sm:text-[84px]">
                {formattedCode}
              </p>
              <div className="mx-auto mt-8 h-3 max-w-md overflow-hidden rounded-full bg-[var(--tone-border)]">
                <div
                  className="h-full rounded-full bg-[var(--tone-accent)] transition-[width] duration-1000 ease-linear"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="tabular-nums mt-4 text-[18px] font-medium text-[var(--tone-ink)]">
                Round #{roundNumber} · Rotates in {countdown}s
              </p>
              <p className="mt-1 text-[13.5px] text-[var(--tone-ink-muted)]">
                {roundSubmissions} student{roundSubmissions === 1 ? '' : 's'} submitted this round ·
                Device-bound verification active
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--tone-border)] px-5 text-[14px] font-medium text-[var(--tone-ink)]"
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-[var(--tone-success)]" strokeWidth={2} />
                  ) : (
                    <Copy className="h-4 w-4" strokeWidth={1.7} />
                  )}
                  <span>{copied ? 'Copied' : 'Copy code'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-white"
                >
                  <Minimize2 className="h-4 w-4" strokeWidth={1.8} />
                  <span>Exit share view</span>
                </button>
              </div>
              {failedAttemptCount > 0 && (
                <p className="mt-6 inline-flex items-center gap-1.5 text-[12.5px] text-[var(--tone-warning)]">
                  <ShieldAlert className="h-3.5 w-3.5" strokeWidth={1.7} />
                  <span>
                    {failedAttemptCount} invalid, rate-limited, or wrong-device attempt
                    {failedAttemptCount === 1 ? '' : 's'} logged this session.
                  </span>
                </p>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
