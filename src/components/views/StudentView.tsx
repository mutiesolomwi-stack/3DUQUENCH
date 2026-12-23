import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  QrCode,
  Receipt,
  ShieldCheck,
  Smartphone,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEduquench } from '../../store/useEduquenchStore';
import { StatusBadge } from '../StatusBadge';
import { formatDateShort, formatEAT, formatKES } from '../../lib/verification';
import { iosSpringSheet, playSoftChime } from '../../lib/motion';
import type { ClassCourse, FeePlanType } from '../../types/eduquench';

export const StudentView: React.FC = () => {
  const {
    state,
    currentUser,
    submitRotatingCode,
    answerChallenge,
    recordStudentJoin,
    submitConnectionClaim,
    requestDeviceChange,
    initiateDarajaPayment,
    lookupPastedSms,
    toggleNotificationPref,
  } = useEduquench();

  const studentId = currentUser?.id || 'usr-student-1';
  const myEnrollments = state.enrollments.filter((e) => e.studentId === studentId);
  const myAttendance = state.attendance.filter((r) => r.studentId === studentId);
  const myPayments = state.payments.filter((p) => p.studentId === studentId);
  const liveSession = state.sessions.find((s) => s.windowOpen) ?? state.sessions[0];
  const liveClass = state.classes.find((c) => c.id === liveSession?.classId);

  const pendingChallenges = state.challenges.filter(
    (c) =>
      c.sessionId === liveSession?.id && !c.answeredByStudentIds.includes(studentId)
  );

  // Form states
  const [codeInput, setCodeInput] = useState('');
  const [codeFeedback, setCodeFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [selfieConsent, setSelfieConsent] = useState(false);

  // Modals
  const [joinTokenInfo, setJoinTokenInfo] = useState<{ token: string; url: string; title: string } | null>(null);
  const [payClass, setPayClass] = useState<ClassCourse | null>(null);
  const [payPlan, setPayPlan] = useState<FeePlanType>('full_course');
  const [payPhone, setPayPhone] = useState(currentUser?.phone || '+254712345678');
  const [payAmount, setPayAmount] = useState<number>(2400);
  const [payForOther, setPayForOther] = useState(false);
  const [beneficiary, setBeneficiary] = useState('');
  const [paying, setPaying] = useState(false);
  const [payStatus, setPayStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  const [smsText, setSmsText] = useState('');
  const [smsResult, setSmsResult] = useState<{ ok: boolean; msg: string } | null>(null);

  const [qrModal, setQrModal] = useState<{ code: string; link: string; classTitle: string } | null>(null);
  const [claimNote, setClaimNote] = useState('');
  const [claimSent, setClaimSent] = useState(false);

  const [showDeviceModal, setShowDeviceModal] = useState(false);
  const [newDevice, setNewDevice] = useState('');
  const [deviceReason, setDeviceReason] = useState('');
  const [deviceSent, setDeviceSent] = useState(false);

  const verifiedCount = myAttendance.filter((r) =>
    ['verified_present', 'excused', 'overridden'].includes(r.status)
  ).length;
  const attendancePct = myAttendance.length
    ? Math.round((verifiedCount / myAttendance.length) * 100)
    : 0;

  const handleJoin = (sessionId: string, meetingUrl: string, title: string) => {
    const res = recordStudentJoin(sessionId);
    if (!res.ok) {
      setCodeFeedback({ ok: false, msg: res.message });
      return;
    }
    playSoftChime(true);
    setJoinTokenInfo({ token: res.code || 'TOKEN', url: meetingUrl, title });
  };

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveSession) return;
    const res = await submitRotatingCode(liveSession.id, codeInput);
    setCodeFeedback({ ok: res.ok, msg: res.message });
    if (res.ok) {
      playSoftChime(true);
      setCodeInput('');
    } else {
      playSoftChime(false);
    }
  };

  const openPayment = (cls: ClassCourse) => {
    setPayClass(cls);
    setPayPlan('full_course');
    setPayAmount(cls.feeFullKES);
    setPayStatus(null);
    setPayForOther(false);
    setBeneficiary('');
  };

  const handlePlanChange = (plan: FeePlanType) => {
    setPayPlan(plan);
    if (!payClass) return;
    if (plan === 'full_course') setPayAmount(payClass.feeFullKES);
    if (plan === 'per_session') setPayAmount(payClass.feePerSessionKES);
    if (plan === 'monthly') setPayAmount(payClass.feeMonthlyKES);
    if (plan === 'installment') setPayAmount(payClass.feeInstallmentKES);
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payClass) return;
    setPaying(true);
    setPayStatus(null);
    const res = await initiateDarajaPayment({
      classId: payClass.id,
      planType: payPlan,
      phone: payPhone,
      amountKES: payAmount,
      beneficiaryName: payForOther ? beneficiary : undefined,
    });
    setPaying(false);
    setPayStatus({ ok: res.ok, msg: res.message });
    if (res.ok) playSoftChime(true);
  };

  const handleSmsLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const res = lookupPastedSms(smsText);
    setSmsResult({ ok: res.ok, msg: res.message });
  };

  return (
    <div className="space-y-8">
      {/* Page Greeting & Calm KPIs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            Starehe Horizon Academy · Term 1, 2027 · {currentUser?.admissionNo || 'ADM-1042'}
          </p>
          <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
            Good afternoon, {currentUser?.fullName.split(' ')[0] || 'Wanjiku'}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowDeviceModal(true);
            setDeviceSent(false);
          }}
          className="inline-flex h-10 items-center gap-2 self-start rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-4 text-[13px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent-border)] sm:self-auto"
        >
          <Smartphone className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
          <span>Request device change</span>
        </button>
      </div>

      {/* Summary Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="tone-paper p-5">
          <p className="text-[13px] text-[var(--tone-ink-subtle)]">Overall attendance</p>
          <p className="mt-1 tabular-nums text-[32px] font-semibold tracking-[-0.02em] text-[var(--tone-ink)]">
            {attendancePct}%
          </p>
          <p className="mt-1 tabular-nums text-[12.5px] text-[var(--tone-ink-muted)]">
            {verifiedCount} of {myAttendance.length} recorded sessions verified
          </p>
        </div>

        <div className="tone-paper p-5">
          <p className="text-[13px] text-[var(--tone-ink-subtle)]">Registered device</p>
          <p className="mt-1.5 text-[15px] font-semibold text-[var(--tone-ink)]">
            {currentUser?.registeredDevice || 'Samsung Galaxy A14 · Chrome'}
          </p>
          <p className="mt-1 text-[12.5px] text-[var(--tone-ink-muted)]">
            One active device allowed at a time
          </p>
        </div>

        <div className="tone-paper p-5">
          <p className="text-[13px] text-[var(--tone-ink-subtle)]">Payments &amp; access</p>
          <p className="mt-1 tabular-nums text-[32px] font-semibold tracking-[-0.02em] text-[var(--tone-ink)]">
            {myEnrollments.filter((e) => e.entitlementStatus !== 'unpaid').length} / {myEnrollments.length}
          </p>
          <p className="mt-1 text-[12.5px] text-[var(--tone-ink-muted)]">
            Classes unlocked by M-Pesa or scholarship
          </p>
        </div>
      </div>

      {/* Incoming Random Pop-Up Check Banner */}
      <AnimatePresence>
        {pendingChallenges.map((chl) => (
          <motion.section
            key={chl.id}
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={iosSpringSheet}
            aria-label="Live attendance check"
            className="rounded-[20px] border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-5 sm:p-6"
          >
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-[12.5px] font-semibold text-[var(--tone-accent)]">
                  Pop-up attendance check · Active now
                </p>
                <p className="text-[16px] font-medium text-[var(--tone-ink)]">{chl.prompt}</p>
                {chl.type === 'optional_selfie' && (
                  <label className="mt-2 inline-flex items-center gap-2 text-[13px] text-[var(--tone-ink-muted)]">
                    <input
                      type="checkbox"
                      checked={selfieConsent}
                      onChange={(e) => setSelfieConsent(e.target.checked)}
                      className="h-4 w-4 accent-[var(--tone-accent)]"
                    />
                    <Camera className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
                    <span>Optional: attach short-lived selfie check (deleted after verification)</span>
                  </label>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  const res = answerChallenge(chl.id, selfieConsent);
                  setCodeFeedback({ ok: res.ok, msg: res.message });
                  playSoftChime(true);
                }}
                className="inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[14.5px] font-medium text-[var(--tone-ink-on-accent)] shadow-[0_6px_18px_rgba(11,61,145,0.22)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
              >
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.9} />
                <span>I am here</span>
              </button>
            </div>
          </motion.section>
        ))}
      </AnimatePresence>

      {/* Live Lesson Join & Rotating Code Verification */}
      {liveSession && liveClass && (
        <section className="tone-paper p-5 sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-xl">
              <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                {liveSession.windowOpen ? 'Live session · Attendance window open' : 'Next session'} ·{' '}
                {liveClass.title}
              </p>
              <h2 className="mt-1 text-[22px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                {liveSession.title}
              </h2>
              <p className="mt-1 text-[14.5px] text-[var(--tone-ink-muted)]">{liveSession.topic}</p>
              <p className="tabular-nums mt-2 text-[13px] text-[var(--tone-ink-subtle)]">
                {formatEAT(liveSession.startsAt)} – {formatEAT(liveSession.endsAt)} · Google Meet
              </p>

              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() =>
                    handleJoin(liveSession.id, liveSession.meetingUrl, liveSession.title)
                  }
                  className="inline-flex h-12 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[14.5px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
                >
                  <ExternalLink className="h-4 w-4" strokeWidth={1.8} />
                  <span>Join class via Eduquench</span>
                </button>
              </div>
            </div>

            <form
              onSubmit={handleSubmitCode}
              className="w-full max-w-sm rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 p-4 sm:p-5"
            >
              <label className="flex items-center gap-2 text-[13px] font-semibold text-[var(--tone-ink)]">
                <KeyRound className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
                <span>Enter 6-digit rotating code</span>
              </label>
              <p className="mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
                Read out or displayed by your teacher. Changes every 30 seconds.
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ''))}
                  placeholder="000000"
                  className="font-mono-code tabular-nums h-11 flex-1 rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-center text-base tracking-[0.25em] text-[var(--tone-ink)] focus:border-[var(--tone-accent)] sm:text-[15px]"
                />
                <button
                  type="submit"
                  className="h-11 shrink-0 rounded-full bg-[var(--tone-pill-bg)] px-5 text-[13.5px] font-medium text-[var(--tone-pill-ink)] transition-transform active:scale-[0.97]"
                >
                  Verify
                </button>
              </div>
              {codeFeedback && (
                <p
                  className={`mt-2.5 text-[12.5px] font-medium ${
                    codeFeedback.ok ? 'text-[var(--tone-success)]' : 'text-[var(--tone-danger)]'
                  }`}
                >
                  {codeFeedback.msg}
                </p>
              )}
            </form>
          </div>
        </section>
      )}

      {/* Enrolled Classes & M-Pesa Payment Access */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            Enrolled classes &amp; access
          </h2>
          <span className="text-[12.5px] text-[var(--tone-ink-subtle)]">
            Amounts in KES · Daraja verified
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {state.classes.map((cls) => {
            const enrollment = myEnrollments.find((e) => e.classId === cls.id);
            const isApproved = enrollment?.status === 'approved';
            const isPending = enrollment?.status === 'pending';
            const isRejected = enrollment?.status === 'rejected';
            const paid =
              isApproved &&
              enrollment &&
              ['paid', 'partial', 'exempt'].includes(enrollment.entitlementStatus);
            return (
              <div key={cls.id} className="tone-paper flex flex-col justify-between p-5 sm:p-6">
                <div>
                  <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                    {cls.programName} · {cls.periodName}
                  </p>
                  <h3 className="mt-1 text-[18px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                    {cls.title}
                  </h3>
                  <p className="mt-1 text-[13.5px] text-[var(--tone-ink-muted)]">
                    {cls.scheduleSummary}
                  </p>
                  <p className="mt-2 tabular-nums text-[13px] text-[var(--tone-ink-subtle)]">
                    Full term {formatKES(cls.feeFullKES)} · Per session{' '}
                    {formatKES(cls.feePerSessionKES)} · Monthly {formatKES(cls.feeMonthlyKES)}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--tone-border)] pt-4">
                  <span
                    className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${
                      paid
                        ? 'text-[var(--tone-success)]'
                        : isRejected
                          ? 'text-[var(--tone-danger)]'
                          : 'text-[var(--tone-warning)]'
                    }`}
                  >
                    <ShieldCheck className="h-4 w-4" strokeWidth={1.7} />
                    <span>
                      {isPending
                        ? 'Pending approval'
                        : isRejected
                          ? 'Request rejected'
                          : !isApproved
                            ? 'Approval required'
                            : enrollment?.entitlementStatus === 'exempt'
                              ? 'Scholarship exempt'
                              : enrollment?.entitlementStatus === 'partial'
                                ? 'Partial access'
                                : enrollment?.entitlementStatus === 'paid'
                                  ? 'Paid & unlocked'
                                  : 'Payment required'}
                    </span>
                  </span>

                  <div className="flex items-center gap-2">
                    {paid && enrollment?.accessCode && (
                      <button
                        type="button"
                        onClick={() =>
                          setQrModal({
                            code: enrollment.accessCode!,
                            link: `https://eduquench.app/join/${enrollment.joinTokenHash || enrollment.accessCode}`,
                            classTitle: cls.title,
                          })
                        }
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent-border)]"
                      >
                        <QrCode className="h-3.5 w-3.5" strokeWidth={1.7} />
                        <span>QR pass</span>
                      </button>
                    )}
                    {isApproved ? (
                      <button
                        type="button"
                        onClick={() => openPayment(cls)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-on-accent)] hover:bg-[var(--tone-accent-hover)]"
                      >
                        <Wallet className="h-3.5 w-3.5" strokeWidth={1.7} />
                        <span>{paid ? 'Pay balance' : 'Pay with M-Pesa'}</span>
                      </button>
                    ) : (
                      <span className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                        {isPending
                          ? 'Payment unlocks after approval'
                          : isRejected
                            ? 'Contact your teacher'
                            : 'Join via class invite link'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pasted SMS Receipt Lookup & Connection-Issue Claim */}
      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={handleSmsLookup} className="tone-paper p-5 sm:p-6">
          <h3 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--tone-ink)]">
            <Receipt className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
            <span>Check M-Pesa SMS receipt</span>
          </h3>
          <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
            We read only the receipt code and check it against Safaricom Daraja confirmations.
            Try sample code <span className="font-mono-code font-medium text-[var(--tone-accent)]">UBC4X8N2KP</span>.
          </p>
          <textarea
            rows={2}
            value={smsText}
            onChange={(e) => setSmsText(e.target.value)}
            placeholder="Paste SMS confirmation message or 10-character receipt code..."
            className="mt-3 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-3 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[13.5px]"
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <button
              type="submit"
              className="h-10 rounded-full bg-[var(--tone-pill-bg)] px-5 text-[13px] font-medium text-[var(--tone-pill-ink)]"
            >
              Verify receipt
            </button>
            {smsResult && (
              <p
                className={`text-[12.5px] font-medium ${
                  smsResult.ok ? 'text-[var(--tone-success)]' : 'text-[var(--tone-danger)]'
                }`}
              >
                {smsResult.msg}
              </p>
            )}
          </div>
        </form>

        <div className="tone-paper p-5 sm:p-6">
          <h3 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--tone-ink)]">
            <WifiOff className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
            <span>Had connection problems?</span>
          </h3>
          <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
            Drops under 10 minutes are automatically forgiven. For longer outages, send a short
            note for teacher review.
          </p>
          <textarea
            rows={2}
            value={claimNote}
            onChange={(e) => setClaimNote(e.target.value)}
            placeholder="Briefly describe what happened (e.g., power cut or weak bundle signal)..."
            className="mt-3 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-3 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[13.5px]"
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (!liveSession) return;
                submitConnectionClaim(liveSession.id, claimNote);
                setClaimNote('');
                setClaimSent(true);
              }}
              className="h-10 rounded-full border border-[var(--tone-border-strong)] px-5 text-[13px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
            >
              Submit for review
            </button>
            {claimSent && (
              <span className="text-[12.5px] font-medium text-[var(--tone-success)]">
                Sent to your teacher’s review queue.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Attendance History Table */}
      <section className="tone-paper overflow-hidden">
        <div className="border-b border-[var(--tone-border)] px-5 py-4 sm:px-6">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            Attendance history
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-[13.5px]">
            <thead className="border-b border-[var(--tone-border)] text-[12px] font-medium text-[var(--tone-ink-subtle)]">
              <tr>
                <th className="px-5 py-3 sm:px-6">Session</th>
                <th className="px-4 py-3">Time present</th>
                <th className="px-4 py-3">Checks</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right sm:px-6">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--tone-border)]">
              {myAttendance.map((rec) => {
                const ses = state.sessions.find((s) => s.id === rec.sessionId);
                return (
                  <tr key={rec.id} className="hover:bg-[var(--tone-paper-muted)]/40">
                    <td className="px-5 py-3.5 font-medium text-[var(--tone-ink)] sm:px-6">
                      {ses?.title || rec.sessionId}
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
                    <td className="tabular-nums px-5 py-3.5 text-right text-[var(--tone-ink-subtle)] sm:px-6">
                      {rec.joinedAt ? formatEAT(rec.joinedAt) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Receipts & Notification Preferences */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="tone-paper overflow-hidden lg:col-span-7">
          <div className="border-b border-[var(--tone-border)] px-5 py-4">
            <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">Payment receipts</h3>
          </div>
          <div className="divide-y divide-[var(--tone-border)]">
            {myPayments.length === 0 ? (
              <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                No confirmed M-Pesa receipts yet.
              </p>
            ) : (
              myPayments.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[13.5px]">
                  <div>
                    <p className="font-medium text-[var(--tone-ink)]">{p.classTitle}</p>
                    <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                      <span className="font-mono-code">{p.mpesaReceipt}</span> ·{' '}
                      {formatDateShort(p.createdAt)} · Code{' '}
                      <span className="font-mono-code text-[var(--tone-accent)]">{p.accessCode}</span>
                    </p>
                  </div>
                  <span className="tabular-nums font-semibold text-[var(--tone-ink)]">
                    {formatKES(p.amountKES)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="tone-paper p-5 lg:col-span-5">
          <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
            Reminder channels
          </h3>
          <p className="mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
            Payment, security, and attendance changes always send.
          </p>
          <div className="mt-4 space-y-2.5">
            {(['push', 'email', 'sms', 'whatsapp'] as const).map((ch) => {
              const enabled = currentUser?.notificationsEnabled[ch] ?? false;
              return (
                <label
                  key={ch}
                  className="flex items-center justify-between rounded-xl border border-[var(--tone-border)] px-3.5 py-2.5 text-[13.5px]"
                >
                  <span className="capitalize text-[var(--tone-ink)]">{ch}</span>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={() => toggleNotificationPref(ch)}
                    className="h-4 w-4 accent-[var(--tone-accent)]"
                  />
                </label>
              );
            })}
          </div>
        </section>
      </div>

      {/* Join Gateway Modal */}
      <AnimatePresence>
        {joinTokenInfo && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setJoinTokenInfo(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper w-full max-w-md p-6"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[12.5px] font-semibold text-[var(--tone-success)]">
                    Join event logged
                  </p>
                  <h3 className="mt-0.5 text-[19px] font-semibold text-[var(--tone-ink)]">
                    {joinTokenInfo.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setJoinTokenInfo(null)}
                  className="rounded-full p-1 text-[var(--tone-ink-subtle)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="mt-3 text-[13.5px] text-[var(--tone-ink-muted)]">
                Eduquench verified your payment entitlement and registered device, then issued a
                single-use join token:
              </p>
              <div className="mt-3 rounded-xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-3 text-center">
                <span className="font-mono-code text-[18px] font-semibold tracking-[0.16em] text-[var(--tone-accent)]">
                  {joinTokenInfo.token}
                </span>
              </div>
              <p className="mt-3 break-all text-[12.5px] text-[var(--tone-ink-subtle)]">
                Destination: {joinTokenInfo.url}
              </p>
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setJoinTokenInfo(null)}
                  className="h-11 flex-1 rounded-full bg-[var(--tone-accent)] text-[14px] font-medium text-white"
                >
                  Return to live check panel
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* M-Pesa Daraja Payment Modal */}
      <AnimatePresence>
        {payClass && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setPayClass(null)}
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              onSubmit={handlePaySubmit}
              className="tone-paper w-full max-w-md space-y-4 p-6"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                    Safaricom Daraja STK Push · Paybill 522533
                  </p>
                  <h3 className="mt-0.5 text-[18px] font-semibold text-[var(--tone-ink)]">
                    {payClass.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPayClass(null)}
                  className="rounded-full p-1 text-[var(--tone-ink-subtle)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['full_course', 'Full course', payClass.feeFullKES],
                    ['per_session', 'Per session', payClass.feePerSessionKES],
                    ['monthly', 'Monthly', payClass.feeMonthlyKES],
                    ['installment', 'Instalment', payClass.feeInstallmentKES],
                  ] as [FeePlanType, string, number][]
                ).map(([plan, label, amt]) => (
                  <button
                    key={plan}
                    type="button"
                    onClick={() => handlePlanChange(plan)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                      payPlan === plan
                        ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)]'
                        : 'border-[var(--tone-border)]'
                    }`}
                  >
                    <span className="block text-[12.5px] font-medium text-[var(--tone-ink)]">
                      {label}
                    </span>
                    <span className="tabular-nums text-[12.5px] text-[var(--tone-ink-muted)]">
                      {formatKES(amt)}
                    </span>
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                  M-Pesa phone number
                </label>
                <input
                  type="tel"
                  value={payPhone}
                  onChange={(e) => setPayPhone(e.target.value)}
                  className="tabular-nums h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base text-[var(--tone-ink)] sm:text-[14px]"
                />
              </div>

              <label className="flex items-center gap-2 text-[13px] text-[var(--tone-ink-muted)]">
                <input
                  type="checkbox"
                  checked={payForOther}
                  onChange={(e) => setPayForOther(e.target.checked)}
                  className="h-4 w-4 accent-[var(--tone-accent)]"
                />
                <span>Paying for another student (issues separate credential)</span>
              </label>

              {payForOther && (
                <input
                  type="text"
                  value={beneficiary}
                  onChange={(e) => setBeneficiary(e.target.value)}
                  placeholder="Beneficiary student full name"
                  className="h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base text-[var(--tone-ink)] sm:text-[14px]"
                />
              )}

              {payStatus && (
                <div
                  className={`rounded-xl border p-3 text-[13px] font-medium ${
                    payStatus.ok
                      ? 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                      : 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                  }`}
                >
                  {payStatus.msg}
                </div>
              )}

              <button
                type="submit"
                disabled={paying}
                className="h-12 w-full rounded-full bg-[var(--tone-accent)] text-[14.5px] font-medium text-white transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] disabled:opacity-60"
              >
                {paying
                  ? 'Waiting for Daraja callback...'
                  : `Send STK Push · ${formatKES(payAmount)}`}
              </button>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* QR Access Credential Modal */}
      <AnimatePresence>
        {qrModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setQrModal(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper w-full max-w-xs p-6 text-center"
            >
              <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                Personal access pass
              </p>
              <h3 className="mt-1 text-[16px] font-semibold text-[var(--tone-ink)]">
                {qrModal.classTitle}
              </h3>
              <div className="mx-auto mt-4 inline-flex rounded-2xl border border-[var(--tone-border)] bg-white p-4">
                <QRCodeSVG value={qrModal.link} size={156} fgColor="#0B3D91" bgColor="#FFFFFF" />
              </div>
              <p className="font-mono-code mt-3 text-[20px] font-semibold tracking-[0.16em] text-[var(--tone-ink)]">
                {qrModal.code}
              </p>
              <p className="mt-1 text-[12px] text-[var(--tone-ink-subtle)]">
                Randomly generated credential linked to your payment. Requires your own login and
                device.
              </p>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="mt-5 h-10 w-full rounded-full bg-[var(--tone-pill-bg)] text-[13.5px] font-medium text-[var(--tone-pill-ink)]"
              >
                Close
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Device Change Request Modal */}
      <AnimatePresence>
        {showDeviceModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setShowDeviceModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper w-full max-w-md space-y-3.5 p-6"
            >
              <h3 className="text-[18px] font-semibold text-[var(--tone-ink)]">
                Request device change
              </h3>
              <p className="text-[13px] text-[var(--tone-ink-muted)]">
                Students are limited to one active registered device. A teacher must approve your
                new device before joining.
              </p>
              <input
                type="text"
                value={newDevice}
                onChange={(e) => setNewDevice(e.target.value)}
                placeholder="New device (e.g., Samsung Tab A8 · Chrome)"
                className="h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base text-[var(--tone-ink)] sm:text-[14px]"
              />
              <textarea
                rows={2}
                value={deviceReason}
                onChange={(e) => setDeviceReason(e.target.value)}
                placeholder="Reason for changing device..."
                className="w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-3 text-base text-[var(--tone-ink)] sm:text-[14px]"
              />
              {deviceSent && (
                <p className="text-[13px] font-medium text-[var(--tone-success)]">
                  Request submitted for teacher approval.
                </p>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDeviceModal(false)}
                  className="h-10 rounded-full border border-[var(--tone-border)] px-4 text-[13px] font-medium text-[var(--tone-ink)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    requestDeviceChange('cls-math-9e', newDevice, deviceReason);
                    setDeviceSent(true);
                    setNewDevice('');
                    setDeviceReason('');
                  }}
                  className="h-10 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white"
                >
                  Send request
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
