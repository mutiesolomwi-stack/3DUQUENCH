import {
  getAttendanceStatusDetails,
  getEffectiveAttendanceStatus,
  isCountedAsPresent,
  formatStatusLabel,
} from '../attendance/effectiveStatus';
import { formatDateShort, formatKES } from '../verification';
import type {
  AppState,
  AttendanceStatus,
  ClassCourse,
  Organization,
  Profile,
  UserRole,
} from '../../types/eduquench';

export type ReportTypeKey =
  | 'class_attendance'
  | 'student_attendance'
  | 'teacher_attendance'
  | 'payment_report'
  | 'payment_vs_attendance'
  | 'overrides_exceptions';

export interface ReportFilterState {
  orgId: string;
  programName: string;
  classId: string;
  teacherId: string;
  studentId: string;
  dateFrom: string;
  dateTo: string;
  attendanceStatus: AttendanceStatus | 'all';
}

export interface GeneratedReportDataset {
  type: ReportTypeKey;
  title: string;
  subtitle: string;
  periodLabel: string;
  headers: string[];
  rows: (string | number)[][];
  metaPairs: { label: string; value: string }[];
  canExport: boolean;
  emptyMessage: string;
}

export const REPORT_TYPE_META: {
  key: ReportTypeKey;
  label: string;
  description: string;
  financial?: boolean;
  staffOnly?: boolean;
}[] = [
  {
    key: 'class_attendance',
    label: 'Class attendance',
    description: 'Register per session with effective status and override trail.',
  },
  {
    key: 'student_attendance',
    label: 'Individual student',
    description: 'Per-learner sessions attended, missed, late, early, and excused.',
  },
  {
    key: 'teacher_attendance',
    label: 'Teacher attendance',
    description: 'Attendance performance across classes managed by a teacher.',
    staffOnly: true,
  },
  {
    key: 'payment_report',
    label: 'Payment report',
    description: 'Daraja-verified M-Pesa payments and balances only.',
    financial: true,
  },
  {
    key: 'payment_vs_attendance',
    label: 'Payment vs attendance',
    description: 'Relationship between verified fees paid and class attendance.',
    financial: true,
  },
  {
    key: 'overrides_exceptions',
    label: 'Overrides & exceptions',
    description: 'Manual status adjustments with original computed value and reason.',
    staffOnly: true,
  },
];

export function canRoleViewFinancialReports(role: UserRole | undefined): boolean {
  return role === 'system_admin' || role === 'school_admin' || role === 'teacher';
}

export function canRoleAccessReportType(
  role: UserRole | undefined,
  reportType: ReportTypeKey
): boolean {
  const meta = REPORT_TYPE_META.find((r) => r.key === reportType);
  if (!meta) return false;
  if (role === 'student' || role === 'parent') {
    return reportType === 'student_attendance' || reportType === 'class_attendance';
  }
  if (role === 'assistant') {
    return reportType === 'class_attendance' || reportType === 'student_attendance';
  }
  if (meta.financial && !canRoleViewFinancialReports(role)) return false;
  return true;
}

export function getAuthorizedOrganizations(
  state: AppState,
  activeRole: UserRole | undefined,
  activeOrgId: string
): Organization[] {
  if (activeRole === 'system_admin') return state.organizations;
  return state.organizations.filter((o) => o.id === activeOrgId);
}

export function getAuthorizedClasses(
  state: AppState,
  currentUser: Profile | null,
  activeRole: UserRole | undefined,
  orgId: string
): ClassCourse[] {
  const orgClasses = state.classes.filter((c) => !orgId || c.orgId === orgId);
  if (!currentUser || !activeRole) return [];
  if (activeRole === 'system_admin') return orgClasses;
  if (activeRole === 'school_admin') return orgClasses;
  if (activeRole === 'teacher') {
    return orgClasses.filter(
      (c) => c.teacherId === currentUser.id || (c.teacherIds || []).includes(currentUser.id)
    );
  }
  if (activeRole === 'assistant') {
    return orgClasses.filter(
      (c) =>
        c.assistantId === currentUser.id ||
        c.teacherId === currentUser.id ||
        (c.teacherIds || []).includes(currentUser.id)
    );
  }
  if (activeRole === 'student') {
    const enrolledIds = new Set(
      state.enrollments.filter((e) => e.studentId === currentUser.id).map((e) => e.classId)
    );
    return orgClasses.filter((c) => enrolledIds.has(c.id));
  }
  if (activeRole === 'parent') {
    const childIds = new Set(currentUser.linkedChildIds || []);
    const enrolledIds = new Set(
      state.enrollments.filter((e) => childIds.has(e.studentId)).map((e) => e.classId)
    );
    return orgClasses.filter((c) => enrolledIds.has(c.id));
  }
  return [];
}

function getAuthorizedStudentIds(
  state: AppState,
  currentUser: Profile | null,
  activeRole: UserRole | undefined,
  authorizedClassIds: Set<string>
): Set<string> {
  if (!currentUser || !activeRole) return new Set();
  if (activeRole === 'student') return new Set([currentUser.id]);
  if (activeRole === 'parent') return new Set(currentUser.linkedChildIds || []);
  const ids = new Set<string>();
  for (const enr of state.enrollments) {
    if (authorizedClassIds.has(enr.classId)) ids.add(enr.studentId);
  }
  for (const att of state.attendance) {
    if (authorizedClassIds.has(att.classId)) ids.add(att.studentId);
  }
  return ids;
}

function isWithinDateRange(isoDate: string, from: string, to: string): boolean {
  const ts = new Date(isoDate).getTime();
  if (Number.isNaN(ts)) return false;
  if (from) {
    const start = new Date(`${from}T00:00:00+03:00`).getTime();
    if (ts < start) return false;
  }
  if (to) {
    const end = new Date(`${to}T23:59:59+03:00`).getTime();
    if (ts > end) return false;
  }
  return true;
}

function formatPeriodLabel(filters: ReportFilterState): string {
  if (filters.dateFrom && filters.dateTo) {
    return `${filters.dateFrom} to ${filters.dateTo}`;
  }
  if (filters.dateFrom) return `From ${filters.dateFrom}`;
  if (filters.dateTo) return `Up to ${filters.dateTo}`;
  return 'Term 1, 2027 (All recorded dates)';
}

export function computeReportsOverviewMetrics(params: {
  state: AppState;
  currentUser: Profile | null;
  activeRole: UserRole | undefined;
  filters: ReportFilterState;
}) {
  const { state, currentUser, activeRole, filters } = params;
  const authClasses = getAuthorizedClasses(state, currentUser, activeRole, filters.orgId);
  const filteredClasses = authClasses.filter((c) => {
    if (filters.programName !== 'all' && c.programName !== filters.programName) return false;
    if (filters.classId !== 'all' && c.id !== filters.classId) return false;
    if (filters.teacherId !== 'all' && c.teacherId !== filters.teacherId && !(c.teacherIds || []).includes(filters.teacherId)) return false;
    return true;
  });
  const classIds = new Set(filteredClasses.map((c) => c.id));
  const studentIds = getAuthorizedStudentIds(state, currentUser, activeRole, classIds);

  const filteredSessions = state.sessions.filter(
    (s) =>
      classIds.has(s.classId) &&
      isWithinDateRange(s.startsAt, filters.dateFrom, filters.dateTo)
  );
  const sessionIds = new Set(filteredSessions.map((s) => s.id));

  const filteredAttendance = state.attendance.filter((r) => {
    if (!classIds.has(r.classId)) return false;
    if (!studentIds.has(r.studentId)) return false;
    if (filters.studentId !== 'all' && r.studentId !== filters.studentId) return false;
    if (sessionIds.size > 0 && !sessionIds.has(r.sessionId)) return false;
    const eff = getEffectiveAttendanceStatus(r, state.overrides);
    if (filters.attendanceStatus !== 'all' && eff !== filters.attendanceStatus) return false;
    return true;
  });

  const verifiedCount = filteredAttendance.filter((r) =>
    isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))
  ).length;
  const overallAttendancePct = filteredAttendance.length
    ? Math.round((verifiedCount / filteredAttendance.length) * 100)
    : 0;

  // Low attendance students (< 75% among learners with >= 1 record)
  const byStudent = new Map<string, { present: number; total: number }>();
  for (const r of filteredAttendance) {
    const prev = byStudent.get(r.studentId) || { present: 0, total: 0 };
    prev.total += 1;
    if (isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))) prev.present += 1;
    byStudent.set(r.studentId, prev);
  }
  let lowAttendanceStudents = 0;
  byStudent.forEach((stats) => {
    if (stats.total > 0 && (stats.present / stats.total) * 100 < 75) {
      lowAttendanceStudents += 1;
    }
  });

  // Confirmed Daraja payments only (never unverified SMS / pending / refunded)
  const confirmedPayments = state.payments.filter(
    (p) =>
      classIds.has(p.classId) &&
      studentIds.has(p.studentId) &&
      p.status === 'confirmed' &&
      (filters.studentId === 'all' || p.studentId === filters.studentId) &&
      isWithinDateRange(p.createdAt, filters.dateFrom, filters.dateTo)
  );
  const totalConfirmedKES = confirmedPayments.reduce((sum, p) => sum + p.amountKES, 0);

  return {
    totalStudents: filters.studentId !== 'all' ? (studentIds.has(filters.studentId) ? 1 : 0) : studentIds.size,
    totalClasses: filteredClasses.length,
    totalSessions: filteredSessions.length,
    overallAttendancePct,
    lowAttendanceStudents,
    totalConfirmedKES,
    canViewFinancials: canRoleViewFinancialReports(activeRole),
    authorizedClasses: authClasses,
    filteredClasses,
    authorizedStudentIds: studentIds,
  };
}

export function buildReportDataset(params: {
  reportType: ReportTypeKey;
  state: AppState;
  currentUser: Profile | null;
  activeRole: UserRole | undefined;
  filters: ReportFilterState;
}): GeneratedReportDataset {
  const { reportType, state, currentUser, activeRole, filters } = params;
  const overview = computeReportsOverviewMetrics({ state, currentUser, activeRole, filters });
  const classMap = new Map(state.classes.map((c) => [c.id, c]));
  const sessionMap = new Map(state.sessions.map((s) => [s.id, s]));
  const profileMap = new Map(state.profiles.map((p) => [p.id, p]));
  const classIds = new Set(overview.filteredClasses.map((c) => c.id));
  const studentIds = overview.authorizedStudentIds;
  const periodLabel = formatPeriodLabel(filters);
  const selectedClass = filters.classId !== 'all' ? classMap.get(filters.classId) : undefined;
  const selectedOrg =
    state.organizations.find((o) => o.id === filters.orgId) ?? state.organizations[0];

  const scopedAttendance = state.attendance.filter((r) => {
    if (!classIds.has(r.classId)) return false;
    if (!studentIds.has(r.studentId)) return false;
    if (filters.studentId !== 'all' && r.studentId !== filters.studentId) return false;
    const ses = sessionMap.get(r.sessionId);
    if (ses && !isWithinDateRange(ses.startsAt, filters.dateFrom, filters.dateTo)) return false;
    const eff = getEffectiveAttendanceStatus(r, state.overrides);
    if (filters.attendanceStatus !== 'all' && eff !== filters.attendanceStatus) return false;
    return true;
  });

  if (reportType === 'class_attendance') {
    const rows = scopedAttendance.map((r) => {
      const cls = classMap.get(r.classId);
      const ses = sessionMap.get(r.sessionId);
      const teacher = cls ? profileMap.get(cls.teacherId) : undefined;
      const info = getAttendanceStatusDetails(r, state.overrides);
      return [
        cls?.title || r.classId,
        cls?.programName || '—',
        teacher?.fullName || '—',
        ses ? formatDateShort(ses.startsAt) : '—',
        r.studentName,
        r.admissionNo,
        `${r.minutesPresent} min`,
        formatStatusLabel(info.originalStatus),
        formatStatusLabel(info.effectiveStatus),
        info.isOverridden ? info.latestReason || 'Overridden' : `Checks ${r.checksPassed}/${r.checksSent}`,
      ];
    });
    return {
      type: reportType,
      title: 'Class Attendance Report',
      subtitle: selectedClass
        ? `${selectedClass.title} · ${selectedClass.programName}`
        : `${selectedOrg?.name || 'Institution'} · All authorized classes`,
      periodLabel,
      headers: [
        'Class',
        'Programme',
        'Teacher',
        'Session Date',
        'Student',
        'Admission No',
        'Present',
        'Original Status',
        'Effective Status',
        'Notes',
      ],
      rows,
      metaPairs: [
        { label: 'Total Sessions', value: String(overview.totalSessions) },
        { label: 'Attendance Records', value: String(rows.length) },
        { label: 'Overall Rate', value: `${overview.overallAttendancePct}%` },
        { label: 'Low Attendance (<75%)', value: String(overview.lowAttendanceStudents) },
      ],
      canExport: true,
      emptyMessage: 'No attendance records match the selected class, student, status, or date range.',
    };
  }

  if (reportType === 'student_attendance') {
    const targetIds = Array.from(studentIds).filter(
      (sid) => filters.studentId === 'all' || sid === filters.studentId
    );
    const rows = targetIds
      .map((sid) => {
        const recs = scopedAttendance.filter((r) => r.studentId === sid);
        const prof = profileMap.get(sid);
        if (recs.length === 0 && !prof) return null;
        const attended = recs.filter((r) => {
          const eff = getEffectiveAttendanceStatus(r, state.overrides);
          return eff === 'verified_present' || eff === 'late' || eff === 'left_early' || eff === 'partial';
        }).length;
        const excused = recs.filter(
          (r) => getEffectiveAttendanceStatus(r, state.overrides) === 'excused'
        ).length;
        const missed = recs.filter(
          (r) => getEffectiveAttendanceStatus(r, state.overrides) === 'absent'
        ).length;
        const late = recs.filter((r) => r.lateMinutes > 0).length;
        const early = recs.filter((r) => r.leftEarlyMinutes > 0).length;
        const counted = recs.filter((r) =>
          isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))
        ).length;
        const pct = recs.length ? Math.round((counted / recs.length) * 100) : 0;
        const classLabel =
          recs.length > 0
            ? classMap.get(recs[0].classId)?.title || 'Multiple classes'
            : '—';
        return [
          prof?.fullName || recs[0]?.studentName || sid,
          prof?.admissionNo || recs[0]?.admissionNo || '—',
          classLabel,
          recs.length,
          attended,
          missed,
          late,
          early,
          excused,
          `${pct}%`,
        ];
      })
      .filter((row): row is (string | number)[] => row !== null);

    return {
      type: reportType,
      title: 'Individual Student Attendance Report',
      subtitle: `${selectedOrg?.name || 'Institution'} · Verified session summary`,
      periodLabel,
      headers: [
        'Student',
        'Admission No',
        'Class / Programme',
        'Total Sessions',
        'Attended',
        'Missed',
        'Late',
        'Left Early',
        'Excused',
        'Attendance %',
      ],
      rows,
      metaPairs: [
        { label: 'Students Covered', value: String(rows.length) },
        { label: 'Sessions Held', value: String(overview.totalSessions) },
        { label: 'Overall Attendance', value: `${overview.overallAttendancePct}%` },
        { label: 'Below 75%', value: String(overview.lowAttendanceStudents) },
      ],
      canExport: true,
      emptyMessage: 'No student attendance summaries are available for the selected filters.',
    };
  }

  if (reportType === 'teacher_attendance') {
    const teacherGroups = new Map<string, ClassCourse[]>();
    for (const cls of overview.filteredClasses) {
      const list = teacherGroups.get(cls.teacherId) || [];
      list.push(cls);
      teacherGroups.set(cls.teacherId, list);
    }
    const rows: (string | number)[][] = [];
    teacherGroups.forEach((classes, teacherId) => {
      const teacher = profileMap.get(teacherId);
      const tClassIds = new Set(classes.map((c) => c.id));
      const tSessions = state.sessions.filter(
        (s) =>
          tClassIds.has(s.classId) &&
          isWithinDateRange(s.startsAt, filters.dateFrom, filters.dateTo)
      );
      const tAtt = scopedAttendance.filter((r) => tClassIds.has(r.classId));
      const tVerified = tAtt.filter((r) =>
        isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))
      ).length;
      const pct = tAtt.length ? Math.round((tVerified / tAtt.length) * 100) : 0;
      const tOverrides = (state.overrides || []).filter((o) => tClassIds.has(o.classId)).length;
      rows.push([
        teacher?.fullName || teacherId,
        classes.map((c) => c.title).join('; '),
        classes.length,
        tSessions.length,
        tAtt.length,
        tVerified,
        tOverrides,
        `${pct}%`,
      ]);
    });
    return {
      type: reportType,
      title: 'Teacher Attendance Report',
      subtitle: `${selectedOrg?.name || 'Institution'} · Managed class performance`,
      periodLabel,
      headers: [
        'Teacher',
        'Managed Classes',
        'Classes',
        'Sessions',
        'Records',
        'Verified / Excused',
        'Overrides',
        'Attendance %',
      ],
      rows,
      metaPairs: [
        { label: 'Teachers', value: String(rows.length) },
        { label: 'Classes', value: String(overview.totalClasses) },
        { label: 'Total Sessions', value: String(overview.totalSessions) },
        { label: 'Overall Rate', value: `${overview.overallAttendancePct}%` },
      ],
      canExport: true,
      emptyMessage: 'No teacher-managed classes match the selected filters.',
    };
  }

  if (reportType === 'payment_report') {
    const confirmedPayments = state.payments.filter(
      (p) =>
        classIds.has(p.classId) &&
        studentIds.has(p.studentId) &&
        p.status === 'confirmed' &&
        (filters.studentId === 'all' || p.studentId === filters.studentId) &&
        isWithinDateRange(p.createdAt, filters.dateFrom, filters.dateTo)
    );
    const totalPaid = confirmedPayments.reduce((s, p) => s + p.amountKES, 0);
    const rows = confirmedPayments.map((p) => {
      const cls = classMap.get(p.classId);
      const expected = cls?.feeFullKES ?? p.amountKES;
      const balance = Math.max(0, expected - p.amountKES);
      return [
        p.studentName,
        cls?.title || p.classTitle,
        formatKES(expected),
        formatKES(p.amountKES),
        formatKES(balance),
        formatDateShort(p.createdAt),
        p.mpesaReceipt,
        'Confirmed (Daraja)',
      ];
    });
    return {
      type: reportType,
      title: 'Verified Payment Report',
      subtitle: `${selectedOrg?.name || 'Institution'} · Safaricom Daraja confirmed transactions only`,
      periodLabel,
      headers: [
        'Student',
        'Class / Programme',
        'Expected',
        'Verified Paid',
        'Balance',
        'Payment Date',
        'Reference',
        'Status',
      ],
      rows,
      metaPairs: [
        { label: 'Verified Payments', value: String(confirmedPayments.length) },
        { label: 'Total Verified Paid', value: formatKES(totalPaid) },
        { label: 'Source', value: 'Daraja API only' },
      ],
      canExport: canRoleViewFinancialReports(activeRole),
      emptyMessage:
        'No Daraja-confirmed payments match these filters. Unverified SMS messages are excluded.',
    };
  }

  if (reportType === 'payment_vs_attendance') {
    const rows: (string | number)[][] = [];
    for (const cls of overview.filteredClasses) {
      const enrollments = state.enrollments.filter(
        (e) =>
          e.classId === cls.id &&
          studentIds.has(e.studentId) &&
          (filters.studentId === 'all' || e.studentId === filters.studentId)
      );
      for (const enr of enrollments) {
        const verifiedPaid = state.payments
          .filter(
            (p) =>
              p.classId === cls.id &&
              p.studentId === enr.studentId &&
              p.status === 'confirmed'
          )
          .reduce((sum, p) => sum + p.amountKES, 0);
        const expected = enr.entitlementStatus === 'exempt' ? 0 : cls.feeFullKES;
        const balance = Math.max(0, expected - verifiedPaid);
        const att = scopedAttendance.filter(
          (r) => r.classId === cls.id && r.studentId === enr.studentId
        );
        const attended = att.filter((r) =>
          isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))
        ).length;
        const pct = att.length ? Math.round((attended / att.length) * 100) : 0;
        rows.push([
          enr.studentName,
          cls.title,
          formatKES(verifiedPaid),
          enr.entitlementStatus === 'exempt' ? 'Exempt' : formatKES(balance),
          attended,
          att.length,
          `${pct}%`,
        ]);
      }
    }
    return {
      type: reportType,
      title: 'Payment vs Attendance Report',
      subtitle: `${selectedOrg?.name || 'Institution'} · Verified payments compared with verified attendance`,
      periodLabel,
      headers: [
        'Student',
        'Class',
        'Verified Paid',
        'Outstanding Balance',
        'Sessions Attended',
        'Total Recorded',
        'Attendance %',
      ],
      rows,
      metaPairs: [
        { label: 'Enrolments', value: String(rows.length) },
        { label: 'Verified Fees', value: formatKES(overview.totalConfirmedKES) },
        { label: 'Overall Attendance', value: `${overview.overallAttendancePct}%` },
      ],
      canExport: canRoleViewFinancialReports(activeRole),
      emptyMessage: 'No student enrolment records match the selected filters.',
    };
  }

  // Overrides & Exceptions report
  const ovrRows = (state.overrides || [])
    .filter((o) => classIds.has(o.classId) && isWithinDateRange(o.createdAt, filters.dateFrom, filters.dateTo))
    .map((o) => [
      o.studentName,
      o.admissionNo,
      classMap.get(o.classId)?.title || o.classId,
      formatStatusLabel(o.computedStatus),
      formatStatusLabel(o.newStatus),
      o.reason,
      `${o.createdByName} (${o.createdByRole.replace('_', ' ')})`,
      formatDateShort(o.createdAt),
    ]);

  return {
    type: 'overrides_exceptions',
    title: 'Overrides & Exceptions Report',
    subtitle: `${selectedOrg?.name || 'Institution'} · Append-only manual adjustment log`,
    periodLabel,
    headers: [
      'Student',
      'Admission No',
      'Class',
      'Original Computed',
      'New Effective',
      'Reason',
      'Changed By',
      'Date',
    ],
    rows: ovrRows,
    metaPairs: [
      { label: 'Total Overrides', value: String(ovrRows.length) },
      { label: 'Audit Mode', value: 'Append-only' },
    ],
    canExport: true,
    emptyMessage: 'No attendance overrides recorded for the selected filters.',
  };
}
