import { isSupabaseConfigured, supabase } from '../supabase';
import { getTodayEatDate, isoToEatDate } from '../eatTime';
import {
  getAttendanceStatusDetails,
  getEffectiveAttendanceStatus,
  isCountedAsPresent,
} from '../attendance/effectiveStatus';
import { subscribeToLiveSession } from '../attendance/liveChannel';
import type {
  AttendanceEvent,
  AttendanceOverride,
  AttendanceRecord,
  AttendanceStatus,
  ClassCourse,
  ClassSession,
  Enrollment,
  PaymentRecord,
  RandomChallenge,
  UserRole,
} from '../../types/eduquench';

export type PaymentBadgeState =
  | 'paid'
  | 'partial'
  | 'exempt'
  | 'pending'
  | 'expired'
  | 'approval_pending'
  | 'rejected';

export type LiveRosterStatus =
  | 'present'
  | 'late'
  | 'absent'
  | 'joined'
  | 'missed_check'
  | 'pending_review'
  | 'excused'
  | 'left_early'
  | 'partial';

export interface LiveRosterRow {
  enrollmentId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  attendanceRecord: AttendanceRecord | null;
  liveStatus: LiveRosterStatus;
  effectiveStatus: AttendanceStatus;
  originalStatus: AttendanceStatus;
  isOverridden: boolean;
  overrideReason: string | null;
  joinedAt?: string;
  minutesPresent: number;
  codeSubmitted: boolean;
  checksPassed: number;
  checksSent: number;
  missedCheck: boolean;
  deviceMatched: boolean;
}

/**
 * Determines whether a session falls on today's calendar date in East Africa Time.
 */
export function isSessionTodayEat(isoTimestamp: string): boolean {
  return isoToEatDate(isoTimestamp) === getTodayEatDate();
}

/**
 * Returns true if the session is live, has an open window, or is scheduled in the future
 * (or later today in EAT).
 */
export function isUpcomingOrLiveSession(session: ClassSession): boolean {
  if (session.status === 'cancelled') return false;
  if (session.windowOpen || session.status === 'live') return true;
  if (session.status === 'scheduled') return true;
  if (session.status === 'rescheduled') return true;
  return new Date(session.endsAt).getTime() >= Date.now() && isSessionTodayEat(session.startsAt);
}

/**
 * Computes the student-facing payment badge state from an enrollment record.
 */
export function computeStudentPaymentStatus(enrollment?: Enrollment): PaymentBadgeState {
  if (!enrollment) return 'pending';
  if (enrollment.status === 'pending') return 'approval_pending';
  if (enrollment.status === 'rejected') return 'rejected';

  const now = Date.now();
  const isExpired =
    Boolean(enrollment.entitlementExpiresAt) &&
    new Date(enrollment.entitlementExpiresAt!).getTime() < now;

  if (enrollment.entitlementStatus === 'exempt') return 'exempt';
  if (enrollment.entitlementStatus === 'paid') return isExpired ? 'expired' : 'paid';
  if (enrollment.entitlementStatus === 'partial') return isExpired ? 'expired' : 'partial';
  return 'pending';
}

/**
 * Returns true only when the enrollment is approved and has an active, non-expired entitlement.
 */
export function hasActiveClassAccess(enrollment?: Enrollment): boolean {
  const status = computeStudentPaymentStatus(enrollment);
  return status === 'paid' || status === 'partial' || status === 'exempt';
}

/**
 * Returns true when a payment record represents a confirmed, non-expired fee payment.
 */
export function isConfirmedActivePayment(payment?: PaymentRecord): boolean {
  if (!payment || payment.status !== 'confirmed') return false;
  if (payment.expiresAt && new Date(payment.expiresAt).getTime() < Date.now()) {
    return false;
  }
  return true;
}

const ENROLLMENT_UNLOCK_RANK: Record<Enrollment['entitlementStatus'], number> = {
  paid: 4,
  exempt: 3,
  partial: 2,
  late_pending: 1,
  unpaid: 0,
};

/**
 * Resolves the authoritative lesson access state for a student + class pair
 * across BOTH `enrollments` and confirmed `payments`, so paying from either
 * the Parent or Student account immediately displays "Lesson paid" on the
 * Parent dashboard and unlocks the lesson on the Student dashboard.
 */
export function resolveStudentLessonAccess(params: {
  studentId: string;
  classId: string;
  enrollments: Enrollment[];
  payments: PaymentRecord[];
}): {
  enrollment?: Enrollment;
  effectiveEnrollment?: Enrollment;
  payment?: PaymentRecord;
  badgeStatus: PaymentBadgeState;
  isPaid: boolean;
  isUnlocked: boolean;
  receipt?: string;
  accessCode?: string;
  paidByLabel?: string;
} {
  const { studentId, classId, enrollments, payments } = params;

  const matchingEnrollments = enrollments
    .filter((e) => e.studentId === studentId && e.classId === classId)
    .sort((a, b) => {
      const rankDiff =
        (ENROLLMENT_UNLOCK_RANK[b.entitlementStatus] ?? 0) -
        (ENROLLMENT_UNLOCK_RANK[a.entitlementStatus] ?? 0);
      if (rankDiff !== 0) return rankDiff;
      const statusA = a.status === 'approved' ? 1 : 0;
      const statusB = b.status === 'approved' ? 1 : 0;
      return statusB - statusA;
    });
  const enrollment = matchingEnrollments[0];

  const matchingPayments = payments
    .filter((p) => p.studentId === studentId && p.classId === classId && p.status === 'confirmed')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const latestPayment = matchingPayments[0];
  const activePayment = matchingPayments.find((p) => isConfirmedActivePayment(p));

  const enrStatus = computeStudentPaymentStatus(enrollment);
  const enrUnlocked = enrStatus === 'paid' || enrStatus === 'partial' || enrStatus === 'exempt';

  if (enrUnlocked) {
    return {
      enrollment,
      effectiveEnrollment: enrollment,
      payment: activePayment || latestPayment,
      badgeStatus: enrStatus,
      isPaid: true,
      isUnlocked: true,
      receipt: (activePayment || latestPayment)?.mpesaReceipt,
      accessCode: enrollment?.accessCode || (activePayment || latestPayment)?.accessCode,
      paidByLabel: (activePayment || latestPayment)
        ? (activePayment || latestPayment)!.paidForOther
          ? 'Paid by parent'
          : 'Paid by student'
        : undefined,
    };
  }

  if (activePayment) {
    const isPartial =
      (activePayment.planType === 'installment' || activePayment.planType === 'monthly') &&
      Boolean(activePayment.expiresAt);
    const syntheticEnrollment: Enrollment = enrollment
      ? {
          ...enrollment,
          status: 'approved',
          entitlementStatus: isPartial ? 'partial' : 'paid',
          entitlementExpiresAt: activePayment.expiresAt,
          accessCode: enrollment.accessCode || activePayment.accessCode,
        }
      : {
          id: `enr-linked-${activePayment.id}`,
          orgId: activePayment.orgId,
          classId,
          studentId,
          studentName: activePayment.studentName || 'Student',
          admissionNo: '',
          status: 'approved',
          requestedAt: activePayment.createdAt,
          entitlementStatus: isPartial ? 'partial' : 'paid',
          entitlementExpiresAt: activePayment.expiresAt,
          accessCode: activePayment.accessCode,
        };
    return {
      enrollment,
      effectiveEnrollment: syntheticEnrollment,
      payment: activePayment,
      badgeStatus: isPartial ? 'partial' : 'paid',
      isPaid: true,
      isUnlocked: true,
      receipt: activePayment.mpesaReceipt,
      accessCode: syntheticEnrollment.accessCode,
      paidByLabel: activePayment.paidForOther ? 'Paid by parent' : 'Paid by student',
    };
  }

  return {
    enrollment,
    effectiveEnrollment: enrollment,
    payment: latestPayment,
    badgeStatus: enrStatus,
    isPaid: false,
    isUnlocked: false,
    receipt: latestPayment?.mpesaReceipt,
    accessCode: enrollment?.accessCode,
  };
}

/**
 * Role-scoped class list helper:
 * - Teachers see ONLY classes assigned to them.
 * - Assistants see classes where they are the assigned assistant.
 * - School Admins & System Admins see all classes in the active school.
 */
export function filterClassesForRole(
  classes: ClassCourse[],
  userId: string | undefined,
  role: UserRole | undefined,
  activeOrgId: string
): ClassCourse[] {
  const orgClasses = classes.filter((c) => c.orgId === activeOrgId && !c.archivedAt);
  if (!userId || !role) return [];
  if (role === 'system_admin') return classes.filter((c) => !c.archivedAt);
  if (role === 'school_admin') return orgClasses;
  if (role === 'teacher') {
    return orgClasses.filter(
      (c) => c.teacherId === userId || (c.teacherIds || []).includes(userId)
    );
  }
  if (role === 'assistant') {
    return orgClasses.filter(
      (c) =>
        c.assistantId === userId ||
        c.teacherId === userId ||
        (c.teacherIds || []).includes(userId)
    );
  }
  return [];
}

/**
 * Builds the real-time live roster combining ALL approved enrolled students for a class
 * with their live attendance record, session events, random challenges, and overrides.
 */
export function buildLiveRosterRows(params: {
  session: ClassSession;
  enrollments: Enrollment[];
  attendance: AttendanceRecord[];
  overrides: AttendanceOverride[];
  attendanceEvents: AttendanceEvent[];
  challenges: RandomChallenge[];
}): LiveRosterRow[] {
  const { session, enrollments, attendance, overrides, attendanceEvents, challenges } = params;

  const classEnrollments = enrollments.filter(
    (e) => e.classId === session.classId && e.status === 'approved'
  );
  const sessionRecords = attendance.filter((r) => r.sessionId === session.id);
  const sessionEvents = attendanceEvents.filter((e) => e.sessionId === session.id);
  const sessionChallenges = challenges.filter((c) => c.sessionId === session.id);

  // Also include any student who has an attendance record for this session even if seed enrollment is missing
  const seenStudentIds = new Set<string>();
  const baseRows: { enrollmentId: string; studentId: string; studentName: string; admissionNo: string }[] = [];

  for (const enr of classEnrollments) {
    if (seenStudentIds.has(enr.studentId)) continue;
    seenStudentIds.add(enr.studentId);
    baseRows.push({
      enrollmentId: enr.id,
      studentId: enr.studentId,
      studentName: enr.studentName,
      admissionNo: enr.admissionNo,
    });
  }

  for (const rec of sessionRecords) {
    if (seenStudentIds.has(rec.studentId)) continue;
    seenStudentIds.add(rec.studentId);
    baseRows.push({
      enrollmentId: `enr-implicit-${rec.studentId}`,
      studentId: rec.studentId,
      studentName: rec.studentName,
      admissionNo: rec.admissionNo,
    });
  }

  const rows: LiveRosterRow[] = baseRows.map((student) => {
    const rec = sessionRecords.find((r) => r.studentId === student.studentId) ?? null;
    const studentEvents = sessionEvents.filter((e) => e.studentId === student.studentId);
    const hasJoinEvent = studentEvents.some((e) => e.eventType === 'join' && e.success);
    const hasCodeEvent = studentEvents.some((e) => e.eventType === 'code_submitted' && e.success);
    const hasMissedEvent = studentEvents.some((e) => e.eventType === 'challenge_missed');
    const answeredChallenges = sessionChallenges.filter((c) =>
      c.answeredByStudentIds.includes(student.studentId)
    ).length;
    const missedChallenges = sessionChallenges.filter((c) =>
      c.missedByStudentIds?.includes(student.studentId)
    ).length;

    const codeSubmitted = Boolean(rec?.codeVerified || hasCodeEvent);
    const checksSent = Math.max(rec?.checksSent ?? 0, sessionChallenges.length, session.checksSent);
    const checksPassed = Math.max(rec?.checksPassed ?? 0, answeredChallenges);
    const missedCheck = Boolean(hasMissedEvent || missedChallenges > 0);
    const deviceMatched = Boolean(rec?.deviceMatched);

    if (!rec) {
      return {
        ...student,
        attendanceRecord: null,
        liveStatus: hasJoinEvent ? 'joined' : 'absent',
        effectiveStatus: 'absent',
        originalStatus: 'absent',
        isOverridden: false,
        overrideReason: null,
        joinedAt: hasJoinEvent
          ? studentEvents.find((e) => e.eventType === 'join' && e.success)?.createdAt
          : undefined,
        minutesPresent: 0,
        codeSubmitted,
        checksPassed,
        checksSent,
        missedCheck,
        deviceMatched,
      };
    }

    const details = getAttendanceStatusDetails(rec, overrides);
    let liveStatus: LiveRosterStatus = 'absent';

    if (details.isOverridden) {
      if (details.effectiveStatus === 'verified_present') liveStatus = 'present';
      else if (details.effectiveStatus === 'excused') liveStatus = 'excused';
      else if (details.effectiveStatus === 'late') liveStatus = 'late';
      else if (details.effectiveStatus === 'left_early') liveStatus = 'left_early';
      else if (details.effectiveStatus === 'partial') liveStatus = 'partial';
      else if (details.effectiveStatus === 'pending_review') liveStatus = 'pending_review';
      else liveStatus = 'absent';
    } else if (missedCheck && details.effectiveStatus !== 'verified_present') {
      liveStatus = 'missed_check';
    } else if (details.effectiveStatus === 'verified_present') {
      liveStatus = 'present';
    } else if (details.effectiveStatus === 'late') {
      liveStatus = 'late';
    } else if (details.effectiveStatus === 'excused') {
      liveStatus = 'excused';
    } else if (details.effectiveStatus === 'left_early') {
      liveStatus = 'left_early';
    } else if (details.effectiveStatus === 'partial') {
      liveStatus = 'partial';
    } else if (details.effectiveStatus === 'pending_review') {
      liveStatus = 'pending_review';
    } else if (rec.joinedAt || hasJoinEvent) {
      liveStatus = 'joined';
    } else {
      liveStatus = 'absent';
    }

    return {
      ...student,
      attendanceRecord: rec,
      liveStatus,
      effectiveStatus: details.effectiveStatus,
      originalStatus: details.originalStatus,
      isOverridden: details.isOverridden,
      overrideReason: details.latestReason,
      joinedAt: rec.joinedAt,
      minutesPresent: rec.minutesPresent,
      codeSubmitted,
      checksPassed,
      checksSent,
      missedCheck,
      deviceMatched,
    };
  });

  // Sort: present/late/joined/missed first, absent last, alphabetical tiebreak
  const rank: Record<LiveRosterStatus, number> = {
    missed_check: 0,
    pending_review: 1,
    joined: 2,
    late: 3,
    present: 4,
    partial: 5,
    left_early: 6,
    excused: 7,
    absent: 8,
  };
  return rows.sort(
    (a, b) => rank[a.liveStatus] - rank[b.liveStatus] || a.studentName.localeCompare(b.studentName)
  );
}

/**
 * Computes summary metrics for a live session roster.
 */
export function computeSessionSummary(rows: LiveRosterRow[]) {
  const totalEnrolled = rows.length;
  const presentCount = rows.filter(
    (r) =>
      isCountedAsPresent(r.effectiveStatus) ||
      r.liveStatus === 'present' ||
      r.liveStatus === 'joined' ||
      r.liveStatus === 'late' ||
      r.liveStatus === 'excused'
  ).length;
  const verifiedCount = rows.filter((r) => r.liveStatus === 'present' || r.liveStatus === 'excused').length;
  const codeSubmittedCount = rows.filter((r) => r.codeSubmitted).length;
  const missedCheckCount = rows.filter((r) => r.missedCheck).length;
  const attendanceRate = totalEnrolled > 0 ? Math.round((presentCount / totalEnrolled) * 100) : 0;

  return {
    totalEnrolled,
    presentCount,
    verifiedCount,
    codeSubmittedCount,
    missedCheckCount,
    attendanceRate,
  };
}

/**
 * Helper to fetch live session records directly from Supabase (when configured with UUIDs)
 * respecting active RLS policies and org_id multi-tenancy.
 */
export async function fetchSupabaseSessionAttendance(sessionId: string) {
  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!isSupabaseConfigured() || !supabase || !uuidPattern.test(sessionId)) {
    return null;
  }
  const { data, error } = await supabase
    .from('effective_attendance_records')
    .select('*')
    .eq('session_id', sessionId);
  if (error || !data) return null;
  return data;
}

/**
 * Subscribes to live session updates across BOTH Supabase Realtime Postgres Changes
 * (for live database sync) and the idempotent Broadcast channel (for cross-tab speed).
 */
export function subscribeToDashboardRealtime(
  sessionId: string,
  onRefresh: () => void
): () => void {
  const unsubscribeBroadcast = subscribeToLiveSession(sessionId, () => {
    onRefresh();
  });

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let dbChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;

  if (supabase && isSupabaseConfigured() && uuidPattern.test(sessionId)) {
    dbChannel = supabase
      .channel(`dashboard-live:${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'attendance_records',
          filter: `session_id=eq.${sessionId}`,
        },
        () => onRefresh()
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'overrides',
          filter: `session_id=eq.${sessionId}`,
        },
        () => onRefresh()
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sessions',
          filter: `id=eq.${sessionId}`,
        },
        () => onRefresh()
      )
      .subscribe();
  }

  return () => {
    unsubscribeBroadcast();
    if (dbChannel && supabase) {
      void supabase.removeChannel(dbChannel);
    }
  };
}

/**
 * Helper to fetch effective status for student attendance history safely.
 */
export function resolveStudentEffectiveStatus(
  record: AttendanceRecord,
  overrides: AttendanceOverride[]
) {
  return getEffectiveAttendanceStatus(record, overrides);
}
