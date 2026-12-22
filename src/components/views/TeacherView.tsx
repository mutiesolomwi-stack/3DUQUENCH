import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  PenLine,
  Play,
  Radio,
  Settings2,
  Square,
  X,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { StatusBadge } from '../StatusBadge';
import { deriveRotatingCode, formatEAT, getRotationRound } from '../../lib/verification';
import { iosSpringSheet, playSoftChime } from '../../lib/motion';
import type { AttendanceRecord, AttendanceStatus } from '../../types/eduquench';

export const TeacherView: React.FC = () => {
  const {
    state,
    session,
    toggleSessionWindow,
    dispatchRandomChallenge,
    overrideAttendance,
    resolveReview,
    updateClassRules,
    approveRefundStage,
  } = useEduquench();

  const isAssistant = session?.activeRole === 'assistant';
  const liveSession = state.sessions.find((s) => s.id === 'ses-live-1') ?? state.sessions[0];
  const activeClass = state.classes.find((c) => c.id === liveSession.classId) ?? state.classes[0];
  const liveAttendance = state.attendance.filter((r) => r.sessionId === liveSession.id);
  const pendingReviews = state.reviews.filter((r) => r.status === 'pending');
  const pendingRefunds = state.payments.filter((p) => p.status === 'refund_requested');

  const [rotatingCode, setRotatingCode] = useState('000000');
  const [countdown, setCountdown] = useState(30);
  const [progressPct, setProgressPct] = useState(100);

  const [checkPrompt, setCheckPrompt] = useState(
    'Quick check: Tap Confirm if you can see the worked example on screen.'
  );
  const [checkType, setCheckType] = useState<'tap' | 'question' | 'optional_selfie'>('tap');
  const [dispatchedNotice, setDispatchedNotice] = useState('');

  const [overrideTarget, setOverrideTarget] = useState<AttendanceRecord | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<AttendanceStatus>('excused');
  const [overrideReason, setOverrideReason] = useState('');

  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    let active = true;
    const tick = async () => {
      const { round, secondsRemaining, progressPct: pct } = getRotationRound();
      const derived = await deriveRotatingCode(liveSession.sessionSecret, round);
      if (active) {
        setRotatingCode(derived);
        setCountdown(secondsRemaining);
        setProgressPct(pct);
      }
    };
    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [liveSession.sessionSecret]);

  const verifiedCount = liveAttendance.filter((r) =>
    ['verified_present', 'excused', 'overridden'].includes(r.status)
  ).length;

  const handleDispatch = () => {
    if (!checkPrompt.trim()) return;
    dispatchRandomChallenge(liveSession.id, checkPrompt.trim(), checkType);
    playSoftChime(true);
    setDispatchedNotice('Random check sent to connected students.');
    window.setTimeout(() => setDispatchedNotice(''), 3500);
  };

  const handleOverrideSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget || !overrideReason.trim()) return;
    overrideAttendance(overrideTarget.id, overrideStatus, overrideReason);
    setOverrideTarget(null);
    setOverrideReason('');
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            {isAssistant ? 'Teaching assistant view' : 'Teacher dashboard'} · {activeClass.title}
          </p>
          <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
            Live monitor &amp; review queue
          </h1>
        </div>

        {!isAssistant && (
          <button
            type="button"
            onClick={() => setShowRules((prev) => !prev)}
            className="inline-flex h-10 items-center gap-2 self-start rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-4 text-[13px] font-medium text-[var(--tone-ink)] sm:self-auto"
          >
            <Settings2 className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
            <span>Class rules</span>
          </button>
        )}
      </div>

      {/* Live Attendance Window & Rotating Code */}
      <section className="grid gap-5 lg:grid-cols-12">
        <div className="tone-paper p-6 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                {liveSession.windowOpen ? 'Attendance window open' : 'Attendance window closed'}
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
              className={`inline-flex h-11 items-center gap-2 rounded-full px-5 text-[13.5px] font-medium transition-transform active:scale-[0.98] ${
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

          <div className="mt-6 rounded-2xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[12.5px] font-medium text-[var(--tone-ink-subtle)]">
                  Share this code in Google Meet
                </p>
                <p className="font-mono-code tabular-nums mt-1 text-[38px] font-semibold leading-none tracking-[0.2em] text-[var(--tone-accent)] sm:text-[44px]">
                  {liveSession.windowOpen
                    ? `${rotatingCode.slice(0, 3)} ${rotatingCode.slice(3)}`
                    : '— — —'}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[12px] text-[var(--tone-ink-subtle)]">Rotates in</p>
                <p className="tabular-nums text-[22px] font-semibold text-[var(--tone-ink)]">
                  {countdown}s
                </p>
              </div>
            </div>
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[var(--tone-border)]/70">
              <div
                className="h-full rounded-full bg-[var(--tone-accent)] transition-[width] duration-1000 ease-linear"
                style={{ width: liveSession.windowOpen ? `${progressPct}%` : '0%' }}
              />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-[var(--tone-paper-muted)]/60 p-3">
              <p className="tabular-nums text-[20px] font-semibold text-[var(--tone-ink)]">
                {liveAttendance.length}
              </p>
              <p className="text-[12px] text-[var(--tone-ink-subtle)]">Roster</p>
            </div>
            <div className="rounded-xl bg-[var(--tone-paper-muted)]/60 p-3">
              <p className="tabular-nums text-[20px] font-semibold text-[var(--tone-success)]">
                {verifiedCount}
              </p>
              <p className="text-[12px] text-[var(--tone-ink-subtle)]">Verified</p>
            </div>
            <div className="rounded-xl bg-[var(--tone-paper-muted)]/60 p-3">
              <p className="tabular-nums text-[20px] font-semibold text-[var(--tone-accent)]">
                {pendingReviews.length}
              </p>
              <p className="text-[12px] text-[var(--tone-ink-subtle)]">To review</p>
            </div>
          </div>
        </div>

        {/* Dispatch Random Pop-up Check */}
        <div className="tone-paper flex flex-col justify-between p-6 lg:col-span-5">
          <div>
            <h3 className="flex items-center gap-2 text-[17px] font-semibold text-[var(--tone-ink)]">
              <Radio className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
              <span>Send random pop-up check</span>
            </h3>
            <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
              Students see this immediately as an in-app prompt. Missed checks retry once on
              reconnect.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                  ['tap', 'One-tap confirm'],
                  ['question', 'Short question'],
                  ['optional_selfie', 'Optional selfie'],
                ] as const
              ).map(([t, label]) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCheckType(t)}
                  className={`rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                    checkType === t
                      ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                      : 'border border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <textarea
              rows={3}
              value={checkPrompt}
              onChange={(e) => setCheckPrompt(e.target.value)}
              className="mt-3 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-3 text-base text-[var(--tone-ink)] focus:border-[var(--tone-accent)] sm:text-[13.5px]"
            />
          </div>

          <div className="mt-4 space-y-2">
            <button
              type="button"
              onClick={handleDispatch}
              className="h-11 w-full rounded-full bg-[var(--tone-accent)] text-[14px] font-medium text-white transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
            >
              Dispatch check to class
            </button>
            {dispatchedNotice && (
              <p className="text-center text-[12.5px] font-medium text-[var(--tone-success)]">
                {dispatchedNotice}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Expandable Class Rules Editor */}
      <AnimatePresence initial={false}>
        {showRules && !isAssistant && (
          <motion.section
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="tone-paper p-6">
              <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
                Attendance rules · {activeClass.title}
              </h3>
              <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
                Changes apply to future sessions only so past records remain reproducible.
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-4">
                <label className="text-[13px]">
                  <span className="text-[var(--tone-ink-muted)]">Min time present (%)</span>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={activeClass.rules.minPresencePct}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, { minPresencePct: Number(e.target.value) })
                    }
                    className="tabular-nums mt-1 h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3"
                  />
                </label>
                <label className="text-[13px]">
                  <span className="text-[var(--tone-ink-muted)]">Late after (min)</span>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={activeClass.rules.lateThresholdMinutes}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, {
                        lateThresholdMinutes: Number(e.target.value),
                      })
                    }
                    className="tabular-nums mt-1 h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3"
                  />
                </label>
                <label className="text-[13px]">
                  <span className="text-[var(--tone-ink-muted)]">Early exit before end (min)</span>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={activeClass.rules.earlyDepartureMinutes}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, {
                        earlyDepartureMinutes: Number(e.target.value),
                      })
                    }
                    className="tabular-nums mt-1 h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3"
                  />
                </label>
                <label className="text-[13px]">
                  <span className="text-[var(--tone-ink-muted)]">Disconnect grace (min)</span>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={activeClass.rules.disconnectGraceMinutes}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, {
                        disconnectGraceMinutes: Number(e.target.value),
                      })
                    }
                    className="tabular-nums mt-1 h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3"
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap gap-6 text-[13px] text-[var(--tone-ink-muted)]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={activeClass.rules.optionalSelfieCheck}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, { optionalSelfieCheck: e.target.checked })
                    }
                    className="h-4 w-4 accent-[var(--tone-accent)]"
                  />
                  <span>Enable optional selfie check</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={activeClass.rules.recordingCountsAsAttendance}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, {
                        recordingCountsAsAttendance: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[var(--tone-accent)]"
                  />
                  <span>Recorded lessons count toward attendance</span>
                </label>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Live Roster Table */}
      <section className="tone-paper overflow-hidden">
        <div className="border-b border-[var(--tone-border)] px-5 py-4 sm:px-6">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            Live session evidence
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-[13.5px]">
            <thead className="border-b border-[var(--tone-border)] text-[12px] font-medium text-[var(--tone-ink-subtle)]">
              <tr>
                <th className="px-5 py-3 sm:px-6">Learner</th>
                <th className="px-4 py-3">Device / Code</th>
                <th className="px-4 py-3">Present</th>
                <th className="px-4 py-3">Checks</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right sm:px-6">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--tone-border)]">
              {liveAttendance.map((rec) => (
                <tr key={rec.id} className="hover:bg-[var(--tone-paper-muted)]/40">
                  <td className="px-5 py-3.5 sm:px-6">
                    <p className="font-medium text-[var(--tone-ink)]">{rec.studentName}</p>
                    <p className="font-mono-code text-[11.5px] text-[var(--tone-ink-subtle)]">
                      {rec.admissionNo}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-[12.5px] text-[var(--tone-ink-muted)]">
                    {rec.deviceMatched ? 'Bound' : 'Unseen'} ·{' '}
                    {rec.codeVerified ? 'Code ok' : 'No code'}
                  </td>
                  <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink-muted)]">
                    {rec.minutesPresent} min
                  </td>
                  <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink-muted)]">
                    {rec.checksPassed} / {rec.checksSent}
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={rec.status} compact />
                  </td>
                  <td className="px-5 py-3.5 text-right sm:px-6">
                    {!isAssistant ? (
                      <button
                        type="button"
                        onClick={() => {
                          setOverrideTarget(rec);
                          setOverrideStatus('excused');
                          setOverrideReason('');
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3 text-[12px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                      >
                        <PenLine className="h-3 w-3" strokeWidth={1.7} />
                        <span>Override</span>
                      </button>
                    ) : (
                      <span className="text-[12px] text-[var(--tone-ink-subtle)]">Read-only</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Review Queue + First-Stage Refund Approvals */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="tone-paper overflow-hidden">
          <div className="border-b border-[var(--tone-border)] px-5 py-4">
            <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              Review queue ({pendingReviews.length})
            </h3>
          </div>
          <div className="divide-y divide-[var(--tone-border)]">
            {pendingReviews.length === 0 ? (
              <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                All connection claims, device requests, and join approvals are clear.
              </p>
            ) : (
              pendingReviews.map((rev) => (
                <div key={rev.id} className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[12px] font-medium capitalize text-[var(--tone-accent)]">
                        {rev.type.replace('_', ' ')} · {rev.classTitle}
                      </p>
                      <p className="mt-0.5 text-[14.5px] font-semibold text-[var(--tone-ink)]">
                        {rev.studentName}
                      </p>
                      <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">{rev.detail}</p>
                      {rev.metaValue && (
                        <p className="font-mono-code mt-1 text-[12px] text-[var(--tone-ink-subtle)]">
                          {rev.metaValue}
                        </p>
                      )}
                    </div>
                  </div>
                  {!isAssistant && (
                    <div className="mt-3.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => resolveReview(rev.id, 'approved', 'Verified by teacher')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => resolveReview(rev.id, 'rejected', 'Needs follow-up')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-muted)]"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Decline</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="tone-paper overflow-hidden">
          <div className="border-b border-[var(--tone-border)] px-5 py-4">
            <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              Refund first-stage approvals ({pendingRefunds.length})
            </h3>
          </div>
          <div className="divide-y divide-[var(--tone-border)]">
            {pendingRefunds.length === 0 ? (
              <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                No refund requests awaiting teacher review.
              </p>
            ) : (
              pendingRefunds.map((pay) => (
                <div key={pay.id} className="p-5">
                  <p className="text-[14.5px] font-semibold text-[var(--tone-ink)]">
                    {pay.studentName} · <span className="tabular-nums">KES {pay.amountKES.toLocaleString('en-KE')}</span>
                  </p>
                  <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
                    {pay.refundReason || 'Refund requested'} ·{' '}
                    <span className="font-mono-code">{pay.mpesaReceipt}</span>
                  </p>
                  {!isAssistant && (
                    <button
                      type="button"
                      onClick={() => approveRefundStage(pay.id, 'teacher')}
                      className="mt-3 h-9 rounded-full bg-[var(--tone-pill-bg)] px-4 text-[12.5px] font-medium text-[var(--tone-pill-ink)]"
                    >
                      Approve stage 1 (send to system admin)
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Override Reason Modal */}
      <AnimatePresence>
        {overrideTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setOverrideTarget(null)}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleOverrideSave}
              className="tone-paper w-full max-w-md space-y-4 p-6"
            >
              <div>
                <h3 className="text-[18px] font-semibold text-[var(--tone-ink)]">
                  Override attendance
                </h3>
                <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
                  {overrideTarget.studentName}. The original computed value stays recorded in the
                  immutable audit log.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                  New status
                </label>
                <select
                  value={overrideStatus}
                  onChange={(e) => setOverrideStatus(e.target.value as AttendanceStatus)}
                  className="h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[14px] text-[var(--tone-ink)]"
                >
                  <option value="verified_present">Verified present</option>
                  <option value="excused">Excused</option>
                  <option value="late">Late</option>
                  <option value="absent">Absent</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                  Required reason (logged publicly to school admin)
                </label>
                <textarea
                  required
                  rows={3}
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Enter clear factual reason for this change..."
                  className="w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-3 text-base text-[var(--tone-ink)] sm:text-[13.5px]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  className="h-10 rounded-full border border-[var(--tone-border)] px-4 text-[13px] font-medium text-[var(--tone-ink)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-10 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white"
                >
                  Save override
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
