import React, { useState } from 'react';
import { Award, Download, ExternalLink, PenLine, Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEduquench } from '../../store/useEduquenchStore';
import { EffectiveStatusBadge } from '../StatusBadge';
import { OverrideDialog } from '../attendance/OverrideDialog';
import {
  getAttendanceStatusDetails,
  getEffectiveAttendanceStatus,
  isCountedAsPresent,
} from '../../lib/attendance/effectiveStatus';
import { formatDateShort, formatKES } from '../../lib/verification';
import type { AttendanceRecord } from '../../types/eduquench';

interface ReportsAndCertsViewProps {
  onVerifyCert: (code: string) => void;
}

type ReportKey =
  | 'attendance_sheet'
  | 'student_summary'
  | 'late_early'
  | 'payment_vs_attendance'
  | 'overrides'
  | 'reconciliation';

const REPORT_TABS: { key: ReportKey; label: string }[] = [
  { key: 'attendance_sheet', label: 'Class attendance sheet' },
  { key: 'student_summary', label: 'Student summary' },
  { key: 'late_early', label: 'Late & early' },
  { key: 'payment_vs_attendance', label: 'Payment vs attendance' },
  { key: 'overrides', label: 'Overrides & exceptions' },
  { key: 'reconciliation', label: 'Payments reconciliation' },
];

export const ReportsAndCertsView: React.FC<ReportsAndCertsViewProps> = ({ onVerifyCert }) => {
  const {
    state,
    session,
    overrideAttendance,
    issueCertificate,
    revokeCertificate,
    logExport,
  } = useEduquench();
  const [activeReport, setActiveReport] = useState<ReportKey>('attendance_sheet');
  const [exportNote, setExportNote] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('usr-student-1');
  const [certMsg, setCertMsg] = useState('');
  const [overrideTarget, setOverrideTarget] = useState<AttendanceRecord | null>(null);
  const [overrideNotice, setOverrideNotice] = useState('');

  const canIssueCert =
    session?.activeRole === 'school_admin' ||
    session?.activeRole === 'system_admin' ||
    session?.activeRole === 'teacher';

  const canOverride = canIssueCert;

  const students = state.profiles.filter((p) => p.roles.some((r) => r.role === 'student'));

  const buildCsvRows = (): string[][] => {
    if (activeReport === 'attendance_sheet') {
      return [
        [
          'Student',
          'Admission No',
          'Minutes Present',
          'Checks Passed',
          'Original Computed Status',
          'Effective Status',
          'Override Reason',
        ],
        ...state.attendance.map((r) => {
          const info = getAttendanceStatusDetails(r, state.overrides);
          return [
            r.studentName,
            r.admissionNo,
            String(r.minutesPresent),
            `${r.checksPassed}/${r.checksSent}`,
            info.originalStatus,
            info.effectiveStatus,
            info.latestReason || '',
          ];
        }),
      ];
    }
    if (activeReport === 'reconciliation') {
      return [
        ['Receipt', 'Student', 'Plan', 'Amount KES', 'Commission KES', 'School Share KES', 'Status'],
        ...state.payments.map((p) => [
          p.mpesaReceipt,
          p.studentName,
          p.planType,
          String(p.amountKES),
          String(p.commissionKES),
          String(p.schoolShareKES),
          p.status,
        ]),
      ];
    }
    return [
      [
        'Student',
        'Admission No',
        'Late Min',
        'Early Exit Min',
        'Original Computed Status',
        'Effective Status',
        'Override Reason',
      ],
      ...state.attendance.map((r) => {
        const info = getAttendanceStatusDetails(r, state.overrides);
        return [
          r.studentName,
          r.admissionNo,
          String(r.lateMinutes),
          String(r.leftEarlyMinutes),
          info.originalStatus,
          info.effectiveStatus,
          info.latestReason || '',
        ];
      }),
    ];
  };

  const handleExportCsv = () => {
    const rows = buildCsvRows();
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eduquench-${activeReport}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    logExport(activeReport, 'CSV');
    setExportNote('CSV downloaded and recorded in the audit log.');
    window.setTimeout(() => setExportNote(''), 3500);
  };

  const handlePrintPdf = () => {
    logExport(activeReport, 'PDF');
    window.print();
  };

  const handleIssue = () => {
    const res = issueCertificate(selectedStudentId, 'cls-math-9e');
    setCertMsg(res.message);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            Every export is written to the immutable audit log
          </p>
          <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
            Reports &amp; certificates
          </h1>
        </div>

        <div className="no-print flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white"
          >
            <Download className="h-4 w-4" strokeWidth={1.8} />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-5 text-[13px] font-medium text-[var(--tone-ink)]"
          >
            <Printer className="h-4 w-4" strokeWidth={1.7} />
            <span>Print PDF</span>
          </button>
        </div>
      </div>

      {exportNote && (
        <p className="text-[13px] font-medium text-[var(--tone-success)]">{exportNote}</p>
      )}

      {/* Report Selector Tabs */}
      <div className="no-print flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveReport(tab.key)}
            className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-medium whitespace-nowrap transition-colors ${
              activeReport === tab.key
                ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                : 'border border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report Table */}
      <section className="tone-paper overflow-hidden">
        <div className="border-b border-[var(--tone-border)] px-5 py-4 sm:px-6">
          <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
            {REPORT_TABS.find((t) => t.key === activeReport)?.label}
          </h2>
        </div>
        {overrideNotice && (
          <div className="border-b border-[var(--tone-border)] bg-[var(--tone-success)]/5 px-5 py-2.5 text-[12.5px] font-medium text-[var(--tone-success)] sm:px-6">
            {overrideNotice}
          </div>
        )}
        <div className="overflow-x-auto">
          {(activeReport === 'attendance_sheet' || activeReport === 'late_early' || activeReport === 'overrides') && (
            <table className="w-full min-w-[760px] text-left text-[13.5px]">
              <thead className="border-b border-[var(--tone-border)] text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                <tr>
                  <th className="px-5 py-3">Learner</th>
                  <th className="px-4 py-3">Time present</th>
                  <th className="px-4 py-3">Late / Early</th>
                  <th className="px-4 py-3">Effective status</th>
                  <th className="px-4 py-3">Note / Reason</th>
                  {canOverride && <th className="no-print px-5 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tone-border)]">
                {state.attendance
                  .filter((r) => {
                    const info = getAttendanceStatusDetails(r, state.overrides);
                    if (activeReport === 'overrides') return info.isOverridden;
                    if (activeReport === 'late_early') {
                      return r.lateMinutes > 0 || r.leftEarlyMinutes > 0;
                    }
                    return true;
                  })
                  .map((r) => {
                    const info = getAttendanceStatusDetails(r, state.overrides);
                    return (
                      <tr key={r.id} className="hover:bg-[var(--tone-paper-muted)]/35">
                        <td className="px-5 py-3.5 font-medium text-[var(--tone-ink)]">
                          {r.studentName}{' '}
                          <span className="font-mono-code block text-[11.5px] font-normal text-[var(--tone-ink-subtle)]">
                            {r.admissionNo}
                          </span>
                        </td>
                        <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink-muted)]">
                          {r.minutesPresent} min
                        </td>
                        <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink-muted)]">
                          +{r.lateMinutes}m / -{r.leftEarlyMinutes}m
                        </td>
                        <td className="px-4 py-3.5">
                          <EffectiveStatusBadge
                            effectiveStatus={info.effectiveStatus}
                            originalStatus={info.originalStatus}
                            isOverridden={info.isOverridden}
                            overrideReason={info.latestReason}
                            compact
                          />
                        </td>
                        <td className="px-4 py-3.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
                          {info.latestReason ? (
                            <>
                              <span>{info.latestReason}</span>
                              {info.latestByName && (
                                <span className="block text-[11px] opacity-80">
                                  By {info.latestByName}
                                </span>
                              )}
                            </>
                          ) : (
                            `Checks ${r.checksPassed}/${r.checksSent}`
                          )}
                        </td>
                        {canOverride && (
                          <td className="no-print px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => setOverrideTarget(r)}
                              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                            >
                              <PenLine className="h-3 w-3" strokeWidth={1.7} />
                              <span>Override</span>
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}

          {activeReport === 'student_summary' && (
            <table className="w-full min-w-[600px] text-left text-[13.5px]">
              <thead className="border-b border-[var(--tone-border)] text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                <tr>
                  <th className="px-5 py-3">Learner</th>
                  <th className="px-4 py-3">Sessions recorded</th>
                  <th className="px-4 py-3">Verified / Excused</th>
                  <th className="px-5 py-3 text-right">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tone-border)]">
                {students.map((st) => {
                  const recs = state.attendance.filter((r) => r.studentId === st.id);
                  const ver = recs.filter((r) =>
                    isCountedAsPresent(getEffectiveAttendanceStatus(r, state.overrides))
                  ).length;
                  const pct = recs.length ? Math.round((ver / recs.length) * 100) : 0;
                  return (
                    <tr key={st.id}>
                      <td className="px-5 py-3.5 font-medium text-[var(--tone-ink)]">{st.fullName}</td>
                      <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink-muted)]">{recs.length}</td>
                      <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink-muted)]">{ver}</td>
                      <td className="tabular-nums px-5 py-3.5 text-right font-semibold text-[var(--tone-ink)]">
                        {pct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {(activeReport === 'payment_vs_attendance' || activeReport === 'reconciliation') && (
            <table className="w-full min-w-[680px] text-left text-[13.5px]">
              <thead className="border-b border-[var(--tone-border)] text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                <tr>
                  <th className="px-5 py-3">Receipt</th>
                  <th className="px-4 py-3">Student</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Commission / School</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tone-border)]">
                {state.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono-code px-5 py-3.5 text-[12.5px] text-[var(--tone-accent)]">
                      {p.mpesaReceipt}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-[var(--tone-ink)]">{p.studentName}</td>
                    <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink)]">
                      {formatKES(p.amountKES)}
                    </td>
                    <td className="tabular-nums px-4 py-3.5 text-[12.5px] text-[var(--tone-ink-muted)]">
                      {formatKES(p.commissionKES)} / {formatKES(p.schoolShareKES)}
                    </td>
                    <td className="px-5 py-3.5 capitalize text-[12.5px] text-[var(--tone-ink-muted)]">
                      {p.status.replace(/_/g, ' ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Certificates Section */}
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
            <div className="flex gap-2">
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="h-10 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13px] text-[var(--tone-ink)]"
              >
                {students.map((st) => (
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
