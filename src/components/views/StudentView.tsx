import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  Lock,
  QrCode,
  Radio,
  Receipt,
  RefreshCw,
  Smartphone,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEduquench } from '../../store/useEduquenchStore';
import { EffectiveStatusBadge } from '../StatusBadge';
import { SummaryStatCard } from '../dashboard/SummaryStatCard';
import { PaymentStatusBadge } from '../dashboard/PaymentStatusBadge';
import { StudentChallengeModal } from '../attendance/StudentChallengeModal';
import { JoinSuccessModal } from '../attendance/JoinSuccessModal';
import { StudentDeviceStatusCard } from '../device/StudentDeviceStatusCard';
import { RequestDeviceChangeModal } from '../device/RequestDeviceChangeModal';
import { NoUpcomingClassesEmpty } from '../ui/EmptyState';
import { StudentDashboardSkeleton } from '../ui/Skeleton';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { DrawerField, DrawerSection, RecordDrawer } from '../ui/RecordDrawer';
import { StatusText } from '../ui/StatusText';
import { ExportCsvButton } from '../reports/ExportCsvButton';
import {
  buildAttendanceCsvFilename,
  buildStudentAttendanceCsv,
  formatEatDateLabel,
} from '../../lib/reports/attendanceCsv';
import { isStrictDeviceBindingRole } from '../../lib/device/devicePolicy';
import {
  isSessionTodayEat,
  isUpcomingOrLiveSession,
  resolveStudentLessonAccess,
  subscribeToDashboardRealtime,
} from '../../lib/dashboard/dashboardService';
import {
  formatStatusLabel,
  getAttendanceStatusDetails,
  getEffectiveAttendanceStatus,
  isCountedAsPresent,
} from '../../lib/attendance/effectiveStatus';
import { formatDateShort, formatEAT, formatKES } from '../../lib/verification';
import { isStrictClassLevelMatch } from '../../lib/schemas/parentEnrollment';
import { useOnlineStatus } from '../../lib/pwa';
import { iosSpringSheet, playSoftChime } from '../../lib/motion';
import type {
  AttendanceRecord,
  ClassCourse,
  FeePlanType,
  PaymentRecord,
} from '../../types/eduquench';

interface StudentViewProps {
  isLoading?: boolean;
}

export const StudentView: React.FC<StudentViewProps> = ({ isLoading = false }) => {
  const {
    state,
    session,
    currentUser,
    deviceStatus,
    refreshWorkspaceData,
    submitRotatingCode,
    answerChallenge,
    markChallengeMissed,
    recordStudentJoin,
    submitConnectionClaim,
    ensureStudentDeviceRegistered,
    submitManualDeviceChangeRequest,
    initiateDarajaPayment,
    lookupPastedSms,
    toggleNotificationPref,
  } = useEduquench();

  const isOnline = useOnlineStatus();
  const isStrictStudentPolicy = isStrictDeviceBindingRole(session?.activeRole);
  const isDeviceBlocked =
    isStrictStudentPolicy &&
    (deviceStatus.status === 'pending_approval' || deviceStatus.status === 'rejected');

  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshWorkspaceData('*');
    } finally {
      setRefreshing(false);
    }
  };

  const studentId = currentUser?.id || '';
  const mySchoolId =
    session?.activeOrgId ||
    currentUser?.roles.find((r) => r.role === 'student')?.orgId ||
    state.organizations[0]?.id;
  const myEnrollments = state.enrollments.filter((e) => e.studentId === studentId);
  const myPayments = state.payments.filter((p) => p.studentId === studentId);
  const myConfirmedPaymentClassIds = new Set(
    myPayments.filter((p) => p.status === 'confirmed').map((p) => p.classId)
  );
  const myApprovedEnrolledClassIds = new Set(
    myEnrollments.filter((e) => e.status !== 'rejected').map((e) => e.classId)
  );
  const myClassLevel =
    currentUser?.classLevel?.trim() ||
    myEnrollments.find((e) => e.classLevel?.trim())?.classLevel?.trim() ||
    '';

  const getAccess = (classId: string) =>
    resolveStudentLessonAccess({
      studentId,
      classId,
      enrollments: state.enrollments,
      payments: state.payments,
    });

  // Strict class isolation: once registered in a given class/stream, a student sees ONLY lessons
  // for that exact class (never other classes or streams), plus any lesson with a confirmed payment
  // so paid access always unlocks. If no classLevel is assigned yet, fall back to approved enrollments.
  const myEnrolledClasses = state.classes.filter((c) => {
    if (c.archivedAt) return false;
    if (myConfirmedPaymentClassIds.has(c.id)) return true;
    if (mySchoolId && c.orgId !== mySchoolId) return false;
    if (myClassLevel) return isStrictClassLevelMatch(c, myClassLevel);
    return myApprovedEnrolledClassIds.has(c.id);
  });
  const myClassIds = new Set(myEnrolledClasses.map((c) => c.id));
  const myAttendance = state.attendance.filter(
    (r) => r.studentId === studentId && myClassIds.has(r.classId)
  );
  const myUnreadAlerts = state.notifications.filter((n) => n.userId === studentId && !n.read);
  const myClassMessages = state.messages.filter((m) => myClassIds.has(m.classId));
  const mySchool =
    state.organizations.find((o) => o.id === mySchoolId) ||
    state.organizations.find((o) =>
      currentUser?.roles.some((r) => r.orgId === o.id && r.role === 'student')
    );

  // Strict data isolation: students ONLY see live/upcoming sessions for their own grade/enrolled classes
  const upcomingSessions = state.sessions
    .filter((s) => myClassIds.has(s.classId) && isUpcomingOrLiveSession(s))
    .sort((a, b) => {
      if (a.windowOpen !== b.windowOpen) return a.windowOpen ? -1 : 1;
      const aPaid = getAccess(a.classId).isUnlocked;
      const bPaid = getAccess(b.classId).isUnlocked;
      if (aPaid !== bPaid) return aPaid ? -1 : 1;
      return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
    });
  const liveSession =
    upcomingSessions.find(
      (s) => s.windowOpen && getAccess(s.classId).isUnlocked
    ) ??
    upcomingSessions.find((s) => s.windowOpen) ??
    upcomingSessions.find((s) => getAccess(s.classId).isUnlocked) ??
    upcomingSessions[0] ??
    null;
  const liveClass = liveSession
    ? myEnrolledClasses.find((c) => c.id === liveSession.classId)
    : undefined;
  const liveAccess = liveClass ? getAccess(liveClass.id) : null;
  const primaryAccessClass =
    myEnrolledClasses.find((c) => {
      const acc = getAccess(c.id);
      return acc.isUnlocked && Boolean(acc.accessCode);
    }) ?? null;
  const primaryAccessInfo = primaryAccessClass ? getAccess(primaryAccessClass.id) : null;

  const [challengeTick, setChallengeTick] = useState(0);
  useEffect(() => {
    if (!liveSession) return;
    return subscribeToDashboardRealtime(liveSession.id, () => {
      setChallengeTick((t) => t + 1);
      // Always pull fresh server truth when session/attendance/check events arrive
      void refreshWorkspaceData('*');
    });
  }, [liveSession?.id, refreshWorkspaceData]);

  // Show the newest active challenge for this session not yet answered, missed, or expired
  const activeChallenge =
    (challengeTick >= 0 &&
      state.challenges.find(
        (c) =>
          c.sessionId === liveSession?.id &&
          !c.answeredByStudentIds.includes(studentId) &&
          !c.missedByStudentIds?.includes(studentId) &&
          new Date(c.expiresAt).getTime() > Date.now()
      )) ||
    null;

  // Form states
  const [codeInput, setCodeInput] = useState('');
  const [codeFeedback, setCodeFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [submittingCode, setSubmittingCode] = useState(false);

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
  const autoPromptedDeviceKeyRef = useRef<string | null>(null);
  const [selectedAttendanceId, setSelectedAttendanceId] = useState<string | null>(null);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);

  // Automatically open "Request device change" modal ONLY for students on a new/unregistered device
  useEffect(() => {
    if (!isStrictStudentPolicy) {
      setShowDeviceModal(false);
      autoPromptedDeviceKeyRef.current = null;
      return;
    }
    if (deviceStatus.status === 'pending_approval' || deviceStatus.status === 'rejected') {
      const key = `${deviceStatus.status}:${deviceStatus.requestId || deviceStatus.deviceName || 'new'}`;
      if (autoPromptedDeviceKeyRef.current !== key) {
        autoPromptedDeviceKeyRef.current = key;
        setShowDeviceModal(true);
      }
    } else if (deviceStatus.status === 'matched' || deviceStatus.status === 'registered') {
      autoPromptedDeviceKeyRef.current = null;
    }
  }, [isStrictStudentPolicy, deviceStatus.status, deviceStatus.requestId, deviceStatus.deviceName]);

  const verifiedCount = myAttendance.filter((r) =>
    isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))
  ).length;
  const attendancePct = myAttendance.length
    ? Math.round((verifiedCount / myAttendance.length) * 100)
    : 0;

  const handleJoin = async (sessionId: string, fallbackMeetingUrl: string, title: string) => {
    const response = await recordStudentJoin(sessionId);
    if (!response.ok) {
      setCodeFeedback({ ok: false, msg: response.message });
      playSoftChime(false);
      if (
        response.code === 'device_pending_approval' ||
        response.code === 'device_rejected' ||
        response.code === 'device_mismatch'
      ) {
        setShowDeviceModal(true);
      }
      return;
    }
    const { meetingUrl, joinToken } = response;
    playSoftChime(true);
    setJoinTokenInfo({
      token: joinToken || response.code || 'TOKEN',
      url: meetingUrl || fallbackMeetingUrl,
      title,
    });
  };

  const handleJoinLessonDirect = (
    cls: ClassCourse,
    isPaid: boolean,
    accessCode?: string,
    nextSession?: (typeof upcomingSessions)[number]
  ) => {
    if (!isPaid) {
      setCodeFeedback({
        ok: false,
        msg: 'This lesson is locked until your parent completes M-Pesa payment.',
      });
      playSoftChime(false);
      return;
    }
    if (isDeviceBlocked) {
      setShowDeviceModal(true);
      return;
    }
    if (nextSession) {
      void handleJoin(nextSession.id, nextSession.meetingUrl, nextSession.title);
      return;
    }
    if (cls.meetingUrl) {
      playSoftChime(true);
      setJoinTokenInfo({
        token: accessCode || cls.inviteCode || 'ACCESS',
        url: cls.meetingUrl,
        title: cls.title,
      });
    }
  };

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveSession) return;
    if (!liveSession || !getAccess(liveSession.classId).isUnlocked) {
      setCodeFeedback({
        ok: false,
        msg: 'This lesson is locked until payment is confirmed.',
      });
      playSoftChime(false);
      return;
    }
    setSubmittingCode(true);
    const res = await submitRotatingCode(liveSession.id, codeInput);
    setSubmittingCode(false);
    setCodeFeedback({ ok: res.ok, msg: res.message });
    if (res.ok) {
      playSoftChime(true);
      setCodeInput('');
    } else {
      playSoftChime(false);
      if (
        res.code === 'device_pending_approval' ||
        res.code === 'device_rejected' ||
        res.code === 'device_mismatch'
      ) {
        setShowDeviceModal(true);
      }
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

  if (isLoading) {
    return <StudentDashboardSkeleton />;
  }

  return (
    <div className="space-y-8">
      {/* Page Greeting & Calm KPIs */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            {mySchool?.name || 'Eduquench School'}
            {currentUser?.classLevel ? ` · ${currentUser.classLevel}` : ''} ·{' '}
            {currentUser?.admissionNo || 'Student'}
            {currentUser?.studentInviteCode ? ` · ${currentUser.studentInviteCode}` : ''}
          </p>
          <h1 className="font-greeting mt-1 text-[34px] leading-tight text-[var(--tone-ink)] sm:text-[40px]">
            Good afternoon, {currentUser?.fullName.split(' ')[0] || 'Student'}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent-border)] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          {isStrictStudentPolicy && (
            <button
              type="button"
              onClick={() => setShowDeviceModal(true)}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-4 text-[13px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent-border)]"
            >
              <Smartphone className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
              <span>Request device change</span>
            </button>
          )}
        </div>
      </div>

      {!isOnline && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] px-4 py-3 text-[13px] text-[var(--tone-warning)]"
        >
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
          <div>
            <p className="font-semibold">
              You’re offline — showing last saved schedule, attendance &amp; receipts
            </p>
            <p className="mt-0.5 text-[12px] opacity-90">
              Last updated {formatDateShort(state.lastUpdatedAt)} at{' '}
              {formatEAT(state.lastUpdatedAt)}. Some data may be outdated. Joining live classes,
              rotating codes, and M-Pesa payments require an internet connection.
            </p>
          </div>
        </div>
      )}

      {/* Summary Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        <SummaryStatCard
          label="Overall attendance"
          value={`${attendancePct}%`}
          hint={`${verifiedCount} of ${myAttendance.length} recorded sessions verified`}
          icon={CheckCircle2}
          tone={attendancePct >= 75 ? 'success' : 'warning'}
        />

        <SummaryStatCard
          label="Registered device"
          value={isDeviceBlocked ? 'Pending' : 'Bound'}
          hint={currentUser?.registeredDevice || 'One active device allowed at a time'}
          icon={Smartphone}
          tone={isDeviceBlocked ? 'warning' : 'accent'}
        />

        <div className="tone-paper flex flex-col justify-between p-5">
          <div>
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13px] text-[var(--tone-ink-subtle)]">Personal access code</p>
              <QrCode className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
            </div>
            <p className="font-mono-code mt-1 text-[24px] font-semibold tracking-[0.08em] text-[var(--tone-ink)]">
              {primaryAccessInfo?.accessCode || '—'}
            </p>
            <p className="mt-0.5 truncate text-[12px] text-[var(--tone-ink-muted)]">
              {primaryAccessClass?.title || 'Unlocks once payment is confirmed'}
            </p>
          </div>
          {primaryAccessInfo?.accessCode && primaryAccessClass && (
            <button
              type="button"
              onClick={() =>
                setQrModal({
                  code: primaryAccessInfo.accessCode!,
                  link:
                    primaryAccessInfo.payment?.accessLink ||
                    `https://eduquench.app/join/${primaryAccessInfo.enrollment?.joinTokenHash || primaryAccessInfo.accessCode}`,
                  classTitle: primaryAccessClass.title,
                })
              }
              className="mt-3 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
            >
              <QrCode className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span>View QR pass</span>
            </button>
          )}
        </div>
      </div>

      {/* Device Binding Status & Block Notice */}
      <StudentDeviceStatusCard onOpenChangeModal={() => setShowDeviceModal(true)} />

      {/* Incoming Random Pop-Up Check Modal */}
      <StudentChallengeModal
        challenge={activeChallenge}
        onAnswer={answerChallenge}
        onExpired={markChallengeMissed}
      />

      {/* Today's / Upcoming Classes & Live Rotating Code */}
      {liveSession && liveClass ? (
        <section className="tone-paper p-5 sm:p-7">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-xl">
              {(() => {
                const liveBadge = liveAccess?.badgeStatus ?? 'pending';
                const liveUnlocked = Boolean(liveAccess?.isUnlocked);
                const canJoinLive = liveUnlocked && !isDeviceBlocked;
                const lockReason = isDeviceBlocked
                  ? 'New device awaiting teacher approval'
                  : liveBadge === 'approval_pending'
                    ? 'Waiting for teacher enrollment approval'
                    : liveBadge === 'rejected'
                      ? 'Enrollment request was declined'
                      : liveBadge === 'expired'
                        ? 'Payment expired — locked until renewed with M-Pesa'
                        : !liveUnlocked
                          ? 'Locked until paid by you or your parent via M-Pesa'
                          : null;

                return (
                  <>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                        {liveSession.windowOpen
                          ? 'Live now · Attendance window open'
                          : isSessionTodayEat(liveSession.startsAt)
                            ? 'Today'
                            : 'Upcoming session'}{' '}
                        · {liveClass.subject}
                      </span>
                      <PaymentStatusBadge status={liveBadge} />
                      {liveUnlocked && liveAccess?.paidByLabel && (
                        <span className="text-[12px] font-medium text-[var(--tone-success)]">
                          {liveAccess.paidByLabel}
                          {liveAccess.receipt ? ` · ${liveAccess.receipt}` : ''}
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 text-[22px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                      {liveClass.title}
                    </h2>
                    <p className="mt-0.5 text-[14.5px] font-medium text-[var(--tone-ink-muted)]">
                      {liveSession.title}
                    </p>
                    <p className="tabular-nums mt-1.5 text-[13px] text-[var(--tone-ink-subtle)]">
                      {formatDateShort(liveSession.startsAt)} · {formatEAT(liveSession.startsAt)} –{' '}
                      {formatEAT(liveSession.endsAt)} ·{' '}
                      {liveSession.meetingPlatform === 'microsoft_teams'
                        ? 'Microsoft Teams'
                        : liveSession.meetingPlatform === 'zoom'
                          ? 'Zoom'
                          : 'Google Meet'}
                    </p>

                    <div className="mt-5 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={!canJoinLive}
                        onClick={() =>
                          void handleJoin(liveSession.id, liveSession.meetingUrl, liveSession.title)
                        }
                        className={`inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-full px-7 text-[15px] font-medium transition-transform sm:w-auto ${
                          canJoinLive
                            ? 'bg-[var(--tone-accent)] text-[var(--tone-ink-on-accent)] hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]'
                            : 'cursor-not-allowed border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[var(--tone-ink-subtle)]'
                        }`}
                      >
                        {canJoinLive ? (
                          <ExternalLink className="h-4 w-4" strokeWidth={1.85} />
                        ) : (
                          <Lock className="h-4 w-4" strokeWidth={1.8} />
                        )}
                        <span>{canJoinLive ? 'Join Class' : 'Join locked'}</span>
                      </button>
                      {!liveUnlocked &&
                        liveBadge !== 'approval_pending' &&
                        liveBadge !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => openPayment(liveClass)}
                            className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-full border border-[var(--tone-accent)] px-5 text-[14px] font-medium text-[var(--tone-accent)] hover:bg-[var(--tone-accent-soft)]"
                          >
                            <Wallet className="h-4 w-4" strokeWidth={1.8} />
                            <span>{liveBadge === 'expired' ? 'Renew with M-Pesa' : 'Pay with M-Pesa'}</span>
                          </button>
                        )}
                    </div>
                    {lockReason && (
                      <p className="mt-2 text-[12.5px] text-[var(--tone-ink-subtle)]">{lockReason}</p>
                    )}
                  </>
                );
              })()}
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
                  disabled={!liveAccess?.isUnlocked}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, ''))}
                  placeholder={liveAccess?.isUnlocked ? '000000' : 'Locked'}
                  className="font-mono-code tabular-nums h-11 flex-1 rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-center text-base tracking-[0.25em] text-[var(--tone-ink)] focus:border-[var(--tone-accent)] disabled:cursor-not-allowed disabled:opacity-60 sm:text-[15px]"
                />
                <button
                  type="submit"
                  disabled={submittingCode || !liveAccess?.isUnlocked}
                  className="min-h-[44px] shrink-0 rounded-full bg-[var(--tone-pill-bg)] px-5 text-[13.5px] font-medium text-[var(--tone-pill-ink)] transition-transform active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submittingCode ? 'Checking…' : 'Verify'}
                </button>
              </div>
              {!liveAccess?.isUnlocked && (
                <p className="mt-2 flex items-center gap-1.5 text-[12px] font-medium text-[var(--tone-warning)]">
                  <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                  <span>Locked until paid by you or your parent.</span>
                </p>
              )}
              {codeFeedback && (
                <div
                  role="status"
                  className={`mt-2.5 flex items-start gap-2 rounded-xl border p-2.5 text-[12.5px] font-medium ${
                    codeFeedback.ok
                      ? 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                      : 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                  }`}
                >
                  {codeFeedback.ok ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
                  )}
                  <span>{codeFeedback.msg}</span>
                </div>
              )}
            </form>
          </div>
        </section>
      ) : (
        <NoUpcomingClassesEmpty />
      )}

      {/* Additional Upcoming Classes List */}
      {upcomingSessions.length > 1 && (
        <section className="space-y-3">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            More upcoming classes
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {upcomingSessions
              .filter((s) => s.id !== liveSession?.id)
              .slice(0, 4)
              .map((ses) => {
              const cls = myEnrolledClasses.find((c) => c.id === ses.classId);
              if (!cls) return null;
              const access = getAccess(cls.id);
              const payStatus = access.badgeStatus;
              const canJoin = access.isUnlocked && !isDeviceBlocked;
              return (
                <div
                  key={ses.id}
                  className="tone-paper flex flex-col justify-between gap-4 p-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] font-medium text-[var(--tone-accent)]">
                        {cls.subject} · {isSessionTodayEat(ses.startsAt) ? 'Today' : formatDateShort(ses.startsAt)}
                      </span>
                      <PaymentStatusBadge status={payStatus} />
                    </div>
                    <h3 className="mt-1 text-[16px] font-semibold text-[var(--tone-ink)]">
                      {cls.title}
                    </h3>
                    <p className="text-[13px] text-[var(--tone-ink-muted)]">{ses.title}</p>
                    <p className="tabular-nums mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
                      {formatEAT(ses.startsAt)} – {formatEAT(ses.endsAt)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--tone-border)] pt-3">
                    <button
                      type="button"
                      disabled={!canJoin}
                      onClick={() => void handleJoin(ses.id, ses.meetingUrl, ses.title)}
                      className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium ${
                        canJoin
                          ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                          : 'cursor-not-allowed bg-[var(--tone-paper-muted)] text-[var(--tone-ink-subtle)]'
                      }`}
                    >
                      {canJoin ? (
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} />
                      ) : (
                        <Lock className="h-3.5 w-3.5" strokeWidth={1.8} />
                      )}
                      <span>{canJoin ? 'Join class' : 'Locked'}</span>
                    </button>
                    {!access.isUnlocked &&
                      payStatus !== 'approval_pending' &&
                      payStatus !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => openPayment(cls)}
                          className="text-[12.5px] font-medium text-[var(--tone-accent)] hover:underline"
                        >
                          {payStatus === 'expired' ? 'Renew now' : 'Pay to unlock'}
                        </button>
                      )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Enrolled Classes & M-Pesa Payment Access (Strictly isolated to student's class) */}
      <section>
        {(() => {
          const sortedLessons = [...myEnrolledClasses].sort((a, b) => {
            const aPaid = getAccess(a.id).isUnlocked;
            const bPaid = getAccess(b.id).isUnlocked;
            const aLive = upcomingSessions.some((s) => s.classId === a.id && s.windowOpen);
            const bLive = upcomingSessions.some((s) => s.classId === b.id && s.windowOpen);
            if (aPaid !== bPaid) return aPaid ? -1 : 1;
            if (aPaid && aLive !== bLive) return aLive ? -1 : 1;
            return a.title.localeCompare(b.title);
          });
          const unlockedCount = sortedLessons.filter((cls) => getAccess(cls.id).isUnlocked).length;
          const lockedCount = sortedLessons.length - unlockedCount;

          return (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[19px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                    {myClassLevel ? `${myClassLevel} lessons & access` : 'My class lessons & access'}
                  </h2>
                  <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
                    Showing only lessons for {myClassLevel || 'your registered class'}. Paid
                    lessons unlock automatically · {myUnreadAlerts.length} unread alert(s) ·{' '}
                    {myClassMessages.length} message(s)
                  </p>
                </div>
                <span className="tabular-nums text-[12.5px] font-medium text-[var(--tone-ink-subtle)]">
                  <span className="text-[var(--tone-success)]">{unlockedCount} unlocked</span>
                  {' · '}
                  <span className={lockedCount > 0 ? 'text-[var(--tone-warning)]' : ''}>
                    {lockedCount} locked
                  </span>
                  {` of ${sortedLessons.length}`}
                </span>
              </div>

              {sortedLessons.length === 0 ? (
                <div className="tone-paper p-6 text-center text-[13.5px] text-[var(--tone-ink-muted)]">
                  No lessons have been published for {myClassLevel || 'your registered class'} yet.
                  Ask your parent or school admin to add lessons for this class.
                </div>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {sortedLessons.map((cls) => {
                    const access = getAccess(cls.id);
                    const enrollment = access.effectiveEnrollment;
                    const payStatus = access.badgeStatus;
                    const isPaid = access.isUnlocked;
                    const isPending = payStatus === 'approval_pending';
                    const isRejected = payStatus === 'rejected';
                    const isExpired = payStatus === 'expired';
                    const isPartial = payStatus === 'partial';
                    const canPay = !isPending && !isRejected && (!isPaid || isPartial);
                    const nextSession = upcomingSessions.find((s) => s.classId === cls.id);
                    const hasLiveNow = Boolean(nextSession?.windowOpen);
                    const canJoinNow = isPaid && !isDeviceBlocked && Boolean(nextSession || cls.meetingUrl);

                    return (
                      <div
                        key={cls.id}
                        className={`tone-paper flex flex-col justify-between p-5 sm:p-6 transition-opacity ${
                          isPaid ? '' : 'border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35'
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                              {cls.programName} · {cls.periodName}
                            </p>
                            {isPaid && hasLiveNow && (
                              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--tone-success)]">
                                <Radio className="h-3.5 w-3.5" strokeWidth={2} />
                                <span>Live now</span>
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1 flex items-center gap-2 text-[18px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                            {!isPaid && (
                              <Lock
                                className="h-4 w-4 shrink-0 text-[var(--tone-ink-subtle)]"
                                strokeWidth={1.85}
                              />
                            )}
                            <span>{cls.title}</span>
                          </h3>
                          <p className="mt-1 text-[13.5px] text-[var(--tone-ink-muted)]">
                            {cls.scheduleSummary}
                          </p>
                          {isPaid && nextSession ? (
                            <p className="mt-1.5 tabular-nums text-[12.5px] font-medium text-[var(--tone-accent)]">
                              {nextSession.windowOpen
                                ? `Live session: ${nextSession.title}`
                                : `Next: ${nextSession.title} · ${formatDateShort(nextSession.startsAt)} ${formatEAT(nextSession.startsAt)}`}
                            </p>
                          ) : (
                            <p className="mt-2 tabular-nums text-[13px] text-[var(--tone-ink-subtle)]">
                              Full term {formatKES(cls.feeFullKES)} · Per session{' '}
                              {formatKES(cls.feePerSessionKES)} · Monthly{' '}
                              {formatKES(cls.feeMonthlyKES)}
                            </p>
                          )}
                        </div>

                        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--tone-border)] pt-4">
                          <span
                            className={`inline-flex items-center gap-1.5 text-[13px] font-semibold ${
                              isPaid
                                ? 'text-[var(--tone-success)]'
                                : isRejected
                                  ? 'text-[var(--tone-danger)]'
                                  : 'text-[var(--tone-warning)]'
                            }`}
                          >
                            {isPaid ? (
                              <CheckCircle2 className="h-4 w-4" strokeWidth={1.85} />
                            ) : (
                              <Lock className="h-4 w-4" strokeWidth={1.85} />
                            )}
                            <span>
                              {isPending
                                ? 'Pending approval'
                                : isRejected
                                  ? 'Request rejected'
                                  : isExpired
                                    ? 'Payment expired · Locked'
                                    : payStatus === 'exempt'
                                      ? 'Scholarship · Unlocked'
                                      : payStatus === 'partial'
                                        ? access.paidByLabel
                                          ? `Lesson paid (${access.paidByLabel}) · Unlocked`
                                          : 'Lesson paid · Unlocked'
                                        : payStatus === 'paid'
                                          ? access.paidByLabel
                                            ? `Lesson paid (${access.paidByLabel}) · Unlocked`
                                            : 'Lesson paid · Unlocked'
                                          : 'Locked until paid'}
                            </span>
                          </span>

                          <div className="flex flex-wrap items-center gap-2">
                            {isPaid ? (
                              <>
                                {access.accessCode && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setQrModal({
                                        code: access.accessCode!,
                                        link:
                                          access.payment?.accessLink ||
                                          `https://eduquench.app/join/${enrollment?.joinTokenHash || access.accessCode}`,
                                        classTitle: cls.title,
                                      })
                                    }
                                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent-border)]"
                                  >
                                    <QrCode className="h-3.5 w-3.5" strokeWidth={1.7} />
                                    <span>QR pass</span>
                                  </button>
                                )}
                                {canPay && (
                                  <button
                                    type="button"
                                    onClick={() => openPayment(cls)}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-accent)] px-3.5 text-[12.5px] font-medium text-[var(--tone-accent)] hover:bg-[var(--tone-accent-soft)]"
                                  >
                                    <Wallet className="h-3.5 w-3.5" strokeWidth={1.7} />
                                    <span>Pay balance</span>
                                  </button>
                                )}
                                {nextSession || cls.meetingUrl ? (
                                  <button
                                    type="button"
                                    disabled={!canJoinNow}
                                    onClick={() =>
                                      handleJoinLessonDirect(
                                        cls,
                                        isPaid,
                                        access.accessCode,
                                        nextSession
                                      )
                                    }
                                    className={`inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[12.5px] font-medium transition-transform ${
                                      canJoinNow
                                        ? 'bg-[var(--tone-accent)] text-[var(--tone-ink-on-accent)] hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]'
                                        : 'cursor-not-allowed border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[var(--tone-ink-subtle)]'
                                    }`}
                                  >
                                    <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.85} />
                                    <span>
                                      {isDeviceBlocked
                                        ? 'Device pending'
                                        : hasLiveNow
                                          ? 'Join live lesson'
                                          : 'Join class'}
                                    </span>
                                  </button>
                                ) : (
                                  <span className="text-[12px] text-[var(--tone-ink-subtle)]">
                                    Waiting for live link
                                  </span>
                                )}
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled
                                  className="inline-flex h-9 cursor-not-allowed items-center gap-1.5 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink-subtle)]"
                                >
                                  <Lock className="h-3.5 w-3.5" strokeWidth={1.8} />
                                  <span>Locked</span>
                                </button>
                                {canPay ? (
                                  <button
                                    type="button"
                                    onClick={() => openPayment(cls)}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-on-accent)] hover:bg-[var(--tone-accent-hover)]"
                                  >
                                    <Wallet className="h-3.5 w-3.5" strokeWidth={1.7} />
                                    <span>{isExpired ? 'Renew M-Pesa' : 'Pay to unlock'}</span>
                                  </button>
                                ) : (
                                  <span className="text-[12px] text-[var(--tone-ink-subtle)]">
                                    {isPending
                                      ? 'Unlocks after approval & payment'
                                      : 'Contact your teacher'}
                                  </span>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          );
        })()}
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

      {/* Attendance History — Searchable Paginated DataTable */}
      {(() => {
        const attendanceColumns: DataTableColumn<AttendanceRecord>[] = [
          {
            id: 'session',
            header: 'Session',
            cell: (rec) => {
              const ses = state.sessions.find((s) => s.id === rec.sessionId);
              const cls = state.classes.find((c) => c.id === rec.classId);
              return (
                <div className="min-w-0">
                  <p className="truncate font-medium text-[var(--tone-ink)]">
                    {ses?.title || rec.sessionId}
                  </p>
                  <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
                    {cls?.title || 'Lesson'}
                  </p>
                </div>
              );
            },
          },
          {
            id: 'time',
            header: 'Time present',
            align: 'right',
            cell: (rec) => (
              <span className="text-[12.5px] text-[var(--tone-ink-muted)]">
                {rec.minutesPresent} min
              </span>
            ),
          },
          {
            id: 'checks',
            header: 'Checks',
            align: 'right',
            cell: (rec) => (
              <span className="text-[12.5px] text-[var(--tone-ink-muted)]">
                {rec.checksPassed} / {rec.checksSent}
              </span>
            ),
          },
          {
            id: 'status',
            header: 'Status',
            cell: (rec) => {
              const details = getAttendanceStatusDetails(rec, state.overrides);
              return (
                <EffectiveStatusBadge
                  effectiveStatus={details.effectiveStatus}
                  originalStatus={details.originalStatus}
                  isOverridden={details.isOverridden}
                  overrideReason={details.latestReason}
                  compact
                />
              );
            },
          },
          {
            id: 'joined',
            header: 'Joined',
            align: 'right',
            cell: (rec) => (
              <span className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                {rec.joinedAt ? formatEAT(rec.joinedAt) : '—'}
              </span>
            ),
          },
        ];

        return (
          <DataTable
            title="Attendance history"
            subtitle="Click any session row to view full verification checks and teacher notes"
            data={myAttendance}
            columns={attendanceColumns}
            getRowId={(rec) => rec.id}
            activeRowId={selectedAttendanceId}
            onRowClick={(rec) => setSelectedAttendanceId(rec.id)}
            searchPlaceholder="Search session, class, or status…"
            searchFilter={(rec, q) => {
              const ses = state.sessions.find((s) => s.id === rec.sessionId);
              const cls = state.classes.find((c) => c.id === rec.classId);
              const st = formatStatusLabel(getEffectiveAttendanceStatus(rec, state.overrides));
              return (
                (ses?.title || '').toLowerCase().includes(q) ||
                (cls?.title || '').toLowerCase().includes(q) ||
                st.toLowerCase().includes(q)
              );
            }}
            itemLabel="sessions"
            emptyTitle="No attendance records yet"
            emptyDescription="Your verified attendance records appear here automatically after you join a live lesson."
            headerActions={
              <ExportCsvButton
                size="sm"
                serverUrl="/api/exports/student-attendance"
                buildLocalCsv={() => {
                  const rows = myAttendance.map((rec) => {
                    const cls = state.classes.find((c) => c.id === rec.classId);
                    const ses = state.sessions.find((s) => s.id === rec.sessionId);
                    const effectiveStatus = getEffectiveAttendanceStatus(rec, state.overrides);
                    return {
                      date: formatEatDateLabel(rec.joinedAt || ses?.startsAt),
                      classTitle: cls?.title || rec.classId,
                      sessionTitle: ses?.title || rec.sessionId,
                      status: formatStatusLabel(effectiveStatus),
                      timePresent: `${rec.minutesPresent} min`,
                      checksPassed:
                        rec.checksSent > 0
                          ? `${rec.checksPassed} / ${rec.checksSent}`
                          : `${rec.checksPassed}`,
                    };
                  });
                  const studentLabel = currentUser?.fullName || 'My-Attendance';
                  return {
                    csv: buildStudentAttendanceCsv(rows),
                    filename: buildAttendanceCsvFilename(studentLabel),
                    rowCount: rows.length,
                  };
                }}
              />
            }
          />
        );
      })()}

      {/* Receipts & Notification Preferences */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {(() => {
            const paymentColumns: DataTableColumn<PaymentRecord>[] = [
              {
                id: 'lesson',
                header: 'Lesson & receipt',
                cell: (p) => {
                  const resolvedTitle =
                    (p.classTitle && p.classTitle !== 'Class' ? p.classTitle : '') ||
                    state.classes.find((c) => c.id === p.classId)?.title ||
                    'Lesson';
                  return (
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--tone-ink)]">{resolvedTitle}</p>
                      <p className="font-mono-code truncate text-[11.5px] text-[var(--tone-ink-subtle)]">
                        {p.mpesaReceipt}
                      </p>
                      <p className="truncate text-[11px] font-medium text-[var(--tone-success)]">
                        Lesson paid · {p.paidForOther ? 'Paid by parent' : 'Paid by student'}
                      </p>
                    </div>
                  );
                },
              },
              {
                id: 'access',
                header: 'Access code',
                cell: (p) => (
                  <span className="font-mono-code text-[12px] text-[var(--tone-accent)]">
                    {p.accessCode || '—'}
                  </span>
                ),
              },
              {
                id: 'date',
                header: 'Date',
                cell: (p) => (
                  <span className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                    {formatDateShort(p.createdAt)}
                  </span>
                ),
              },
              {
                id: 'amount',
                header: 'Amount',
                align: 'right',
                cell: (p) => (
                  <span className="tabular-nums font-semibold text-[var(--tone-ink)]">
                    {formatKES(p.amountKES)}
                  </span>
                ),
              },
            ];

            return (
              <DataTable
                title="Payment receipts"
                subtitle="Click any receipt to copy codes or view your QR pass"
                data={myPayments}
                columns={paymentColumns}
                getRowId={(p) => p.id}
                activeRowId={selectedPaymentId}
                onRowClick={(p) => setSelectedPaymentId(p.id)}
                defaultPageSize={5}
                pageSizeOptions={[5, 10, 20]}
                itemLabel="receipts"
                searchPlaceholder="Search lesson or M-Pesa receipt…"
                searchFilter={(p, q) =>
                  p.classTitle.toLowerCase().includes(q) ||
                  p.mpesaReceipt.toLowerCase().includes(q) ||
                  (p.accessCode || '').toLowerCase().includes(q)
                }
                exportCsv={{
                  filename: 'eduquench-my-receipts.csv',
                  headers: ['Receipt', 'Lesson', 'Access Code', 'Amount (KES)', 'Date'],
                  buildRows: (rows) =>
                    rows.map((p) => [
                      p.mpesaReceipt,
                      p.classTitle,
                      p.accessCode || '',
                      String(p.amountKES),
                      formatDateShort(p.createdAt),
                    ]),
                }}
                emptyTitle="No confirmed M-Pesa receipts yet"
                emptyDescription="Receipts will appear here once payments are confirmed."
              />
            );
          })()}
        </div>

        <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper)] p-5 lg:col-span-5">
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
                  className="flex items-center justify-between rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 py-2.5 text-[13.5px]"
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

      {/* Join Success Modal (redirects to live Google Meet / Teams / Zoom class) */}
      <JoinSuccessModal
        open={Boolean(joinTokenInfo)}
        className={joinTokenInfo?.title ?? ''}
        joinToken={joinTokenInfo?.token ?? ''}
        meetingUrl={joinTokenInfo?.url}
        onClose={() => setJoinTokenInfo(null)}
      />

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

      {/* Automated Device Detection & Request Change Modal (students only) */}
      {isStrictStudentPolicy && (
        <RequestDeviceChangeModal
          open={showDeviceModal}
          onClose={() => setShowDeviceModal(false)}
          deviceStatus={deviceStatus}
          primaryDeviceFallback={currentUser?.registeredDevice}
          onSubmit={(reason, deviceName) =>
            submitManualDeviceChangeRequest(reason, deviceName)
          }
          onCheckStatus={ensureStudentDeviceRegistered}
        />
      )}

      {/* Slide-over Attendance Session Detail Drawer */}
      <RecordDrawer
        open={Boolean(selectedAttendanceId)}
        onClose={() => setSelectedAttendanceId(null)}
        title={
          (() => {
            const rec = myAttendance.find((r) => r.id === selectedAttendanceId);
            if (!rec) return 'Attendance record';
            const ses = state.sessions.find((s) => s.id === rec.sessionId);
            return ses?.title || rec.sessionId;
          })()
        }
        subtitle={
          (() => {
            const rec = myAttendance.find((r) => r.id === selectedAttendanceId);
            if (!rec) return undefined;
            const cls = state.classes.find((c) => c.id === rec.classId);
            return cls?.title || 'Lesson';
          })()
        }
        status={
          (() => {
            const rec = myAttendance.find((r) => r.id === selectedAttendanceId);
            if (!rec) return undefined;
            const details = getAttendanceStatusDetails(rec, state.overrides);
            return (
              <EffectiveStatusBadge
                effectiveStatus={details.effectiveStatus}
                originalStatus={details.originalStatus}
                isOverridden={details.isOverridden}
                overrideReason={details.latestReason}
                compact
              />
            );
          })()
        }
        footerRight={
          <button
            type="button"
            onClick={() => setSelectedAttendanceId(null)}
            className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)]"
          >
            Close
          </button>
        }
      >
        {(() => {
          const rec = myAttendance.find((r) => r.id === selectedAttendanceId);
          if (!rec) return null;
          const details = getAttendanceStatusDetails(rec, state.overrides);
          return (
            <>
              <DrawerSection title="Verification summary">
                <DrawerField
                  label="Status"
                  value={formatStatusLabel(details.effectiveStatus)}
                  highlight={isCountedAsPresent(details.effectiveStatus) ? 'success' : 'warning'}
                />
                <DrawerField
                  label="Joined at"
                  value={rec.joinedAt ? formatEAT(rec.joinedAt, true) : 'Not joined'}
                  mono={Boolean(rec.joinedAt)}
                />
                <DrawerField label="Time present" value={`${rec.minutesPresent} min`} />
                <DrawerField
                  label="Random checks"
                  value={`${rec.checksPassed} / ${rec.checksSent}`}
                />
              </DrawerSection>
              {details.isOverridden && (
                <DrawerSection title="Teacher adjustment">
                  <DrawerField
                    label="Original status"
                    value={formatStatusLabel(details.originalStatus)}
                  />
                  <DrawerField
                    label="Reason"
                    value={details.latestReason || 'Updated by teacher'}
                  />
                </DrawerSection>
              )}
            </>
          );
        })()}
      </RecordDrawer>

      {/* Slide-over Payment Receipt Drawer */}
      <RecordDrawer
        open={Boolean(selectedPaymentId)}
        onClose={() => setSelectedPaymentId(null)}
        title={
          myPayments.find((p) => p.id === selectedPaymentId)?.mpesaReceipt || 'Payment receipt'
        }
        subtitle={myPayments.find((p) => p.id === selectedPaymentId)?.classTitle}
        status={
          (() => {
            const p = myPayments.find((pay) => pay.id === selectedPaymentId);
            if (!p) return undefined;
            return (
              <StatusText
                tone={
                  p.status === 'confirmed'
                    ? 'success'
                    : p.status === 'refunded'
                      ? 'neutral'
                      : 'warning'
                }
                label={p.status.replace('_', ' ')}
                compact
              />
            );
          })()
        }
        footerRight={
          (() => {
            const p = myPayments.find((pay) => pay.id === selectedPaymentId);
            if (!p) return undefined;
            return (
              <div className="flex items-center gap-2">
                {p.accessCode && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPaymentId(null);
                      setQrModal({
                        code: p.accessCode!,
                        link: `https://eduquench.app/join/${p.accessCode}`,
                        classTitle: p.classTitle,
                      });
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Show QR pass</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedPaymentId(null)}
                  className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)]"
                >
                  Close
                </button>
              </div>
            );
          })()
        }
      >
        {(() => {
          const p = myPayments.find((pay) => pay.id === selectedPaymentId);
          if (!p) return null;
          return (
            <DrawerSection title="Receipt details">
              <DrawerField
                label="M-Pesa receipt"
                value={p.mpesaReceipt}
                mono
                copyValue={p.mpesaReceipt}
                highlight="accent"
              />
              <DrawerField label="Lesson" value={p.classTitle} />
              <DrawerField label="Amount paid" value={formatKES(p.amountKES)} highlight="success" />
              <DrawerField label="Date" value={formatDateShort(p.createdAt)} />
              {p.accessCode && (
                <DrawerField
                  label="Access code"
                  value={p.accessCode}
                  mono
                  copyValue={p.accessCode}
                />
              )}
            </DrawerSection>
          );
        })()}
      </RecordDrawer>
    </div>
  );
};
