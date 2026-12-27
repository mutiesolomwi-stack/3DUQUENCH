import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Minus,
  PenLine,
  Play,
  Radio,
  Square,
  Users,
} from 'lucide-react';
import { LiveStatusBadge } from './LiveStatusBadge';
import { ExportCsvButton } from '../reports/ExportCsvButton';
import {
  buildAttendanceCsvFilename,
  buildClassAttendanceCsv,
  formatEatTimeLabel,
} from '../../lib/reports/attendanceCsv';
import { formatStatusLabel } from '../../lib/attendance/effectiveStatus';
import { formatEAT } from '../../lib/verification';
import type { LiveRosterRow } from '../../lib/dashboard/dashboardService';
import type { AttendanceRecord, ClassSession } from '../../types/eduquench';

type RosterFilter = 'all' | 'active' | 'attention' | 'absent';

interface TeacherLiveAttendancePanelProps {
  session: ClassSession;
  classTitle: string;
  rows: LiveRosterRow[];
  isAssistant: boolean;
  notice?: string;
  onToggleWindow: (sessionId: string) => void;
  onOverride: (record: AttendanceRecord) => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export const TeacherLiveAttendancePanel: React.FC<TeacherLiveAttendancePanelProps> = ({
  session,
  classTitle,
  rows,
  isAssistant,
  notice,
  onToggleWindow,
  onOverride,
}) => {
  const [filter, setFilter] = useState<RosterFilter>('all');

  const filteredRows = useMemo(() => {
    if (filter === 'all') return rows;
    if (filter === 'active') {
      return rows.filter(
        (r) => r.liveStatus === 'present' || r.liveStatus === 'joined' || r.liveStatus === 'excused'
      );
    }
    if (filter === 'attention') {
      return rows.filter(
        (r) =>
          r.liveStatus === 'late' ||
          r.liveStatus === 'missed_check' ||
          r.liveStatus === 'pending_review' ||
          r.liveStatus === 'left_early' ||
          r.liveStatus === 'partial'
      );
    }
    return rows.filter((r) => r.liveStatus === 'absent');
  }, [rows, filter]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      active: rows.filter(
        (r) => r.liveStatus === 'present' || r.liveStatus === 'joined' || r.liveStatus === 'excused'
      ).length,
      attention: rows.filter(
        (r) =>
          r.liveStatus === 'late' ||
          r.liveStatus === 'missed_check' ||
          r.liveStatus === 'pending_review' ||
          r.liveStatus === 'left_early' ||
          r.liveStatus === 'partial'
      ).length,
      absent: rows.filter((r) => r.liveStatus === 'absent').length,
    }),
    [rows]
  );

  return (
    <section className="tone-paper overflow-hidden">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-[var(--tone-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[12.5px] font-medium">
            <span
              className={`inline-flex items-center gap-1.5 ${
                session.windowOpen ? 'text-[var(--tone-success)]' : 'text-[var(--tone-ink-subtle)]'
              }`}
            >
              <Radio className="h-3.5 w-3.5" strokeWidth={1.9} />
              <span>{session.windowOpen ? 'Window open · Live updates' : 'Window closed'}</span>
            </span>
            <span className="text-[var(--tone-ink-subtle)]">·</span>
            <span className="truncate text-[var(--tone-ink-muted)]">{classTitle}</span>
          </div>
          <h2 className="mt-1 text-[18px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            {session.title}
          </h2>
          <p className="tabular-nums text-[12.5px] text-[var(--tone-ink-subtle)]">
            {formatEAT(session.startsAt)} – {formatEAT(session.endsAt)} · {rows.length} enrolled
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
          <ExportCsvButton
            size="sm"
            serverUrl={`/api/exports/class-attendance?classId=${encodeURIComponent(session.classId)}&sessionId=${encodeURIComponent(session.id)}`}
            buildLocalCsv={() => {
              const csvRows = rows.map((row) => ({
                studentName: row.studentName,
                admissionNo: row.admissionNo || '—',
                status: formatStatusLabel(row.effectiveStatus),
                joinTime: formatEatTimeLabel(row.joinedAt),
                checksPassed:
                  row.checksSent > 0
                    ? `${row.checksPassed} / ${row.checksSent}`
                    : `${row.checksPassed}`,
                override: row.isOverridden ? ('Yes' as const) : ('No' as const),
              }));
              return {
                csv: buildClassAttendanceCsv(csvRows),
                filename: buildAttendanceCsvFilename(classTitle),
                rowCount: csvRows.length,
              };
            }}
          />

          {!isAssistant && (
            <button
              type="button"
              onClick={() => onToggleWindow(session.id)}
              className={`inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full px-5 text-[13.5px] font-medium transition-transform active:scale-[0.98] ${
                session.windowOpen
                  ? 'border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                  : 'bg-[var(--tone-accent)] text-white hover:bg-[var(--tone-accent-hover)]'
              }`}
            >
              {session.windowOpen ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.8} />
                  <span>Close attendance window</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.8} />
                  <span>Open attendance window</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="border-b border-[var(--tone-border)] bg-[var(--tone-success)]/5 px-5 py-2.5 text-[12.5px] font-medium text-[var(--tone-success)] sm:px-6">
          {notice}
        </div>
      )}

      {/* Quick Filters */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/25 px-5 py-3 sm:px-6">
        {(
          [
            ['all', `All (${counts.all})`],
            ['active', `Present / Joined (${counts.active})`],
            ['attention', `Late / Missed (${counts.attention})`],
            ['absent', `Absent (${counts.absent})`],
          ] as [RosterFilter, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
              filter === key
                ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                : 'border border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-border-strong)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filteredRows.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <Users className="h-6 w-6 text-[var(--tone-ink-subtle)]" strokeWidth={1.6} />
          <p className="mt-2.5 text-[14px] font-medium text-[var(--tone-ink)]">
            {rows.length === 0
              ? 'No approved students enrolled yet'
              : 'No students match this filter'}
          </p>
          <p className="mt-1 max-w-sm text-[13px] text-[var(--tone-ink-subtle)]">
            {rows.length === 0
              ? 'Share an invitation link and approve requests to see learners appear here.'
              : 'Switch back to All to view the full class roster.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Card List */}
          <div className="divide-y divide-[var(--tone-border)] md:hidden">
            {filteredRows.map((row) => (
              <div key={row.studentId} className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[12px] font-semibold text-[var(--tone-accent)]">
                      {getInitials(row.studentName)}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[var(--tone-ink)]">
                        {row.studentName}
                      </p>
                      <p className="font-mono-code text-[11.5px] text-[var(--tone-ink-subtle)]">
                        {row.admissionNo}
                      </p>
                    </div>
                  </div>
                  <LiveStatusBadge
                    status={row.liveStatus}
                    isOverridden={row.isOverridden}
                    originalLabel={formatStatusLabel(row.originalStatus)}
                    overrideReason={row.overrideReason}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-[var(--tone-ink-muted)]">
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      row.codeSubmitted ? 'text-[var(--tone-success)]' : 'text-[var(--tone-ink-subtle)]'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>{row.codeSubmitted ? 'Code submitted' : 'No code yet'}</span>
                  </span>
                  <span
                    className={`tabular-nums inline-flex items-center gap-1 font-medium ${
                      row.missedCheck
                        ? 'text-[var(--tone-danger)]'
                        : row.checksSent > 0 && row.checksPassed >= row.checksSent
                          ? 'text-[var(--tone-success)]'
                          : 'text-[var(--tone-ink-muted)]'
                    }`}
                  >
                    {row.missedCheck ? (
                      <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.8} />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.7} />
                    )}
                    <span>
                      Checks {row.checksPassed}/{row.checksSent}
                      {row.missedCheck ? ' · Missed' : ''}
                    </span>
                  </span>
                  <span className="tabular-nums text-[var(--tone-ink-subtle)]">
                    {row.minutesPresent} min
                  </span>
                </div>

                {!isAssistant && row.attendanceRecord && (
                  <button
                    type="button"
                    onClick={() => onOverride(row.attendanceRecord!)}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-[var(--tone-border)] text-[13px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                  >
                    <PenLine className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>Override status</span>
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Desktop / Tablet Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[760px] text-left text-[13.5px]">
              <thead className="border-b border-[var(--tone-border)] text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                <tr>
                  <th className="px-6 py-3">Learner</th>
                  <th className="px-4 py-3">Rotating code</th>
                  <th className="px-4 py-3">Random checks</th>
                  <th className="px-4 py-3">Time present</th>
                  <th className="px-4 py-3">Live status</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tone-border)]">
                {filteredRows.map((row) => (
                  <tr key={row.studentId} className="hover:bg-[var(--tone-paper-muted)]/35">
                    <td className="px-6 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[11.5px] font-semibold text-[var(--tone-accent)]">
                          {getInitials(row.studentName)}
                        </span>
                        <div>
                          <p className="font-medium text-[var(--tone-ink)]">{row.studentName}</p>
                          <p className="font-mono-code text-[11.5px] text-[var(--tone-ink-subtle)]">
                            {row.admissionNo}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-[12.5px]">
                      {row.codeSubmitted ? (
                        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--tone-success)]">
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                          <span>Submitted</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[var(--tone-ink-subtle)]">
                          <Minus className="h-3.5 w-3.5" strokeWidth={1.8} />
                          <span>Pending</span>
                        </span>
                      )}
                    </td>
                    <td className="tabular-nums px-4 py-3.5 text-[12.5px]">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          row.missedCheck
                            ? 'text-[var(--tone-danger)]'
                            : row.checksSent > 0 && row.checksPassed >= row.checksSent
                              ? 'text-[var(--tone-success)]'
                              : 'text-[var(--tone-ink-muted)]'
                        }`}
                      >
                        {row.missedCheck && (
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                        )}
                        <span>
                          {row.checksPassed} / {row.checksSent}
                          {row.missedCheck ? ' · Missed' : ''}
                        </span>
                      </span>
                    </td>
                    <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink-muted)]">
                      {row.minutesPresent > 0 ? `${row.minutesPresent} min` : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <LiveStatusBadge
                        status={row.liveStatus}
                        isOverridden={row.isOverridden}
                        originalLabel={formatStatusLabel(row.originalStatus)}
                        overrideReason={row.overrideReason}
                      />
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      {!isAssistant && row.attendanceRecord ? (
                        <button
                          type="button"
                          onClick={() => onOverride(row.attendanceRecord!)}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                        >
                          <PenLine className="h-3 w-3" strokeWidth={1.7} />
                          <span>Override</span>
                        </button>
                      ) : (
                        <span className="text-[12px] text-[var(--tone-ink-subtle)]">
                          {isAssistant ? 'Read-only' : 'Not joined'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
};
