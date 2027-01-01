import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Percent,
  Plus,
  Receipt,
  RefreshCw,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { EffectiveStatusBadge } from '../StatusBadge';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { DrawerField, DrawerSection, RecordDrawer } from '../ui/RecordDrawer';
import { StatusText } from '../ui/StatusText';
import { MetricCard } from '../admin/MetricCard';
import { StudentSwitcher } from '../parent/StudentSwitcher';
import { StudentOverviewCard } from '../parent/StudentOverviewCard';
import { LessonsFeesList } from '../parent/LessonsFeesList';
import { ParentSidePanel } from '../parent/ParentSidePanel';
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
  isStrictClassLevelMatch,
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
type ParentWorkspaceTab = 'overview' | 'catalog';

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
  const [workspaceTab, setWorkspaceTab] = useState<ParentWorkspaceTab>('overview');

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

  const getChildClasses = (child: Profile) => {
    const childOrg =
      state.organizations.find((o) =>
        child.roles.some((r) => r.orgId === o.id && r.role === 'student')
      ) || activeOrg;
    const childOrgId = childOrg?.id || activeOrgId;
    const childLevel = child.classLevel || '';
    const childOrgClasses = state.classes.filter(
      (c) => c.orgId === childOrgId && !c.archivedAt
    );
    const payments = state.payments.filter((p) => p.studentId === child.id);
    const childEnrollments = state.enrollments.filter((e) => e.studentId === child.id);
    const enrolledClassIds = new Set([
      ...childEnrollments.map((e) => e.classId),
      ...payments.filter((p) => p.status === 'confirmed').map((p) => p.classId),
    ]);
    return childLevel
      ? childOrgClasses.filter((c) => isStrictClassLevelMatch(c, childLevel))
      : childOrgClasses.filter((c) => enrolledClassIds.has(c.id));
  };

  const familyStats = useMemo(() => {
    const childIds = new Set(linkedChildren.map((c) => c.id));
    const allRecs = state.attendance.filter((r) => childIds.has(r.studentId));
    const verified = allRecs.filter((r) =>
      isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))
    ).length;
    const overallPct = allRecs.length ? Math.round((verified / allRecs.length) * 100) : 0;

    let paidLessons = 0;
    let unpaidLessons = 0;
    for (const child of linkedChildren) {
      const classes = getChildClasses(child);
      for (const cls of classes) {
        const access = resolveStudentLessonAccess({
          studentId: child.id,
          classId: cls.id,
          enrollments: state.enrollments,
          payments: state.payments,
        });
        if (access.isUnlocked) paidLessons += 1;
        else unpaidLessons += 1;
      }
    }

    return {
      learnerCount: linkedChildren.length,
      overallPct,
      paidLessons,
      unpaidLessons,
      totalSessions: allRecs.length,
    };
  }, [linkedChildren, state.attendance, state.classes, state.enrollments, state.overrides, state.payments]);

  // Real notifications scoped to this parent
  const parentNotifications = useMemo(() => {
    if (!currentUser) return [];
    return state.notifications.filter((n) => n.userId === currentUser.id);
  }, [currentUser, state.notifications]);

  // Side-panel aggregated data for active selection ("All learners" or single student)
  const scopedChildIds = useMemo(
    () => new Set(visibleChildren.map((c) => c.id)),
    [visibleChildren]
  );
  const scopedAttendance = useMemo(
    () =>
      state.attendance
        .filter((r) => scopedChildIds.has(r.studentId))
        .sort((a, b) => {
          const ta = new Date(
            a.joinedAt || state.sessions.find((s) => s.id === a.sessionId)?.startsAt || 0
          ).getTime();
          const tb = new Date(
            b.joinedAt || state.sessions.find((s) => s.id === b.sessionId)?.startsAt || 0
          ).getTime();
          return tb - ta;
        }),
    [scopedChildIds, state.attendance, state.sessions]
  );
  const scopedPayments = useMemo(
    () => state.payments.filter((p) => scopedChildIds.has(p.studentId)),
    [scopedChildIds, state.payments]
  );
  const scopedUnpaidCount = useMemo(() => {
    let total = 0;
    for (const child of visibleChildren) {
      const classes = getChildClasses(child);
      for (const cls of classes) {
        const unlocked = resolveStudentLessonAccess({
          studentId: child.id,
          classId: cls.id,
          enrollments: state.enrollments,
          payments: state.payments,
        }).isUnlocked;
        if (!unlocked) total += 1;
      }
    }
    return total;
  }, [visibleChildren, state.classes, state.enrollments, state.payments]);

  // Modal state for Enroll Student + Course Selection + Payment
  const [modalOpen, setModalOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<WizardStep>('enroll');

  // Step 1: Enroll form
  const [childFullName, setChildFullName] = useState('');
  const [childAdmNo, setChildAdmNo] = useState('');
  const [childClassLevel, setChildClassLevel] = useState<string>('Grade 9');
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

  // Slide-over inspection drawers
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
    const childLevel = child.classLevel || 'Grade 9';
    const orgClasses = state.classes.filter((c) => c.orgId === childOrgId && !c.archivedAt);
    const matched = orgClasses.filter((c) => isStrictClassLevelMatch(c, childLevel));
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
      isStrictClassLevelMatch(c, activeChild.classLevel)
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

  const primaryFocusedChild =
    focusedChildId !== 'all'
      ? linkedChildren.find((c) => c.id === focusedChildId) || linkedChildren[0]
      : linkedChildren[0];

  const resolveClassTarget = (cls: ClassCourse) => {
    const focusedChild =
      focusedChildId !== 'all'
        ? linkedChildren.find((ch) => ch.id === focusedChildId) || null
        : null;
    const primaryChild = focusedChild || linkedChildren[0] || null;
    const childMatches = focusedChild
      ? [focusedChild]
      : linkedChildren.filter((ch) =>
          ch.classLevel ? isStrictClassLevelMatch(cls, ch.classLevel) : false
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
              label={`Paid · ${targetChild.fullName.split(' ')[0]}`}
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
            <span>Pay</span>
          </button>
        );
      },
    },
  ];

  const activeScopeLabel =
    focusedChildId === 'all'
      ? linkedChildren.length === 1
        ? linkedChildren[0].fullName
        : 'All learners'
      : primaryFocusedChild?.fullName || 'Learner';

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[12.5px] font-medium text-[var(--tone-ink-subtle)]">
            {activeOrg?.name || 'Registered School'}
            <span aria-hidden="true"> · </span>
            Parent portal
          </p>
          <h1 className="font-greeting mt-1 text-[34px] leading-tight text-[var(--tone-ink)] sm:text-[40px]">
            Family dashboard
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[13px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-border-strong)] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[var(--tone-accent)] ${refreshing ? 'animate-spin' : ''}`}
              strokeWidth={1.8}
            />
            <span>{refreshing ? 'Refreshing…' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => openEnrollModal()}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--tone-accent)] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[var(--tone-accent-hover)]"
          >
            <UserPlus className="h-4 w-4" strokeWidth={1.85} />
            <span>Enroll student</span>
          </button>
        </div>
      </header>

      {/* 1. Top Metrics Row (4 Equal-Width Cards) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Registered learners"
          value={familyStats.learnerCount}
          statusTone="accent"
          detail={familyStats.learnerCount === 1 ? 'Linked learner' : 'Linked under your account'}
          icon={Users}
        />
        <MetricCard
          label="Overall attendance"
          value={`${familyStats.overallPct}%`}
          statusLabel={
            familyStats.totalSessions === 0
              ? 'No logs yet'
              : familyStats.overallPct >= 75
                ? 'On track'
                : 'Needs attention'
          }
          statusTone={
            familyStats.totalSessions === 0
              ? 'default'
              : familyStats.overallPct >= 75
                ? 'success'
                : 'warning'
          }
          detail={`${familyStats.totalSessions} verified`}
          icon={Percent}
        />
        <MetricCard
          label="Paid lessons"
          value={familyStats.paidLessons}
          statusLabel={familyStats.paidLessons > 0 ? 'Unlocked' : 'None yet'}
          statusTone={familyStats.paidLessons > 0 ? 'success' : 'default'}
          detail="Live class access"
          icon={CheckCircle2}
        />
        <MetricCard
          label="Outstanding / tracked"
          value={familyStats.unpaidLessons}
          statusLabel={familyStats.unpaidLessons > 0 ? 'Unpaid lessons' : 'All settled'}
          statusTone={familyStats.unpaidLessons > 0 ? 'warning' : 'success'}
          detail={`${familyStats.totalSessions} tracked sessions`}
          icon={Receipt}
          onClick={
            primaryFocusedChild && familyStats.unpaidLessons > 0
              ? () => openPayModalForChild(primaryFocusedChild)
              : undefined
          }
        />
      </div>

      {/* Empty State when no learners yet */}
      {linkedChildren.length === 0 ? (
        <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-6 py-14 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]">
            <UserPlus className="h-6 w-6" strokeWidth={1.7} />
          </div>
          <h2 className="mt-4 text-[20px] font-semibold text-[var(--tone-ink)]">
            Enroll your first student
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-[14px] leading-relaxed text-[var(--tone-ink-muted)]">
            Add your child&apos;s name, admission number, and class to generate their student login
            credentials automatically. Then pay via M-Pesa to unlock live lessons.
          </p>
          <button
            type="button"
            onClick={() => openEnrollModal()}
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
          >
            <Plus className="h-4 w-4" strokeWidth={2} />
            <span>Enroll student</span>
          </button>
        </section>
      ) : (
        <>
          {/* Section Tabs + Student Switcher Row */}
          <div className="flex flex-col gap-3 border-b border-[var(--tone-border)] pb-3 lg:flex-row lg:items-center lg:justify-between">
            <nav aria-label="Parent portal sections" className="flex items-center gap-1">
              {(
                [
                  ['overview', 'Overview', Activity],
                  ['catalog', 'School catalog', BookOpen],
                ] as const
              ).map(([id, label, Icon]) => {
                const active = workspaceTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setWorkspaceTab(id)}
                    className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-[13px] font-medium transition-colors ${
                      active
                        ? 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                        : 'text-[var(--tone-ink-muted)] hover:bg-[var(--tone-paper-muted)]/60 hover:text-[var(--tone-ink)]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            <StudentSwitcher
              students={linkedChildren}
              activeStudentId={focusedChildId}
              onSelect={(id) => {
                setFocusedChildId(id);
                setWorkspaceTab('overview');
              }}
            />
          </div>

          {/* 2. Overview — Clean Two-Column Layout */}
          {workspaceTab === 'overview' && (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left Column: Selected Student Overview + Lessons & Fees */}
              <div className="space-y-6 lg:col-span-7">
                {visibleChildren.map((child) => {
                  const childOrg =
                    state.organizations.find((o) =>
                      child.roles.some((r) => r.orgId === o.id && r.role === 'student')
                    ) || activeOrg;
                  const childLevel = child.classLevel || '';
                  const childBaseGrade =
                    getBaseClassLevel(childLevel) || childLevel || 'Class';
                  const childVisibleClasses = getChildClasses(child);
                  const childVisibleClassIds = new Set(
                    childVisibleClasses.map((c) => c.id)
                  );

                  const records = state.attendance
                    .filter((r) => r.studentId === child.id)
                    .sort((a, b) => {
                      const ta = new Date(
                        a.joinedAt ||
                          state.sessions.find((s) => s.id === a.sessionId)?.startsAt ||
                          0
                      ).getTime();
                      const tb = new Date(
                        b.joinedAt ||
                          state.sessions.find((s) => s.id === b.sessionId)?.startsAt ||
                          0
                      ).getTime();
                      return tb - ta;
                    });
                  const effectiveStatuses = records.map((r) =>
                    getEffectiveAttendanceStatus(r, state.overrides)
                  );
                  const verified = effectiveStatuses.filter((st) =>
                    isCountedAsPresent(st)
                  ).length;
                  const lateCount = effectiveStatuses.filter((st) => st === 'late').length;
                  const excusedCount = effectiveStatuses.filter(
                    (st) => st === 'excused'
                  ).length;
                  const missedCount = effectiveStatuses.filter((st) =>
                    ['absent', 'left_early', 'insufficient_checks'].includes(st)
                  ).length;
                  const pct = records.length
                    ? Math.round((verified / records.length) * 100)
                    : 0;

                  const paidCount = childVisibleClasses.filter((cls) =>
                    resolveStudentLessonAccess({
                      studentId: child.id,
                      classId: cls.id,
                      enrollments: state.enrollments,
                      payments: state.payments,
                    }).isUnlocked
                  ).length;
                  const unpaidCount = Math.max(0, childVisibleClasses.length - paidCount);

                  const liveOrNextSession =
                    state.sessions
                      .filter(
                        (s) =>
                          childVisibleClassIds.has(s.classId) &&
                          isUpcomingOrLiveSession(s)
                      )
                      .sort((a, b) => {
                        if (a.windowOpen !== b.windowOpen) return a.windowOpen ? -1 : 1;
                        return (
                          new Date(a.startsAt).getTime() -
                          new Date(b.startsAt).getTime()
                        );
                      })[0] || null;
                  const liveOrNextClass = liveOrNextSession
                    ? childVisibleClasses.find((c) => c.id === liveOrNextSession.classId)
                    : undefined;

                  return (
                    <div key={child.id} className="space-y-4">
                      <StudentOverviewCard
                        student={child}
                        schoolName={childOrg?.name || 'School'}
                        attendancePct={pct}
                        verifiedCount={verified}
                        totalSessions={records.length}
                        lateCount={lateCount}
                        missedCount={missedCount}
                        excusedCount={excusedCount}
                        unpaidCount={unpaidCount}
                        liveOrNextSession={liveOrNextSession}
                        liveOrNextClass={liveOrNextClass}
                        copiedKey={copiedKey}
                        onCopyCredentials={handleCopy}
                        onManagePayments={() => openPayModalForChild(child)}
                      />

                      <LessonsFeesList
                        studentId={child.id}
                        gradeLabel={childBaseGrade}
                        schoolName={childOrg?.name || 'the school'}
                        classes={childVisibleClasses}
                        attendance={records}
                        overrides={state.overrides}
                        enrollments={state.enrollments}
                        payments={state.payments}
                        onPayClass={(classId) => openPayModalForChild(child, classId)}
                        onInspectClass={(classId) => setDrawerClassId(classId)}
                        onBrowseAll={() => setWorkspaceTab('catalog')}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Right Column: Summary, Receipts, Alerts & Quick Actions */}
              <div className="lg:col-span-5">
                <ParentSidePanel
                  studentName={activeScopeLabel}
                  records={scopedAttendance}
                  payments={scopedPayments}
                  notifications={parentNotifications}
                  classes={state.classes}
                  sessions={state.sessions}
                  overrides={state.overrides}
                  unpaidCount={scopedUnpaidCount}
                  refreshing={refreshing}
                  onSelectAttendance={(record) => {
                    const childName =
                      linkedChildren.find((c) => c.id === record.studentId)?.fullName ||
                      activeScopeLabel;
                    setDrawerAttendance({ record, childName });
                  }}
                  onSelectReceipt={(payment) => {
                    const childName =
                      linkedChildren.find((c) => c.id === payment.studentId)?.fullName ||
                      activeScopeLabel;
                    setDrawerReceipt({ payment, childName });
                  }}
                  onEnrollStudent={() => openEnrollModal()}
                  onPayFees={() => {
                    if (primaryFocusedChild) openPayModalForChild(primaryFocusedChild);
                  }}
                  onRefresh={() => void handleRefresh()}
                  onOpenCatalog={() => setWorkspaceTab('catalog')}
                />
              </div>
            </div>
          )}

          {/* School Catalog Tab */}
          {workspaceTab === 'catalog' && (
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
          )}
        </>
      )}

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
              className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-6 shadow-xl"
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
                  className="rounded-lg p-1.5 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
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
                      className="h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-base text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none sm:text-[14px]"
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
                        className="font-mono-code h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-base text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none sm:text-[14px]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Class / stream
                      </label>
                      <select
                        value={childClassLevel}
                        onChange={(e) => setChildClassLevel(e.target.value)}
                        className="h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-base text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none sm:text-[14px]"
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
                      className="h-10 rounded-lg border border-[var(--tone-border)] px-4 text-[13px] font-medium text-[var(--tone-ink)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={enrollBusy}
                      className="h-10 rounded-lg bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                    >
                      {enrollBusy ? 'Creating account…' : 'Create student & choose courses'}
                    </button>
                  </div>
                </form>
              )}

              {wizardStep === 'courses' && activeChild && (
                <form onSubmit={handlePaySubmit} className="mt-5 space-y-4">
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
                          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3 text-[12px] font-medium text-[var(--tone-ink)]"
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

                  <div>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        {showAllSchoolClassesInWizard || gradeMatchedCoursesForWizard.length === 0
                          ? `All classes offered by ${activeOrg?.name || 'school'}`
                          : `Lessons for ${activeChild.classLevel} only`}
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
                                      ? ` · Paid & unlocked${access.paidByLabel ? ` (${access.paidByLabel})` : ''}`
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
                      className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-base text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none sm:text-[14px]"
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
                        className="h-10 rounded-lg border border-[var(--tone-border)] px-4 text-[13px] font-medium text-[var(--tone-ink)]"
                      >
                        Pay later
                      </button>
                      <button
                        type="submit"
                        disabled={payBusy || selectedClassIds.length === 0}
                        className="h-10 rounded-lg bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-50"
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
                    className="h-10 w-full rounded-lg bg-[var(--tone-pill-bg)] text-[13.5px] font-medium text-[var(--tone-pill-ink)]"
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
                state.classes.find((c) => c.id === drawerAttendance.record.classId)?.title ||
                'Lesson'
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
        subtitle={(() => {
          const cls = schoolClasses.find((c) => c.id === drawerClassId);
          return cls ? `${cls.subject} · ${cls.academicLevel || cls.programName}` : undefined;
        })()}
        avatarText={(() => {
          const cls = schoolClasses.find((c) => c.id === drawerClassId);
          return cls ? cls.subject.slice(0, 2).toUpperCase() : undefined;
        })()}
        footerRight={(() => {
          const cls = schoolClasses.find((c) => c.id === drawerClassId);
          if (!cls) return undefined;
          const { targetChild, isPaidForTarget } = resolveClassTarget(cls);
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
          if (!isPaidForTarget && targetChild) {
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
                <span>Pay with M-Pesa</span>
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
        })()}
      >
        {(() => {
          const cls = schoolClasses.find((c) => c.id === drawerClassId);
          if (!cls) return null;
          const teacher = state.profiles.find((p) => p.id === cls.teacherId);
          const { targetChild, access: drawerAccess } = resolveClassTarget(cls);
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
                            ? `Paid · Unlocked (${drawerAccess.paidByLabel})`
                            : 'Paid · Unlocked'
                          : 'Unpaid · Locked'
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
                <DrawerField
                  label="Full term"
                  value={formatKES(cls.feeFullKES)}
                  highlight="accent"
                />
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
