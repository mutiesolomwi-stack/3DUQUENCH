import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  Percent,
  Plus,
  Radio,
  Receipt,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { EffectiveStatusBadge } from '../StatusBadge';
import { SummaryStatCard } from '../dashboard/SummaryStatCard';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { DrawerField, DrawerSection, RecordDrawer } from '../ui/RecordDrawer';
import { StatusText } from '../ui/StatusText';
import { formatDateShort, formatEAT, formatKES } from '../../lib/verification';
import {
  formatStatusLabel,
  getAttendanceStatusDetails,
  getEffectiveAttendanceStatus,
  isCountedAsPresent,
} from '../../lib/attendance/effectiveStatus';
import {
  isUpcomingOrLiveSession,
  resolveStudentLessonAccess,
} from '../../lib/dashboard/dashboardService';
import {
  doesClassMatchLevel,
  getBaseClassLevel,
  KENYAN_CLASS_LEVELS,
} from '../../lib/schemas/parentEnrollment';
import { iosSpringSheet, playSoftChime } from '../../lib/motion';
import type {
  AttendanceRecord,
  ClassCourse,
  FeePlanType,
  PaymentRecord,
  Profile,
} from '../../types/eduquench';

type WizardStep = 'enroll' | 'courses' | 'done';

export const ParentView: React.FC = () => {
  const {
    state,
    session,
    currentUser,
    refreshWorkspaceData,
    enrollChildByParent,
    payCoursesForChild,
  } = useEduquench();
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshWorkspaceData('*');
    } finally {
      setRefreshing(false);
    }
  };

  const activeOrgId = session?.activeOrgId || state.organizations[0]?.id || 'org-1';
  const activeOrg = state.organizations.find((o) => o.id === activeOrgId) || state.organizations[0];

  const schoolClasses = useMemo(
    () => state.classes.filter((c) => c.orgId === activeOrgId && !c.archivedAt),
    [activeOrgId, state.classes]
  );

  const linkedChildren = useMemo(() => {
    const ids = new Set(currentUser?.linkedChildIds || []);
    return state.profiles.filter(
      (p) =>
        p.roles.some((r) => r.role === 'student') &&
        (ids.has(p.id) || p.createdByParentId === currentUser?.id)
    );
  }, [currentUser, state.profiles]);

  const [focusedChildId, setFocusedChildId] = useState<'all' | string>('all');
  const visibleChildren = useMemo(() => {
    if (focusedChildId === 'all') return linkedChildren;
    const hit = linkedChildren.filter((c) => c.id === focusedChildId);
    return hit.length > 0 ? hit : linkedChildren;
  }, [focusedChildId, linkedChildren]);

  const familyStats = useMemo(() => {
    const childIds = new Set(linkedChildren.map((c) => c.id));
    const allRecs = state.attendance.filter((r) => childIds.has(r.studentId));
    const verified = allRecs.filter((r) =>
      isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))
    ).length;
    const overallPct = allRecs.length ? Math.round((verified / allRecs.length) * 100) : 0;
    const paidKeys = new Set<string>();
    for (const e of state.enrollments) {
      if (childIds.has(e.studentId)) {
        const access = resolveStudentLessonAccess({
          studentId: e.studentId,
          classId: e.classId,
          enrollments: state.enrollments,
          payments: state.payments,
        });
        if (access.isUnlocked) paidKeys.add(`${e.studentId}:${e.classId}`);
      }
    }
    for (const p of state.payments) {
      if (childIds.has(p.studentId)) {
        const access = resolveStudentLessonAccess({
          studentId: p.studentId,
          classId: p.classId,
          enrollments: state.enrollments,
          payments: state.payments,
        });
        if (access.isUnlocked) paidKeys.add(`${p.studentId}:${p.classId}`);
      }
    }
    return {
      learnerCount: linkedChildren.length,
      overallPct,
      paidLessons: paidKeys.size,
      totalSessions: allRecs.length,
    };
  }, [linkedChildren, state.attendance, state.enrollments, state.overrides, state.payments]);

  // Modal state for Enroll Student + Course Selection + Payment
  const [modalOpen, setModalOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<WizardStep>('enroll');

  // Step 1: Enroll form
  const [childFullName, setChildFullName] = useState('');
  const [childAdmNo, setChildAdmNo] = useState('');
  const [childClassLevel, setChildClassLevel] = useState<string>('Grade 9 East');
  const [enrollBusy, setEnrollBusy] = useState(false);
  const [enrollError, setEnrollError] = useState<string | null>(null);

  // Step 2: Created / selected student + course selection + M-Pesa payment
  const [activeChild, setActiveChild] = useState<{
    id: string;
    fullName: string;
    admissionNo: string;
    classLevel: string;
    orgId: string;
    inviteCode?: string;
  } | null>(null);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [planType, setPlanType] = useState<FeePlanType>('full_course');
  const [mpesaPhone, setMpesaPhone] = useState(currentUser?.phone || '+254712345678');
  const [payBusy, setPayBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [payConfirmation, setPayConfirmation] = useState<{
    receipt: string;
    totalKES: number;
    count: number;
    message: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [showAllSchoolClassesInWizard, setShowAllSchoolClassesInWizard] = useState(false);

  // Slide-over inspection drawers (keep underlying table page/search intact)
  const [drawerAttendance, setDrawerAttendance] = useState<{
    record: AttendanceRecord;
    childName: string;
  } | null>(null);
  const [drawerReceipt, setDrawerReceipt] = useState<{
    payment: PaymentRecord;
    childName: string;
  } | null>(null);
  const [drawerClassId, setDrawerClassId] = useState<string | null>(null);

  const openEnrollModal = (defaultClassLevel?: string) => {
    setWizardStep('enroll');
    setChildFullName('');
    setChildAdmNo('');
    const matchedOption = defaultClassLevel
      ? KENYAN_CLASS_LEVELS.find(
          (lvl) => lvl.toLowerCase() === defaultClassLevel.trim().toLowerCase()
        ) ||
        KENYAN_CLASS_LEVELS.find((lvl) =>
          doesClassMatchLevel({ academicLevel: defaultClassLevel, title: defaultClassLevel }, lvl)
        )
      : undefined;
    setChildClassLevel(matchedOption || 'Grade 9');
    setEnrollError(null);
    setPayError(null);
    setPayConfirmation(null);
    setActiveChild(null);
    setSelectedClassIds([]);
    setShowAllSchoolClassesInWizard(false);
    setModalOpen(true);
  };

  const openPayModalForChild = (child: Profile, preselectClassId?: string) => {
    const childOrgId =
      child.roles.find((r) => r.role === 'student')?.orgId || activeOrgId;
    const childLevel = child.classLevel || 'Grade 9 East';
    const orgClasses = state.classes.filter((c) => c.orgId === childOrgId && !c.archivedAt);
    const matched = orgClasses.filter((c) => doesClassMatchLevel(c, childLevel));
    const list = matched.length > 0 ? matched : orgClasses;
    const unpaidIds = preselectClassId
      ? [preselectClassId]
      : list
          .filter((cls) => {
            const access = resolveStudentLessonAccess({
              studentId: child.id,
              classId: cls.id,
              enrollments: state.enrollments,
              payments: state.payments,
            });
            return !access.isUnlocked;
          })
          .map((c) => c.id);

    const preselectedOutsideGrade =
      Boolean(preselectClassId) && !matched.some((c) => c.id === preselectClassId);

    setActiveChild({
      id: child.id,
      fullName: child.fullName,
      admissionNo: child.admissionNo || '',
      classLevel: childLevel,
      orgId: childOrgId,
      inviteCode: child.studentInviteCode,
    });
    setSelectedClassIds(unpaidIds);
    setShowAllSchoolClassesInWizard(preselectedOutsideGrade || matched.length === 0);
    setPlanType('full_course');
    setMpesaPhone(currentUser?.phone || '+254712345678');
    setPayError(null);
    setPayConfirmation(null);
    setWizardStep('courses');
    setModalOpen(true);
  };

  const handleCopy = (label: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(label);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnrollError(null);
    setEnrollBusy(true);
    try {
      const res = await enrollChildByParent({
        fullName: childFullName,
        admissionNo: childAdmNo,
        classLevel: childClassLevel,
        orgId: activeOrgId,
      });
      if (!res.ok || !res.student) {
        setEnrollError(res.message);
        return;
      }
      playSoftChime(true);
      setActiveChild(res.student);
      setSelectedClassIds(res.availableClassIds || []);
      setWizardStep('courses');
    } finally {
      setEnrollBusy(false);
    }
  };

  const allOrgCoursesForWizard = useMemo(() => {
    if (!activeChild) return [];
    return state.classes.filter((c) => c.orgId === activeChild.orgId && !c.archivedAt);
  }, [activeChild, state.classes]);

  const gradeMatchedCoursesForWizard = useMemo(() => {
    if (!activeChild) return [];
    return allOrgCoursesForWizard.filter((c) =>
      doesClassMatchLevel(c, activeChild.classLevel)
    );
  }, [activeChild, allOrgCoursesForWizard]);

  const availableCoursesForWizard = useMemo(() => {
    if (showAllSchoolClassesInWizard || gradeMatchedCoursesForWizard.length === 0) {
      return allOrgCoursesForWizard;
    }
    return gradeMatchedCoursesForWizard;
  }, [allOrgCoursesForWizard, gradeMatchedCoursesForWizard, showAllSchoolClassesInWizard]);

  const priceForCourse = (cls: (typeof state.classes)[number]) => {
    if (planType === 'per_session') return cls.feePerSessionKES;
    if (planType === 'monthly') return cls.feeMonthlyKES;
    if (planType === 'installment') return cls.feeInstallmentKES;
    return cls.feeFullKES;
  };

  const totalSelectedKES = useMemo(
    () =>
      availableCoursesForWizard
        .filter((c) => selectedClassIds.includes(c.id))
        .reduce((sum, c) => sum + priceForCourse(c), 0),
    [availableCoursesForWizard, selectedClassIds, planType]
  );

  const toggleCourseSelection = (classId: string) => {
    setSelectedClassIds((prev) =>
      prev.includes(classId) ? prev.filter((id) => id !== classId) : [...prev, classId]
    );
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChild) return;
    setPayError(null);
    setPayBusy(true);
    try {
      const res = await payCoursesForChild({
        studentId: activeChild.id,
        classIds: selectedClassIds,
        planType,
        phone: mpesaPhone,
      });
      if (!res.ok) {
        setPayError(res.message);
        return;
      }
      playSoftChime(true);
      setPayConfirmation({
        receipt: res.receipt || 'CONFIRMED',
        totalKES: res.totalAmountKES || totalSelectedKES,
        count: res.unlockedCount || selectedClassIds.length,
        message: res.message,
      });
      setWizardStep('done');
    } finally {
      setPayBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            {activeOrg?.name || 'Registered School'} · Parent Portal
          </p>
          <h1 className="font-greeting mt-1 text-[34px] leading-tight text-[var(--tone-ink)] sm:text-[40px]">
            Children, lessons &amp; M-Pesa fees
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)] disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} strokeWidth={1.8} />
            <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => openEnrollModal()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--tone-accent)] px-4 text-[13.5px] font-medium text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)]"
          >
            <UserPlus className="h-4 w-4" strokeWidth={1.85} />
            <span>Enroll student</span>
          </button>
        </div>
      </div>

      {/* Registered Learners Overview + Switcher */}
      {linkedChildren.length > 0 && (
        <section className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <SummaryStatCard
              label="Registered learners"
              value={familyStats.learnerCount}
              hint="Linked under your account"
              icon={Users}
              tone="accent"
            />
            <SummaryStatCard
              label="Overall attendance"
              value={`${familyStats.overallPct}%`}
              hint="Verified sessions across family"
              icon={Percent}
              tone={familyStats.overallPct >= 75 ? 'success' : 'warning'}
            />
            <SummaryStatCard
              label="Paid lessons"
              value={familyStats.paidLessons}
              hint="Unlocked for live classes"
              icon={CheckCircle2}
              tone="success"
            />
            <SummaryStatCard
              label="Tracked sessions"
              value={familyStats.totalSessions}
              hint="Recorded attendance logs"
              icon={Receipt}
              tone="default"
            />
          </div>

          {linkedChildren.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFocusedChildId('all')}
                className={`h-9 rounded-full border px-4 text-[13px] font-medium transition-colors ${
                  focusedChildId === 'all'
                    ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                    : 'border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                }`}
              >
                All learners ({linkedChildren.length})
              </button>
              {linkedChildren.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => setFocusedChildId(ch.id)}
                  className={`h-9 rounded-full border px-4 text-[13px] font-medium transition-colors ${
                    focusedChildId === ch.id
                      ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                      : 'border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                  }`}
                >
                  {ch.fullName}
                  {ch.classLevel ? ` · ${ch.classLevel}` : ''}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Empty State */}
      {linkedChildren.length === 0 ? (
        <section className="tone-paper flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]">
            <UserPlus className="h-6 w-6" strokeWidth={1.7} />
          </div>
          <h2 className="mt-4 text-[20px] font-semibold text-[var(--tone-ink)]">
            Enroll your first student
          </h2>
          <p className="mt-1.5 max-w-md text-[14px] leading-relaxed text-[var(--tone-ink-muted)]">
            Add your child&apos;s name, admission number, and class to generate their student login
            code automatically. You can then choose lessons from {activeOrg?.name || 'your school'} below and pay via M-Pesa to unlock access.
          </p>
          <button
            type="button"
            onClick={() => openEnrollModal()}
            className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            <span>Enroll student</span>
          </button>
        </section>
      ) : (
        visibleChildren.map((child) => {
          const childEnrollments = state.enrollments.filter((e) => e.studentId === child.id);
          const childOrg =
            state.organizations.find((o) =>
              child.roles.some((r) => r.orgId === o.id && r.role === 'student')
            ) || activeOrg;
          const childOrgId = childOrg?.id || activeOrgId;
          const childLevel = child.classLevel || '';
          const childBaseGrade = getBaseClassLevel(childLevel) || childLevel || 'Class';
          // Show every class offered for the student's entire grade (regardless of stream) + any explicit enrollments
          const childOrgClasses = state.classes.filter(
            (c) => c.orgId === childOrgId && !c.archivedAt
          );
          const gradeClasses = childLevel
            ? childOrgClasses.filter((c) => doesClassMatchLevel(c, childLevel))
            : [];
          const payments = state.payments.filter((p) => p.studentId === child.id);
          const enrolledClassIds = new Set([
            ...childEnrollments.map((e) => e.classId),
            ...payments.filter((p) => p.status === 'confirmed').map((p) => p.classId),
          ]);
          const childVisibleClasses = [
            ...gradeClasses,
            ...childOrgClasses.filter(
              (c) => enrolledClassIds.has(c.id) && !gradeClasses.some((g) => g.id === c.id)
            ),
          ];
          const childVisibleClassIds = new Set(childVisibleClasses.map((c) => c.id));

          const records = state.attendance
            .filter((r) => r.studentId === child.id)
            .sort((a, b) => {
              const ta = new Date(a.joinedAt || state.sessions.find((s) => s.id === a.sessionId)?.startsAt || 0).getTime();
              const tb = new Date(b.joinedAt || state.sessions.find((s) => s.id === b.sessionId)?.startsAt || 0).getTime();
              return tb - ta;
            });
          const effectiveStatuses = records.map((r) =>
            getEffectiveAttendanceStatus(r, state.overrides)
          );
          const verified = effectiveStatuses.filter((st) => isCountedAsPresent(st)).length;
          const lateCount = effectiveStatuses.filter((st) => st === 'late').length;
          const excusedCount = effectiveStatuses.filter((st) => st === 'excused').length;
          const missedCount = effectiveStatuses.filter((st) =>
            ['absent', 'left_early', 'insufficient_checks'].includes(st)
          ).length;
          const pct = records.length ? Math.round((verified / records.length) * 100) : 0;

          const liveOrNextSession = state.sessions
            .filter((s) => childVisibleClassIds.has(s.classId) && isUpcomingOrLiveSession(s))
            .sort((a, b) => {
              if (a.windowOpen !== b.windowOpen) return a.windowOpen ? -1 : 1;
              return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
            })[0] || null;
          const liveOrNextClass = liveOrNextSession
            ? childVisibleClasses.find((c) => c.id === liveOrNextSession.classId)
            : undefined;

          const paidCount = childVisibleClasses.filter((cls) =>
            resolveStudentLessonAccess({
              studentId: child.id,
              classId: cls.id,
              enrollments: state.enrollments,
              payments: state.payments,
            }).isUnlocked
          ).length;
          const unpaidCount = Math.max(0, childVisibleClasses.length - paidCount);

          return (
            <section key={child.id} className="space-y-5">
              {/* Student Profile + Attendance Summary + Login Credentials */}
              <div className="tone-paper p-6">
                <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="text-[12.5px] font-medium text-[var(--tone-ink-subtle)]">
                      {childOrg?.name || 'School'} · {child.classLevel || 'Assigned class'} ·{' '}
                      <span className="font-mono-code text-[var(--tone-accent)]">
                        {child.admissionNo || 'No admission no.'}
                      </span>
                    </p>
                    <h2 className="mt-1 text-[24px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                      {child.fullName}
                    </h2>
                    <p className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-[var(--tone-ink-muted)]">
                      <ShieldCheck
                        className="h-4 w-4 text-[var(--tone-success)]"
                        strokeWidth={1.7}
                      />
                      <span>
                        Guardian consent on file{' '}
                        {child.guardianConsentAt ? formatDateShort(child.guardianConsentAt) : ''}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-6">
                    <div className="text-left lg:text-right">
                      <p className="text-[12px] text-[var(--tone-ink-subtle)]">Attendance rate</p>
                      <p className="tabular-nums text-[32px] font-semibold leading-none text-[var(--tone-ink)]">
                        {pct}%
                      </p>
                      <p className="tabular-nums mt-1 text-[12px] text-[var(--tone-ink-muted)]">
                        {verified} of {records.length} sessions verified
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openPayModalForChild(child)}
                      className="inline-flex h-11 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                    >
                      <Wallet className="h-4 w-4" strokeWidth={1.8} />
                      <span>
                        {unpaidCount > 0
                          ? `Select courses & pay (${unpaidCount} unpaid)`
                          : 'Manage courses & fees'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Attendance Progress Bar & Status Breakdown */}
                <div className="mt-5 border-t border-[var(--tone-border)] pt-4">
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--tone-paper-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--tone-success)] transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-[var(--tone-ink-muted)]">
                    <span className="tabular-nums">
                      <strong className="text-[var(--tone-success)]">{verified}</strong> verified
                    </span>
                    <span className="tabular-nums">
                      <strong className="text-[var(--tone-warning)]">{lateCount}</strong> late
                    </span>
                    <span className="tabular-nums">
                      <strong className="text-[var(--tone-danger)]">{missedCount}</strong> missed / incomplete
                    </span>
                    <span className="tabular-nums">
                      <strong className="text-[var(--tone-ink)]">{excusedCount}</strong> excused
                    </span>
                  </div>
                </div>

                {/* Live or Upcoming Lesson Notice */}
                {liveOrNextSession && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)]/40 px-4 py-2.5 text-[13px]">
                    <div className="flex items-center gap-2">
                      <Radio
                        className={`h-4 w-4 shrink-0 ${
                          liveOrNextSession.windowOpen
                            ? 'text-[var(--tone-success)]'
                            : 'text-[var(--tone-accent)]'
                        }`}
                        strokeWidth={1.9}
                      />
                      <span className="text-[var(--tone-ink)]">
                        <strong>
                          {liveOrNextSession.windowOpen ? 'Live now:' : 'Next lesson:'}
                        </strong>{' '}
                        {liveOrNextClass?.title ? `${liveOrNextClass.title} — ` : ''}
                        {liveOrNextSession.title}
                      </span>
                    </div>
                    <span className="tabular-nums text-[12px] text-[var(--tone-ink-muted)]">
                      {formatEAT(liveOrNextSession.startsAt, true)}
                    </span>
                  </div>
                )}

                {/* Student Portal Login Strip */}
                {child.studentInviteCode && (
                  <div className="mt-4 flex flex-col gap-3 border-t border-[var(--tone-border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2.5">
                      <KeyRound
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-accent)]"
                        strokeWidth={1.8}
                      />
                      <div className="text-[13px]">
                        <p className="font-medium text-[var(--tone-ink)]">
                          Student portal login credentials
                        </p>
                        <p className="mt-0.5 text-[var(--tone-ink-muted)]">
                          Username:{' '}
                          <span className="font-mono-code font-semibold text-[var(--tone-ink)]">
                            {child.studentInviteCode}
                          </span>{' '}
                          · Password:{' '}
                          <span className="font-mono-code font-semibold text-[var(--tone-ink)]">
                            {child.admissionNo}
                          </span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          child.id,
                          `Username: ${child.studentInviteCode}\nPassword: ${child.admissionNo}`
                        )
                      }
                      className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--tone-border)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                    >
                      {copiedKey === child.id ? (
                        <Check className="h-3.5 w-3.5 text-[var(--tone-success)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedKey === child.id ? 'Copied' : 'Copy login'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Lessons / Attendance by Subject + Receipts + Full Lesson Log */}
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="tone-paper overflow-hidden lg:col-span-7">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--tone-border)] px-5 py-4">
                    <div>
                      <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
                        {childBaseGrade} lessons, attendance &amp; fees
                      </h3>
                      <p className="text-[12px] text-[var(--tone-ink-subtle)]">
                        All lessons for {childBaseGrade} regardless of stream
                      </p>
                    </div>
                    <span className="tabular-nums text-[12.5px] text-[var(--tone-ink-subtle)]">
                      {paidCount} paid · {unpaidCount} unpaid
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--tone-border)]">
                    {childVisibleClasses.length === 0 ? (
                      <div className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                        No lessons published for {childBaseGrade} yet. Click{' '}
                        <strong>Select courses &amp; pay</strong> to browse all classes offered by{' '}
                        {childOrg?.name || 'the school'}.
                      </div>
                    ) : (
                      childVisibleClasses.map((cls) => {
                        const access = resolveStudentLessonAccess({
                          studentId: child.id,
                          classId: cls.id,
                          enrollments: state.enrollments,
                          payments: state.payments,
                        });
                        const isPaid = access.isUnlocked;
                        const classRecs = records.filter((r) => r.classId === cls.id);
                        const classVerified = classRecs.filter((r) =>
                          isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))
                        ).length;
                        const classPct = classRecs.length
                          ? Math.round((classVerified / classRecs.length) * 100)
                          : 0;
                        return (
                          <div
                            key={cls.id}
                            className="space-y-2.5 px-5 py-3.5 text-[13.5px]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-medium text-[var(--tone-ink)]">{cls.title}</p>
                                <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                                  {cls.academicLevel || cls.programName} ·{' '}
                                  {cls.scheduleSummary || 'Scheduled lesson'} ·{' '}
                                  <span className="tabular-nums">{formatKES(cls.feeFullKES)}</span>
                                </p>
                                {isPaid && (access.paidByLabel || access.receipt) && (
                                  <p className="mt-0.5 text-[11.5px] font-medium text-[var(--tone-success)]">
                                    {[
                                      access.paidByLabel,
                                      access.receipt ? `Receipt ${access.receipt}` : null,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </p>
                                )}
                              </div>
                              <div className="flex items-center gap-3">
                                <span
                                  className={`inline-flex items-center gap-1.5 text-[12.5px] font-semibold ${
                                    isPaid
                                      ? 'text-[var(--tone-success)]'
                                      : 'text-[var(--tone-warning)]'
                                  }`}
                                >
                                  {isPaid ? (
                                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.85} />
                                  ) : (
                                    <Lock className="h-4 w-4" strokeWidth={1.85} />
                                  )}
                                  <span>
                                    {access.badgeStatus === 'exempt'
                                      ? 'Exempt · Unlocked'
                                      : access.badgeStatus === 'partial'
                                        ? 'Lesson paid (partial) · Unlocked'
                                        : access.badgeStatus === 'paid'
                                          ? 'Lesson paid · Unlocked'
                                          : 'Not paid · Locked'}
                                  </span>
                                </span>
                                {!isPaid && (
                                  <button
                                    type="button"
                                    onClick={() => openPayModalForChild(child, cls.id)}
                                    className="rounded-full bg-[var(--tone-accent)] px-3 py-1 text-[12px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                                  >
                                    Pay
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Mini Lesson Attendance Tracker */}
                            <div className="flex items-center gap-3 text-[12px] text-[var(--tone-ink-muted)]">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--tone-paper-muted)]">
                                <div
                                  className="h-full rounded-full bg-[var(--tone-accent)] transition-all duration-300"
                                  style={{ width: `${classRecs.length ? classPct : 0}%` }}
                                />
                              </div>
                              <span className="tabular-nums shrink-0">
                                {classRecs.length === 0
                                  ? 'No sessions attended yet'
                                  : `${classVerified}/${classRecs.length} verified (${classPct}%)`}
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="space-y-5 lg:col-span-5">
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
                                {ses?.title || cls?.title || 'Lesson session'}
                              </p>
                              <p className="tabular-nums truncate text-[12px] text-[var(--tone-ink-subtle)]">
                                {rec.joinedAt ? formatEAT(rec.joinedAt, true) : 'Not joined'}
                              </p>
                            </div>
                          );
                        },
                      },
                      {
                        id: 'status',
                        header: 'Status',
                        align: 'right',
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
                    ];

                    const receiptColumns: DataTableColumn<PaymentRecord>[] = [
                      {
                        id: 'receipt',
                        header: 'Lesson & receipt',
                        cell: (pay) => {
                          const resolvedTitle =
                            (pay.classTitle && pay.classTitle !== 'Class' ? pay.classTitle : '') ||
                            state.classes.find((c) => c.id === pay.classId)?.title ||
                            'Lesson';
                          return (
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[var(--tone-ink)]">
                                {resolvedTitle}
                              </p>
                              <p className="font-mono-code truncate text-[11.5px] text-[var(--tone-accent)]">
                                {pay.mpesaReceipt}
                              </p>
                              <p className="truncate text-[11px] font-medium text-[var(--tone-success)]">
                                Lesson paid · {pay.paidForOther ? 'Paid by parent' : 'Paid by student'}
                              </p>
                            </div>
                          );
                        },
                      },
                      {
                        id: 'amount',
                        header: 'Amount',
                        align: 'right',
                        cell: (pay) => (
                          <div className="text-right">
                            <p className="tabular-nums font-semibold text-[var(--tone-ink)]">
                              {formatKES(pay.amountKES)}
                            </p>
                            <p className="text-[11.5px] text-[var(--tone-ink-subtle)]">
                              {formatDateShort(pay.createdAt)}
                            </p>
                          </div>
                        ),
                      },
                    ];

                    return (
                      <>
                        <DataTable
                          title="Lesson attendance log"
                          subtitle={`${records.length} record${records.length === 1 ? '' : 's'} · Click row for verification details`}
                          data={records}
                          columns={attendanceColumns}
                          getRowId={(r) => r.id}
                          activeRowId={drawerAttendance?.record.id ?? null}
                          onRowClick={(record) =>
                            setDrawerAttendance({ record, childName: child.fullName })
                          }
                          defaultPageSize={5}
                          pageSizeOptions={[5, 10, 20]}
                          itemLabel="records"
                          searchPlaceholder="Search lesson…"
                          searchFilter={(rec, q) => {
                            const ses = state.sessions.find((s) => s.id === rec.sessionId);
                            const cls = state.classes.find((c) => c.id === rec.classId);
                            const st = formatStatusLabel(
                              getEffectiveAttendanceStatus(rec, state.overrides)
                            );
                            return (
                              (ses?.title || '').toLowerCase().includes(q) ||
                              (cls?.title || '').toLowerCase().includes(q) ||
                              st.toLowerCase().includes(q)
                            );
                          }}
                          exportCsv={{
                            filename: `${child.fullName.toLowerCase().replace(/\s+/g, '-')}-attendance.csv`,
                            headers: ['Session', 'Class', 'Minutes', 'Checks', 'Status', 'Joined'],
                            buildRows: (rows) =>
                              rows.map((rec) => {
                                const ses = state.sessions.find((s) => s.id === rec.sessionId);
                                const cls = state.classes.find((c) => c.id === rec.classId);
                                return [
                                  ses?.title || rec.sessionId,
                                  cls?.title || rec.classId,
                                  String(rec.minutesPresent),
                                  `${rec.checksPassed}/${rec.checksSent}`,
                                  formatStatusLabel(
                                    getEffectiveAttendanceStatus(rec, state.overrides)
                                  ),
                                  rec.joinedAt ? formatEAT(rec.joinedAt, true) : 'Not joined',
                                ];
                              }),
                          }}
                          emptyTitle="No attendance records yet"
                          emptyDescription={`Attendance records appear here automatically once ${child.fullName} joins a live lesson.`}
                        />

                        <DataTable
                          title="M-Pesa receipts"
                          subtitle="Click any receipt to copy code or inspect details"
                          data={payments}
                          columns={receiptColumns}
                          getRowId={(p) => p.id}
                          activeRowId={drawerReceipt?.payment.id ?? null}
                          onRowClick={(payment) =>
                            setDrawerReceipt({ payment, childName: child.fullName })
                          }
                          defaultPageSize={5}
                          pageSizeOptions={[5, 10, 20]}
                          itemLabel="receipts"
                          searchPlaceholder="Search receipt or lesson…"
                          searchFilter={(p, q) =>
                            p.classTitle.toLowerCase().includes(q) ||
                            p.mpesaReceipt.toLowerCase().includes(q)
                          }
                          exportCsv={{
                            filename: `${child.fullName.toLowerCase().replace(/\s+/g, '-')}-receipts.csv`,
                            headers: ['Receipt', 'Lesson', 'Amount (KES)', 'Status', 'Date'],
                            buildRows: (rows) =>
                              rows.map((p) => [
                                p.mpesaReceipt,
                                p.classTitle,
                                String(p.amountKES),
                                p.status,
                                formatDateShort(p.createdAt),
                              ]),
                          }}
                          emptyTitle="No M-Pesa payments yet"
                          emptyDescription={`No M-Pesa payments recorded for ${child.fullName} yet.`}
                        />
                      </>
                    );
                  })()}
                </div>
              </div>
            </section>
          );
        })
      )}

      {/* School Classes Catalog — Searchable Paginated DataTable */}
      {(() => {
        const resolveClassTarget = (cls: ClassCourse) => {
          const focusedChild =
            focusedChildId !== 'all'
              ? linkedChildren.find((ch) => ch.id === focusedChildId) || null
              : null;
          const primaryChild = focusedChild || linkedChildren[0] || null;
          const childMatches = focusedChild
            ? [focusedChild]
            : linkedChildren.filter((ch) =>
                ch.classLevel ? doesClassMatchLevel(cls, ch.classLevel) : false
              );
          const targetChild = childMatches[0] || primaryChild;
          const access = targetChild
            ? resolveStudentLessonAccess({
                studentId: targetChild.id,
                classId: cls.id,
                enrollments: state.enrollments,
                payments: state.payments,
              })
            : null;
          const isPaidForTarget = Boolean(access?.isUnlocked);
          return { targetChild, isPaidForTarget, access };
        };

        const catalogColumns: DataTableColumn<ClassCourse>[] = [
          {
            id: 'class',
            header: 'Class & level',
            cell: (cls) => (
              <div className="min-w-0">
                <p className="truncate font-semibold text-[var(--tone-ink)]">{cls.title}</p>
                <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
                  {cls.academicLevel || cls.cohort || cls.programName} · {cls.periodName}
                </p>
              </div>
            ),
          },
          {
            id: 'teacher',
            header: 'Teacher',
            cell: (cls) => {
              const teacher = state.profiles.find((p) => p.id === cls.teacherId);
              return (
                <span className="text-[12.5px] text-[var(--tone-ink-muted)]">
                  {teacher?.fullName || 'Assigned teacher'}
                </span>
              );
            },
          },
          {
            id: 'schedule',
            header: 'Schedule',
            cell: (cls) => (
              <span className="text-[12.5px] text-[var(--tone-ink-muted)]">
                {cls.scheduleSummary || 'Scheduled'}
              </span>
            ),
          },
          {
            id: 'fee',
            header: 'Full term fee',
            align: 'right',
            cell: (cls) => (
              <div className="text-right">
                <p className="tabular-nums font-semibold text-[var(--tone-ink)]">
                  {formatKES(cls.feeFullKES)}
                </p>
                <p className="tabular-nums text-[11.5px] text-[var(--tone-ink-subtle)]">
                  {formatKES(cls.feePerSessionKES)} / lesson
                </p>
              </div>
            ),
          },
          {
            id: 'status',
            header: 'Access',
            cell: (cls) => {
              const { targetChild, isPaidForTarget } = resolveClassTarget(cls);
              if (linkedChildren.length === 0) {
                return <StatusText tone="neutral" label="Enroll child" compact />;
              }
              if (isPaidForTarget && targetChild) {
                return (
                  <StatusText
                    tone="success"
                    label={`Lesson paid · ${targetChild.fullName.split(' ')[0]}`}
                    compact
                  />
                );
              }
              return <StatusText tone="warning" label="Unpaid" compact />;
            },
          },
          {
            id: 'action',
            header: 'Action',
            align: 'right',
            cell: (cls) => {
              const { targetChild, isPaidForTarget } = resolveClassTarget(cls);
              if (linkedChildren.length === 0) {
                return (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      openEnrollModal(cls.academicLevel || cls.title);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--tone-accent)] px-3 text-[12px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                  >
                    <UserPlus className="h-3.5 w-3.5" strokeWidth={1.8} />
                    <span>Enroll</span>
                  </button>
                );
              }
              if (isPaidForTarget) {
                return (
                  <span className="whitespace-nowrap text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                    Details
                  </span>
                );
              }
              return (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    openPayModalForChild(targetChild!, cls.id);
                  }}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--tone-accent)] px-3 text-[12px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                >
                  <Wallet className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Select &amp; pay</span>
                </button>
              );
            },
          },
        ];

        return (
          <DataTable
            title={`Classes offered by ${activeOrg?.name || 'your school'}`}
            subtitle="Select any class row to inspect full fee options, schedule, or pay via M-Pesa"
            data={schoolClasses}
            columns={catalogColumns}
            getRowId={(cls) => cls.id}
            activeRowId={drawerClassId}
            onRowClick={(cls) => setDrawerClassId(cls.id)}
            searchPlaceholder="Search classes, subjects, levels…"
            searchFilter={(cls, q) =>
              cls.title.toLowerCase().includes(q) ||
              cls.subject.toLowerCase().includes(q) ||
              (cls.academicLevel || '').toLowerCase().includes(q) ||
              (cls.scheduleSummary || '').toLowerCase().includes(q)
            }
            itemLabel="classes"
            emptyTitle="No classes published yet"
            emptyDescription={`Once ${activeOrg?.name || 'your school'} creates classes in Setup, they will appear here automatically.`}
          />
        );
      })()}

      {/* Enroll Student -> Select Courses -> M-Pesa Payment Modal */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setModalOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper max-h-[90dvh] w-full max-w-lg overflow-y-auto p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] font-medium text-[var(--tone-accent)]">
                    {wizardStep === 'enroll'
                      ? 'Step 1 of 2 · Enroll student'
                      : wizardStep === 'courses'
                        ? 'Step 2 of 2 · Select courses & pay'
                        : 'Payment confirmed'}
                  </p>
                  <h2 className="mt-0.5 text-[20px] font-semibold text-[var(--tone-ink)]">
                    {wizardStep === 'enroll'
                      ? 'Add your child to Eduquench'
                      : wizardStep === 'courses'
                        ? activeChild?.fullName || 'Select lessons'
                        : 'Student access unlocked'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close modal"
                  className="rounded-full p-1.5 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {wizardStep === 'enroll' && (
                <form onSubmit={handleEnrollSubmit} className="mt-5 space-y-4">
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                      Student full name
                    </label>
                    <input
                      type="text"
                      required
                      value={childFullName}
                      onChange={(e) => setChildFullName(e.target.value)}
                      placeholder="e.g. Achieng Odhiambo"
                      className="h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base text-[var(--tone-ink)] sm:text-[14px]"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Admission number (becomes password)
                      </label>
                      <input
                        type="text"
                        required
                        value={childAdmNo}
                        onChange={(e) => setChildAdmNo(e.target.value)}
                        placeholder="ADM-2045"
                        className="font-mono-code h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base text-[var(--tone-ink)] sm:text-[14px]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Class / stream
                      </label>
                      <select
                        value={childClassLevel}
                        onChange={(e) => setChildClassLevel(e.target.value)}
                        className="h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base text-[var(--tone-ink)] sm:text-[14px]"
                      >
                        {KENYAN_CLASS_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <p className="text-[12.5px] leading-relaxed text-[var(--tone-ink-subtle)]">
                    School: <strong className="text-[var(--tone-ink)]">{activeOrg?.name}</strong>.
                    We will automatically generate a unique invitation code as the student&apos;s
                    username and set their admission number as their login password.
                  </p>

                  {enrollError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] px-3.5 py-2.5 text-[13px] text-[var(--tone-danger)]"
                    >
                      {enrollError}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="h-11 rounded-full border border-[var(--tone-border)] px-5 text-[13.5px] font-medium text-[var(--tone-ink)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={enrollBusy}
                      className="h-11 rounded-full bg-[var(--tone-accent)] px-6 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                    >
                      {enrollBusy ? 'Creating account…' : 'Create student & choose courses'}
                    </button>
                  </div>
                </form>
              )}

              {wizardStep === 'courses' && activeChild && (
                <form onSubmit={handlePaySubmit} className="mt-5 space-y-4">
                  {/* Auto-generated Student Credentials Callout */}
                  {activeChild.inviteCode && (
                    <div className="rounded-xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)]/45 p-3.5 text-[13px]">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[var(--tone-ink)]">
                            Student login generated — save these details
                          </p>
                          <p className="mt-1 text-[var(--tone-ink-muted)]">
                            Username:{' '}
                            <span className="font-mono-code font-semibold text-[var(--tone-accent)]">
                              {activeChild.inviteCode}
                            </span>{' '}
                            · Password:{' '}
                            <span className="font-mono-code font-semibold text-[var(--tone-ink)]">
                              {activeChild.admissionNo}
                            </span>
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopy(
                              'wizard',
                              `Username: ${activeChild.inviteCode}\nPassword: ${activeChild.admissionNo}`
                            )
                          }
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[12px] font-medium text-[var(--tone-ink)]"
                        >
                          {copiedKey === 'wizard' ? (
                            <Check className="h-3.5 w-3.5 text-[var(--tone-success)]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedKey === 'wizard' ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Courses for this specific class (and optional toggle for all school classes) */}
                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        {showAllSchoolClassesInWizard || gradeMatchedCoursesForWizard.length === 0
                          ? `All classes offered by ${activeOrg?.name || 'school'}`
                          : `Lessons for ${getBaseClassLevel(activeChild.classLevel) || activeChild.classLevel} (all streams)`}
                      </p>
                      <div className="flex items-center gap-3">
                        {gradeMatchedCoursesForWizard.length > 0 &&
                          allOrgCoursesForWizard.length > gradeMatchedCoursesForWizard.length && (
                            <button
                              type="button"
                              onClick={() => setShowAllSchoolClassesInWizard((v) => !v)}
                              className="text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
                            >
                              {showAllSchoolClassesInWizard
                                ? `Show ${getBaseClassLevel(activeChild.classLevel)} only`
                                : `Show all ${allOrgCoursesForWizard.length} classes`}
                            </button>
                          )}
                        <span className="tabular-nums text-[12px] text-[var(--tone-ink-subtle)]">
                          {selectedClassIds.length} selected
                        </span>
                      </div>
                    </div>
                    <div className="divide-y divide-[var(--tone-border)] rounded-xl border border-[var(--tone-border)]">
                      {availableCoursesForWizard.length === 0 ? (
                        <p className="p-4 text-[13px] text-[var(--tone-ink-subtle)]">
                          No courses are published for this school yet. Ask the School Admin to add
                          lessons in Setup.
                        </p>
                      ) : (
                        availableCoursesForWizard.map((cls) => {
                          const checked = selectedClassIds.includes(cls.id);
                          const access = resolveStudentLessonAccess({
                            studentId: activeChild.id,
                            classId: cls.id,
                            enrollments: state.enrollments,
                            payments: state.payments,
                          });
                          const alreadyPaid = access.isUnlocked;
                          return (
                            <label
                              key={cls.id}
                              className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 text-[13.5px] hover:bg-[var(--tone-paper-muted)]/40"
                            >
                              <div className="flex items-start gap-3">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={alreadyPaid}
                                  onChange={() => toggleCourseSelection(cls.id)}
                                  className="mt-1 h-4 w-4 accent-[var(--tone-accent)]"
                                />
                                <div>
                                  <p className="font-medium text-[var(--tone-ink)]">{cls.title}</p>
                                  <p className="text-[12px] text-[var(--tone-ink-subtle)]">
                                    {cls.scheduleSummary}
                                    {alreadyPaid
                                      ? ` · Lesson paid · Already unlocked${access.paidByLabel ? ` (${access.paidByLabel})` : ''}`
                                      : ''}
                                  </p>
                                </div>
                              </div>
                              <span className="tabular-nums shrink-0 font-semibold text-[var(--tone-ink)]">
                                {formatKES(priceForCourse(cls))}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Plan type selector */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        ['full_course', 'Full term'],
                        ['monthly', 'Monthly'],
                        ['installment', 'Instalment'],
                        ['per_session', 'Per lesson'],
                      ] as const
                    ).map(([plan, label]) => (
                      <button
                        key={plan}
                        type="button"
                        onClick={() => setPlanType(plan)}
                        className={`rounded-lg border px-2.5 py-2 text-[12px] font-medium transition-colors ${
                          planType === plan
                            ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                            : 'border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                      M-Pesa phone number (STK Push)
                    </label>
                    <input
                      type="tel"
                      required
                      value={mpesaPhone}
                      onChange={(e) => setMpesaPhone(e.target.value)}
                      placeholder="+254712345678"
                      className="tabular-nums h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base text-[var(--tone-ink)] sm:text-[14px]"
                    />
                  </div>

                  {payError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] px-3.5 py-2.5 text-[13px] text-[var(--tone-danger)]"
                    >
                      {payError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--tone-border)] pt-4">
                    <div>
                      <p className="text-[11.5px] text-[var(--tone-ink-subtle)]">Total to pay</p>
                      <p className="tabular-nums text-[20px] font-semibold text-[var(--tone-ink)]">
                        {formatKES(totalSelectedKES)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setModalOpen(false)}
                        className="h-11 rounded-full border border-[var(--tone-border)] px-4 text-[13px] font-medium text-[var(--tone-ink)]"
                      >
                        Pay later
                      </button>
                      <button
                        type="submit"
                        disabled={payBusy || selectedClassIds.length === 0}
                        className="h-11 rounded-full bg-[var(--tone-accent)] px-6 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-50"
                      >
                        {payBusy
                          ? 'Confirming M-Pesa…'
                          : `Pay with M-Pesa · ${formatKES(totalSelectedKES)}`}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {wizardStep === 'done' && payConfirmation && (
                <div className="mt-5 space-y-4 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--tone-success-soft)] text-[var(--tone-success)]">
                    <Receipt className="h-6 w-6" strokeWidth={1.8} />
                  </div>
                  <div>
                    <p className="text-[15px] font-semibold text-[var(--tone-ink)]">
                      {payConfirmation.message}
                    </p>
                    <p className="tabular-nums mt-1 text-[13px] text-[var(--tone-ink-muted)]">
                      Receipt{' '}
                      <span className="font-mono-code font-semibold text-[var(--tone-accent)]">
                        {payConfirmation.receipt}
                      </span>{' '}
                      · {formatKES(payConfirmation.totalKES)} · {payConfirmation.count} lesson(s)
                      unlocked
                    </p>
                  </div>
                  {activeChild?.inviteCode && (
                    <div className="rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/50 p-3.5 text-[13px]">
                      <p className="text-[var(--tone-ink-subtle)]">Student sign-in details</p>
                      <p className="mt-1 font-mono-code font-semibold text-[var(--tone-ink)]">
                        {activeChild.inviteCode} / {activeChild.admissionNo}
                      </p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="h-11 w-full rounded-full bg-[var(--tone-pill-bg)] text-[14px] font-medium text-[var(--tone-pill-ink)]"
                  >
                    Done
                  </button>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Slide-over Attendance Verification Drawer */}
      <RecordDrawer
        open={Boolean(drawerAttendance)}
        onClose={() => setDrawerAttendance(null)}
        title={
          drawerAttendance
            ? state.sessions.find((s) => s.id === drawerAttendance.record.sessionId)?.title ||
              'Lesson session'
            : 'Attendance record'
        }
        subtitle={
          drawerAttendance
            ? `${drawerAttendance.childName} · ${
                state.classes.find((c) => c.id === drawerAttendance.record.classId)?.title || 'Lesson'
              }`
            : undefined
        }
        status={
          drawerAttendance
            ? (() => {
                const details = getAttendanceStatusDetails(
                  drawerAttendance.record,
                  state.overrides
                );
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
            : undefined
        }
        footerRight={
          <button
            type="button"
            onClick={() => setDrawerAttendance(null)}
            className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)]"
          >
            Close
          </button>
        }
      >
        {drawerAttendance &&
          (() => {
            const rec = drawerAttendance.record;
            const details = getAttendanceStatusDetails(rec, state.overrides);
            return (
              <>
                <DrawerSection title="Attendance verification">
                  <DrawerField label="Learner" value={drawerAttendance.childName} />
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

      {/* Slide-over M-Pesa Receipt Drawer */}
      <RecordDrawer
        open={Boolean(drawerReceipt)}
        onClose={() => setDrawerReceipt(null)}
        title={drawerReceipt?.payment.mpesaReceipt || 'M-Pesa receipt'}
        subtitle={
          drawerReceipt
            ? `${drawerReceipt.childName} · ${drawerReceipt.payment.classTitle}`
            : undefined
        }
        status={
          drawerReceipt ? (
            <StatusText
              tone={
                drawerReceipt.payment.status === 'confirmed'
                  ? 'success'
                  : drawerReceipt.payment.status === 'refunded'
                    ? 'neutral'
                    : 'warning'
              }
              label={drawerReceipt.payment.status.replace('_', ' ')}
              compact
            />
          ) : undefined
        }
        footerRight={
          <button
            type="button"
            onClick={() => setDrawerReceipt(null)}
            className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)]"
          >
            Close
          </button>
        }
      >
        {drawerReceipt && (
          <DrawerSection title="Payment summary">
            <DrawerField
              label="M-Pesa receipt"
              value={drawerReceipt.payment.mpesaReceipt}
              mono
              copyValue={drawerReceipt.payment.mpesaReceipt}
              highlight="accent"
            />
            <DrawerField label="Lesson" value={drawerReceipt.payment.classTitle} />
            <DrawerField label="Learner" value={drawerReceipt.childName} />
            <DrawerField
              label="Amount paid"
              value={formatKES(drawerReceipt.payment.amountKES)}
              highlight="success"
            />
            <DrawerField
              label="Date"
              value={formatDateShort(drawerReceipt.payment.createdAt)}
            />
            {drawerReceipt.payment.accessCode && (
              <DrawerField
                label="Access code"
                value={drawerReceipt.payment.accessCode}
                mono
                copyValue={drawerReceipt.payment.accessCode}
              />
            )}
          </DrawerSection>
        )}
      </RecordDrawer>

      {/* Slide-over School Class Detail Drawer */}
      <RecordDrawer
        open={Boolean(drawerClassId)}
        onClose={() => setDrawerClassId(null)}
        title={schoolClasses.find((c) => c.id === drawerClassId)?.title || 'Class'}
        subtitle={
          (() => {
            const cls = schoolClasses.find((c) => c.id === drawerClassId);
            return cls ? `${cls.subject} · ${cls.academicLevel || cls.programName}` : undefined;
          })()
        }
        avatarText={
          (() => {
            const cls = schoolClasses.find((c) => c.id === drawerClassId);
            return cls ? cls.subject.slice(0, 2).toUpperCase() : undefined;
          })()
        }
        footerRight={
          (() => {
            const cls = schoolClasses.find((c) => c.id === drawerClassId);
            if (!cls) return undefined;
            const focusedChild =
              focusedChildId !== 'all'
                ? linkedChildren.find((ch) => ch.id === focusedChildId) || null
                : null;
            const primaryChild = focusedChild || linkedChildren[0] || null;
            const childMatches = focusedChild
              ? [focusedChild]
              : linkedChildren.filter((ch) =>
                  ch.classLevel ? doesClassMatchLevel(cls, ch.classLevel) : false
                );
            const targetChild = childMatches[0] || primaryChild;
            const isPaid = targetChild
              ? resolveStudentLessonAccess({
                  studentId: targetChild.id,
                  classId: cls.id,
                  enrollments: state.enrollments,
                  payments: state.payments,
                }).isUnlocked
              : false;
            if (linkedChildren.length === 0) {
              return (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerClassId(null);
                    openEnrollModal(cls.academicLevel || cls.title);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Enroll child</span>
                </button>
              );
            }
            if (!isPaid && targetChild) {
              return (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerClassId(null);
                    openPayModalForChild(targetChild, cls.id);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  <span>Select &amp; pay</span>
                </button>
              );
            }
            return (
              <button
                type="button"
                onClick={() => setDrawerClassId(null)}
                className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)]"
              >
                Close
              </button>
            );
          })()
        }
      >
        {(() => {
          const cls = schoolClasses.find((c) => c.id === drawerClassId);
          if (!cls) return null;
          const teacher = state.profiles.find((p) => p.id === cls.teacherId);
          const focusedChild =
            focusedChildId !== 'all'
              ? linkedChildren.find((ch) => ch.id === focusedChildId) || null
              : null;
          const targetChild =
            focusedChild ||
            linkedChildren.find((ch) =>
              ch.classLevel ? doesClassMatchLevel(cls, ch.classLevel) : false
            ) ||
            linkedChildren[0] ||
            null;
          const drawerAccess = targetChild
            ? resolveStudentLessonAccess({
                studentId: targetChild.id,
                classId: cls.id,
                enrollments: state.enrollments,
                payments: state.payments,
              })
            : null;
          return (
            <>
              {targetChild && drawerAccess && (
                <DrawerSection title={`Access for ${targetChild.fullName}`}>
                  <DrawerField
                    label="Payment status"
                    value={
                      drawerAccess.badgeStatus === 'exempt'
                        ? 'Exempt · Unlocked'
                        : drawerAccess.isUnlocked
                          ? drawerAccess.paidByLabel
                            ? `Lesson paid · Unlocked (${drawerAccess.paidByLabel})`
                            : 'Lesson paid · Unlocked'
                          : 'Not paid · Locked'
                    }
                    highlight={drawerAccess.isUnlocked ? 'success' : 'warning'}
                  />
                  {drawerAccess.receipt && (
                    <DrawerField
                      label="M-Pesa receipt"
                      value={drawerAccess.receipt}
                      mono
                      copyValue={drawerAccess.receipt}
                    />
                  )}
                  {drawerAccess.accessCode && drawerAccess.isUnlocked && (
                    <DrawerField
                      label="Access code"
                      value={drawerAccess.accessCode}
                      mono
                      copyValue={drawerAccess.accessCode}
                      highlight="accent"
                    />
                  )}
                </DrawerSection>
              )}
              <DrawerSection title="Class details">
                <DrawerField label="Subject" value={cls.subject} />
                <DrawerField
                  label="Level"
                  value={cls.academicLevel || cls.cohort || cls.programName}
                />
                <DrawerField label="Period" value={cls.periodName} />
                <DrawerField
                  label="Teacher"
                  value={teacher?.fullName || 'Assigned teacher'}
                />
                <DrawerField
                  label="Schedule"
                  value={cls.scheduleSummary || 'Scheduled'}
                />
                {cls.inviteCode && (
                  <DrawerField
                    label="Invite code"
                    value={cls.inviteCode}
                    mono
                    copyValue={cls.inviteCode}
                  />
                )}
              </DrawerSection>
              <DrawerSection title="Fee structure">
                <DrawerField label="Full term" value={formatKES(cls.feeFullKES)} highlight="accent" />
                <DrawerField label="Monthly" value={formatKES(cls.feeMonthlyKES)} />
                <DrawerField label="Instalment" value={formatKES(cls.feeInstallmentKES)} />
                <DrawerField label="Per lesson" value={formatKES(cls.feePerSessionKES)} />
              </DrawerSection>
            </>
          );
        })()}
      </RecordDrawer>
    </div>
  );
};
