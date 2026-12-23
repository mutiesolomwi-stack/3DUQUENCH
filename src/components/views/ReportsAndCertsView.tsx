import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  FilterX,
  PenLine,
  Printer,
  RotateCcw,
  Users,
  Wallet,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEduquench } from '../../store/useEduquenchStore';
import { SummaryStatCard } from '../dashboard/SummaryStatCard';
import { OverrideDialog } from '../attendance/OverrideDialog';
import {
  REPORT_TYPE_META,
  buildReportDataset,
  canRoleAccessReportType,
  computeReportsOverviewMetrics,
  getAuthorizedOrganizations,
  type ReportFilterState,
  type ReportTypeKey,
} from '../../lib/reports/reportEngine';
import {
  buildReportFilename,
  downloadSafeCsv,
  downloadSchoolPdf,
} from '../../lib/reports/exportUtils';
import { getEffectiveAttendanceStatus } from '../../lib/attendance/effectiveStatus';
import { formatDateShort, formatEAT, formatKES } from '../../lib/verification';
import type { AttendanceRecord, AttendanceStatus } from '../../types/eduquench';

interface ReportsAndCertsViewProps {
  onVerifyCert: (code: string) => void;
}

const STATUS_FILTER_OPTIONS: { value: AttendanceStatus | 'all'; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'verified_present', label: 'Verified present' },
  { value: 'late', label: 'Late' },
  { value: 'left_early', label: 'Left early' },
  { value: 'partial', label: 'Partial' },
  { value: 'excused', label: 'Excused' },
  { value: 'pending_review', label: 'Pending review' },
  { value: 'absent', label: 'Absent' },
];

export const ReportsAndCertsView: React.FC<ReportsAndCertsViewProps> = ({ onVerifyCert }) => {
  const {
    state,
    session,
    currentUser,
    overrideAttendance,
    issueCertificate,
    revokeCertificate,
    recordReportExport,
  } = useEduquench();

  const activeRole = session?.activeRole || 'student';
  const activeOrgId = session?.activeOrgId || 'org-1';

  const authorizedOrgs = useMemo(
    () => getAuthorizedOrganizations(state, activeRole, activeOrgId),
    [activeOrgId, activeRole, state]
  );

  const allowedReports = useMemo(
    () => REPORT_TYPE_META.filter((meta) => canRoleAccessReportType(activeRole, meta.key)),
    [activeRole]
  );

  const [activeReport, setActiveReport] = useState<ReportTypeKey>('class_attendance');
  const [filters, setFilters] = useState<ReportFilterState>({
    orgId: authorizedOrgs[0]?.id || activeOrgId,
    programName: 'all',
    classId: 'all',
    teacherId: 'all',
    studentId: 'all',
    dateFrom: '',
    dateTo: '',
    attendanceStatus: 'all',
  });

  const effectiveReportType: ReportTypeKey = canRoleAccessReportType(activeRole, activeReport)
    ? activeReport
    : allowedReports[0]?.key || 'class_attendance';

  const [exportNotice, setExportNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState('usr-student-1');
  const [certMsg, setCertMsg] = useState('');
  const [overrideTarget, setOverrideTarget] = useState<AttendanceRecord | null>(null);
  const [overrideNotice, setOverrideNotice] = useState('');

  const canIssueCert =
    activeRole === 'school_admin' ||
    activeRole === 'system_admin' ||
    activeRole === 'teacher';
  const canOverride = canIssueCert;

  const overview = useMemo(
    () =>
      computeReportsOverviewMetrics({
        state,
        currentUser,
        activeRole,
        filters,
      }),
    [activeRole, currentUser, filters, state]
  );

  const dataset = useMemo(
    () =>
      buildReportDataset({
        reportType: effectiveReportType,
        state,
        currentUser,
        activeRole,
        filters,
      }),
    [activeRole, currentUser, effectiveReportType, filters, state]
  );

  const uniquePrograms = useMemo(
    () => Array.from(new Set(overview.authorizedClasses.map((c) => c.programName))).filter(Boolean),
    [overview.authorizedClasses]
  );

  const teachers = useMemo(
    () =>
      state.profiles.filter((p) =>
        p.roles.some((r) => r.role === 'teacher' && (r.orgId === filters.orgId || activeRole === 'system_admin'))
      ),
    [activeRole, filters.orgId, state.profiles]
  );

  const visibleStudents = useMemo(
    () => state.profiles.filter((p) => overview.authorizedStudentIds.has(p.id)),
    [overview.authorizedStudentIds, state.profiles]
  );

  const allStudentsForCert = useMemo(
    () => state.profiles.filter((p) => p.roles.some((r) => r.role === 'student')),
    [state.profiles]
  );

  const selectedOrg =
    state.organizations.find((o) => o.id === filters.orgId) || state.organizations[0];

  const handleResetFilters = () => {
    setFilters({
      orgId: authorizedOrgs[0]?.id || activeOrgId,
      programName: 'all',
      classId: 'all',
      teacherId: 'all',
      studentId: 'all',
      dateFrom: '',
      dateTo: '',
      attendanceStatus: 'all',
    });
  };

  const hasActiveFilters =
    filters.programName !== 'all' ||
    filters.classId !== 'all' ||
    filters.teacherId !== 'all' ||
    filters.studentId !== 'all' ||
    Boolean(filters.dateFrom) ||
    Boolean(filters.dateTo) ||
    filters.attendanceStatus !== 'all';

  const handleExportCsv = async () => {
    if (!dataset.canExport) {
      setExportNotice({
        ok: false,
        text: 'Your role does not have permission to export this financial report.',
      });
      return;
    }
    const filename = buildReportFilename(dataset.title, 'csv');
    downloadSafeCsv({
      filename,
      headers: dataset.headers,
      rows: dataset.rows,
    });
    const cls =
      filters.classId !== 'all'
        ? state.classes.find((c) => c.id === filters.classId)
        : undefined;
    await recordReportExport({
      reportType: dataset.type,
      reportName: dataset.title,
      format: 'CSV',
      classId: cls?.id,
      classTitle: cls?.title,
      programName: filters.programName !== 'all' ? filters.programName : undefined,
      periodLabel: dataset.periodLabel,
      rowCount: dataset.rows.length,
      filename,
    });
    setExportNotice({
      ok: true,
      text: `Downloaded ${filename} (${dataset.rows.length} rows) and logged to audit trail.`,
    });
    window.setTimeout(() => setExportNotice(null), 5000);
  };

  const handleDownloadPdf = async () => {
    if (!dataset.canExport) {
      setExportNotice({
        ok: false,
        text: 'Your role does not have permission to download this financial report.',
      });
      return;
    }
    const filename = buildReportFilename(dataset.title, 'pdf');
    downloadSchoolPdf({
      filename,
      institutionName: selectedOrg?.name || 'Eduquench School',
      institutionCounty: selectedOrg?.county,
      reportTitle: dataset.title,
      subtitle: dataset.subtitle,
      periodLabel: dataset.periodLabel,
      generatedBy: currentUser?.fullName || 'Staff Member',
      generatedByRole: activeRole,
      metaPairs: dataset.metaPairs,
      headers: dataset.headers,
      rows: dataset.rows,
      emptyMessage: dataset.emptyMessage,
    });
    const cls =
      filters.classId !== 'all'
        ? state.classes.find((c) => c.id === filters.classId)
        : undefined;
    await recordReportExport({
      reportType: dataset.type,
      reportName: dataset.title,
      format: 'PDF',
      classId: cls?.id,
      classTitle: cls?.title,
      programName: filters.programName !== 'all' ? filters.programName : undefined,
      periodLabel: dataset.periodLabel,
      rowCount: dataset.rows.length,
      filename,
    });
    setExportNotice({
      ok: true,
      text: `Downloaded branded A4 PDF ${filename} and logged to audit trail.`,
    });
    window.setTimeout(() => setExportNotice(null), 5000);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleIssue = () => {
    const targetClassId =
      filters.classId !== 'all'
        ? filters.classId
        : overview.authorizedClasses[0]?.id || 'cls-math-9e';
    const res = issueCertificate(selectedStudentId, targetClassId);
    setCertMsg(res.message);
  };

  const exportHistory = useMemo(
    () =>
      (state.reportExports || []).filter(
        (exp) => activeRole === 'system_admin' || exp.orgId === activeOrgId
      ),
    [activeOrgId, activeRole, state.reportExports]
  );

  // Lookup attendance records by row index when viewing class_attendance for Override button
  const scopedAttendanceForOverride = useMemo(() => {
    if (effectiveReportType !== 'class_attendance') return [];
    const classIds = new Set(overview.filteredClasses.map((c) => c.id));
    const sessionMap = new Map(state.sessions.map((s) => [s.id, s]));
    return state.attendance.filter((r) => {
      if (!classIds.has(r.classId)) return false;
      if (!overview.authorizedStudentIds.has(r.studentId)) return false;
      if (filters.studentId !== 'all' && r.studentId !== filters.studentId) return false;
      const ses = sessionMap.get(r.sessionId);
      if (ses) {
        const ts = new Date(ses.startsAt).getTime();
        if (filters.dateFrom && ts < new Date(`${filters.dateFrom}T00:00:00+03:00`).getTime()) {
          return false;
        }
        if (filters.dateTo && ts > new Date(`${filters.dateTo}T23:59:59+03:00`).getTime()) {
          return false;
        }
      }
      const eff = getEffectiveAttendanceStatus(r, state.overrides);
      if (filters.attendanceStatus !== 'all' && eff !== filters.attendanceStatus) return false;
      return true;
    });
  }, [effectiveReportType, filters, overview.authorizedStudentIds, overview.filteredClasses, state.attendance, state.overrides, state.sessions]);

  return (
    <div className="space-y-8">
      {/* Header + Export Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            Daraja-verified data · Formula-safe CSV &amp; A4 PDF exports · Logged to audit trail
          </p>
          <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
            Reports &amp; certificates
          </h1>
        </div>

        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!dataset.canExport}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white transition-colors hover:bg-[var(--tone-accent-hover)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" strokeWidth={1.8} />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!dataset.canExport}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[var(--tone-pill-bg)] px-5 text-[13px] font-medium text-[var(--tone-pill-ink)] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <FileDown className="h-4 w-4" strokeWidth={1.8} />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            aria-label="Print current report"
            className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-4 text-[13px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
          >
            <Printer className="h-4 w-4" strokeWidth={1.7} />
            <span className="hidden sm:inline">Print</span>
          </button>
        </div>
      </div>

      {exportNotice && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-[13px] font-medium ${
            exportNotice.ok
              ? 'border-[var(--tone-success)]/30 bg-[var(--tone-success)]/5 text-[var(--tone-success)]'
              : 'border-[var(--tone-danger)]/30 bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{exportNotice.text}</span>
        </div>
      )}

      {/* Overview KPI Cards */}
      <section aria-label="Reports overview metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <SummaryStatCard
          label="Students"
          value={overview.totalStudents}
          icon={Users}
          tone="accent"
        />
        <SummaryStatCard
          label="Classes"
          value={overview.totalClasses}
          icon={BookOpen}
        />
        <SummaryStatCard
          label="Sessions"
          value={overview.totalSessions}
          icon={CalendarDays}
        />
        <SummaryStatCard
          label="Attendance"
          value={`${overview.overallAttendancePct}%`}
          icon={CheckCircle2}
          tone={overview.overallAttendancePct >= 75 ? 'success' : 'warning'}
        />
        <SummaryStatCard
          label="Below 75%"
          value={overview.lowAttendanceStudents}
          icon={AlertCircle}
          tone={overview.lowAttendanceStudents > 0 ? 'warning' : 'success'}
        />
        {overview.canViewFinancials && (
          <SummaryStatCard
            label="Verified paid"
            value={formatKES(overview.totalConfirmedKES)}
            hint="Daraja only"
            icon={Wallet}
            tone="accent"
          />
        )}
      </section>

      {/* Filters Panel */}
      <section className="no-print tone-paper p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[13px] font-semibold text-[var(--tone-ink)]">Filter report data</p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
            >
              <FilterX className="h-3.5 w-3.5" />
              <span>Clear filters</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
              Institution
            </span>
            <select
              value={filters.orgId}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  orgId: e.target.value,
                  programName: 'all',
                  classId: 'all',
                }))
              }
              className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[13px] text-[var(--tone-ink)]"
            >
              {authorizedOrgs.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
              Programme
            </span>
            <select
              value={filters.programName}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, programName: e.target.value, classId: 'all' }))
              }
              className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[13px] text-[var(--tone-ink)]"
            >
              <option value="all">All programmes</option>
              {uniquePrograms.map((prog) => (
                <option key={prog} value={prog}>
                  {prog}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
              Class / Cohort
            </span>
            <select
              value={filters.classId}
              onChange={(e) => setFilters((prev) => ({ ...prev, classId: e.target.value }))}
              className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[13px] text-[var(--tone-ink)]"
            >
              <option value="all">All authorized classes</option>
              {overview.authorizedClasses.map((cls) => (
                <option key={cls.id} value={cls.id}>
                  {cls.title}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
              Teacher
            </span>
            <select
              value={filters.teacherId}
              onChange={(e) => setFilters((prev) => ({ ...prev, teacherId: e.target.value }))}
              className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[13px] text-[var(--tone-ink)]"
            >
              <option value="all">All teachers</option>
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
              Student
            </span>
            <select
              value={filters.studentId}
              onChange={(e) => setFilters((prev) => ({ ...prev, studentId: e.target.value }))}
              className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[13px] text-[var(--tone-ink)]"
            >
              <option value="all">All learners</option>
              {visibleStudents.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.fullName} {st.admissionNo ? `(${st.admissionNo})` : ''}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
              Attendance status
            </span>
            <select
              value={filters.attendanceStatus}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  attendanceStatus: e.target.value as ReportFilterState['attendanceStatus'],
                }))
              }
              className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[13px] text-[var(--tone-ink)]"
            >
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
              Date from (EAT)
            </span>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))}
              className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[13px] text-[var(--tone-ink)]"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
              Date to (EAT)
            </span>
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters((prev) => ({ ...prev, dateTo: e.target.value }))}
              className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[13px] text-[var(--tone-ink)]"
            />
          </label>
        </div>
      </section>

      {/* Report Selector Tabs */}
      <div className="no-print flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {allowedReports.map((meta) => (
          <button
            key={meta.key}
            type="button"
            onClick={() => setActiveReport(meta.key)}
            className={`min-h-[40px] shrink-0 rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-colors ${
              effectiveReportType === meta.key
                ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                : 'border border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
            }`}
          >
            {meta.label}
          </button>
        ))}
      </div>

      {/* Report Data Table */}
      <section className="tone-paper overflow-hidden">
        <div className="flex flex-col gap-2 border-b border-[var(--tone-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="text-[16.5px] font-semibold text-[var(--tone-ink)]">
              {dataset.title}
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
              {dataset.subtitle} · {dataset.periodLabel}
            </p>
          </div>
          <span className="tabular-nums text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
            {dataset.rows.length} row{dataset.rows.length === 1 ? '' : 's'}
          </span>
        </div>

        {overrideNotice && (
          <div className="border-b border-[var(--tone-border)] bg-[var(--tone-success)]/5 px-5 py-2.5 text-[12.5px] font-medium text-[var(--tone-success)] sm:px-6">
            {overrideNotice}
          </div>
        )}

        <div className="overflow-x-auto">
          {dataset.rows.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <FileSpreadsheet className="mx-auto h-6 w-6 text-[var(--tone-ink-subtle)]" strokeWidth={1.5} />
              <p className="mt-2.5 text-[14.5px] font-semibold text-[var(--tone-ink)]">
                No matching records
              </p>
              <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
                {dataset.emptyMessage}
              </p>
            </div>
          ) : (
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead className="border-b border-[var(--tone-border)] text-[11.5px] font-semibold uppercase tracking-[0.02em] text-[var(--tone-ink-subtle)]">
                <tr>
                  {dataset.headers.map((header) => (
                    <th key={header} className="whitespace-nowrap px-4 py-3 first:pl-5 last:pr-5">
                      {header}
                    </th>
                  ))}
                  {canOverride && effectiveReportType === 'class_attendance' && (
                    <th className="no-print px-5 py-3 text-right">Override</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tone-border)]">
                {dataset.rows.map((row, rowIdx) => {
                  const rawRecord =
                    canOverride && effectiveReportType === 'class_attendance'
                      ? scopedAttendanceForOverride[rowIdx]
                      : undefined;
                  return (
                    <tr key={`row-${rowIdx}`} className="hover:bg-[var(--tone-paper-muted)]/35">
                      {row.map((cell, cellIdx) => (
                        <td
                          key={`cell-${rowIdx}-${cellIdx}`}
                          className="tabular-nums px-4 py-3 text-[var(--tone-ink-muted)] first:pl-5 first:font-medium first:text-[var(--tone-ink)] last:pr-5"
                        >
                          {cell}
                        </td>
                      ))}
                      {canOverride && effectiveReportType === 'class_attendance' && (
                        <td className="no-print px-5 py-3 text-right">
                          {rawRecord && (
                            <button
                              type="button"
                              onClick={() => setOverrideTarget(rawRecord)}
                              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3 text-[12px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                            >
                              <PenLine className="h-3 w-3" strokeWidth={1.7} />
                              <span>Override</span>
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Generated Export History */}
      <section className="no-print tone-paper overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--tone-border)] px-5 py-4 sm:px-6">
          <div>
            <h2 className="flex items-center gap-2 text-[16px] font-semibold text-[var(--tone-ink)]">
              <RotateCcw className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
              <span>Export history</span>
            </h2>
            <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
              Every CSV and PDF download is permanently tracked for accountability.
            </p>
          </div>
          <span className="tabular-nums text-[12px] text-[var(--tone-ink-subtle)]">
            {exportHistory.length} export{exportHistory.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          {exportHistory.length === 0 ? (
            <p className="px-6 py-8 text-center text-[13px] text-[var(--tone-ink-subtle)]">
              No exports generated in this session yet. Click Export CSV or Download PDF above to
              record your first export.
            </p>
          ) : (
            <table className="w-full min-w-[680px] text-left text-[13px]">
              <thead className="border-b border-[var(--tone-border)] text-[11.5px] text-[var(--tone-ink-subtle)]">
                <tr>
                  <th className="px-5 py-3">Report name</th>
                  <th className="px-4 py-3">Period / Scope</th>
                  <th className="px-4 py-3">Generated by</th>
                  <th className="px-4 py-3">Date (EAT)</th>
                  <th className="px-4 py-3">Format</th>
                  <th className="px-5 py-3 text-right">Rows</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tone-border)]">
                {exportHistory.map((exp) => (
                  <tr key={exp.id}>
                    <td className="px-5 py-3 font-medium text-[var(--tone-ink)]">
                      {exp.reportName}
                      <span className="font-mono-code block text-[11px] font-normal text-[var(--tone-ink-subtle)]">
                        {exp.filename}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--tone-ink-muted)]">
                      {exp.classTitle || exp.programName || 'All authorized'}
                      <span className="block text-[11.5px] text-[var(--tone-ink-subtle)]">
                        {exp.periodLabel || 'All dates'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--tone-ink-muted)]">
                      {exp.generatedByName}
                    </td>
                    <td className="tabular-nums px-4 py-3 text-[var(--tone-ink-subtle)]">
                      {formatDateShort(exp.createdAt)} · {formatEAT(exp.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[var(--tone-accent)]">
                      {exp.format}
                    </td>
                    <td className="tabular-nums px-5 py-3 text-right text-[var(--tone-ink-muted)]">
                      {exp.rowCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Certificates Section (Preserved) */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-[19px] font-semibold text-[var(--tone-ink)]">
              <Award className="h-5 w-5 text-[var(--tone-accent)]" strokeWidth={1.7} />
              <span>Verifiable certificates</span>
            </h2>
            <p className="text-[13px] text-[var(--tone-ink-muted)]">
              Each QR certificate opens a minimal public verification page after guardian consent.
            </p>
          </div>
          {canIssueCert && (
            <div className="flex flex-wrap gap-2">
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="h-10 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13px] text-[var(--tone-ink)]"
              >
                {allStudentsForCert.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.fullName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleIssue}
                className="h-10 shrink-0 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white"
              >
                Issue QR certificate
              </button>
            </div>
          )}
        </div>

        {certMsg && (
          <p className="text-[13px] font-medium text-[var(--tone-accent)]">{certMsg}</p>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {state.certificates.map((cert) => (
            <div key={cert.id} className="tone-paper flex items-center justify-between gap-4 p-5">
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[12px] font-semibold ${
                    cert.status === 'valid'
                      ? 'text-[var(--tone-success)]'
                      : 'text-[var(--tone-danger)]'
                  }`}
                >
                  {cert.status === 'valid' ? 'Valid' : 'Revoked'} · {cert.code}
                </p>
                <p className="mt-1 truncate text-[16px] font-semibold text-[var(--tone-ink)]">
                  {cert.studentName}
                </p>
                <p className="text-[13px] text-[var(--tone-ink-muted)]">
                  {cert.classTitle} · {formatDateShort(cert.issuedAt)}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onVerifyCert(cert.code)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3 text-[12px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Public check</span>
                  </button>
                  {canIssueCert && cert.status === 'valid' && (
                    <button
                      type="button"
                      onClick={() => revokeCertificate(cert.id)}
                      className="inline-flex h-8 items-center rounded-full px-3 text-[12px] font-medium text-[var(--tone-danger)] hover:bg-[var(--tone-danger-soft)]"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              </div>
              <div className="shrink-0 rounded-xl border border-[var(--tone-border)] bg-white p-2">
                <QRCodeSVG
                  value={`https://eduquench.app/verify/${cert.code}`}
                  size={68}
                  fgColor="#0B3D91"
                  bgColor="#FFFFFF"
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      <OverrideDialog
        record={overrideTarget}
        overrides={state.overrides || []}
        sessionTitle={
          overrideTarget
            ? state.sessions.find((s) => s.id === overrideTarget.sessionId)?.title
            : undefined
        }
        onClose={() => setOverrideTarget(null)}
        onSubmit={async (recordId, newStatus, reason) => {
          const res = await overrideAttendance(recordId, newStatus, reason);
          if (res.ok) {
            setOverrideNotice(res.message);
            window.setTimeout(() => setOverrideNotice(''), 4500);
          }
          return res;
        }}
      />
    </div>
  );
};
