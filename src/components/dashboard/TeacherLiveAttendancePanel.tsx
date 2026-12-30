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
} from 'lucide-react';
import { LiveStatusBadge } from './LiveStatusBadge';
import { ExportCsvButton } from '../reports/ExportCsvButton';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { DrawerField, DrawerSection, RecordDrawer } from '../ui/RecordDrawer';
import { StatusText } from '../ui/StatusText';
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
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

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

  const activeRow = useMemo(
    () => rows.find((r) => r.studentId === selectedStudentId) ?? null,
    [rows, selectedStudentId]
  );

  const columns = useMemo<DataTableColumn<LiveRosterRow>[]>(
    () => [
      {
        id: 'learner',
        header: 'Learner',
        cell: (row) => (
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[11.5px] font-semibold text-[var(--tone-accent)]">
              {getInitials(row.studentName)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium text-[var(--tone-ink)]">{row.studentName}</p>
              <p className="font-mono-code text-[11.5px] text-[var(--tone-ink-subtle)]">
                {row.admissionNo}
              </p>
            </div>
          </div>
        ),
      },
      {
        id: 'code',
        header: 'Rotating code',
        cell: (row) =>
          row.codeSubmitted ? (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium text-[var(--tone-success)]">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
              <span>Submitted</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-[var(--tone-ink-subtle)]">
              <Minus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
              <span>Pending</span>
            </span>
          ),
      },
      {
        id: 'checks',
        header: 'Random checks',
        cell: (row) => (
          <span
            className={`tabular-nums inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium ${
              row.missedCheck
                ? 'text-[var(--tone-danger)]'
                : row.checksSent > 0 && row.checksPassed >= row.checksSent
                  ? 'text-[var(--tone-success)]'
                  : 'text-[var(--tone-ink-muted)]'
            }`}
          >
            {row.missedCheck && <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />}
            <span>
              {row.checksPassed} / {row.checksSent}
              {row.missedCheck ? ' · Missed' : ''}
            </span>
          </span>
        ),
      },
      {
        id: 'time',
        header: 'Time present',
        align: 'right',
        cell: (row) => (
          <span className="text-[12.5px] text-[var(--tone-ink-muted)]">
            {row.minutesPresent > 0 ? `${row.minutesPresent} min` : '—'}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Live status',
        cell: (row) => (
          <LiveStatusBadge
            status={row.liveStatus}
            isOverridden={row.isOverridden}
            originalLabel={formatStatusLabel(row.originalStatus)}
            overrideReason={row.overrideReason}
          />
        ),
      },
      {
        id: 'action',
        header: 'Action',
        align: 'right',
        cell: (row) =>
          !isAssistant && row.attendanceRecord ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOverride(row.attendanceRecord!);
              }}
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-2.5 text-[12px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)]"
            >
              <PenLine className="h-3 w-3" strokeWidth={1.8} />
              <span>Override</span>
            </button>
          ) : (
            <span className="whitespace-nowrap text-[12px] text-[var(--tone-ink-subtle)]">
              {isAssistant ? 'Read-only' : 'Inspect'}
            </span>
          ),
      },
    ],
    [isAssistant, onOverride]
  );

  return (
    <div className="space-y-3">
      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] px-4 py-2.5 text-[13px] font-medium text-[var(--tone-success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.9} />
          <span>{notice}</span>
        </div>
      )}

      <DataTable
        title={session.title}
        subtitle={`${session.windowOpen ? 'Window open · Live' : 'Window closed'} · ${classTitle} · ${formatEAT(session.startsAt)} – ${formatEAT(session.endsAt)}`}
        data={filteredRows}
        columns={columns}
        getRowId={(row) => row.studentId}
        activeRowId={selectedStudentId}
        onRowClick={(row) => setSelectedStudentId(row.studentId)}
        searchPlaceholder="Search learner or admission no…"
        searchFilter={(row, q) =>
          row.studentName.toLowerCase().includes(q) ||
          row.admissionNo.toLowerCase().includes(q) ||
          formatStatusLabel(row.effectiveStatus).toLowerCase().includes(q)
        }
        itemLabel="learners"
        emptyTitle={
          rows.length === 0 ? 'No approved students enrolled yet' : 'No learners match this filter'
        }
        emptyDescription={
          rows.length === 0
            ? 'Share an invitation link and approve requests to see learners appear here.'
            : 'Switch back to All to view the full class roster.'
        }
        headerActions={
          <div className="flex flex-wrap items-center gap-2">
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
                className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-[12.5px] font-medium transition-colors ${
                  session.windowOpen
                    ? 'border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)] hover:opacity-90'
                    : 'bg-[var(--tone-accent)] text-white hover:bg-[var(--tone-accent-hover)]'
                }`}
              >
                {session.windowOpen ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" strokeWidth={1.8} />
                    <span>Close window</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" strokeWidth={1.8} />
                    <span>Open window</span>
                  </>
                )}
              </button>
            )}
          </div>
        }
        filterSlot={
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-0.5">
            {(
              [
                ['all', `All (${counts.all})`],
                ['active', `Present (${counts.active})`],
                ['attention', `Attention (${counts.attention})`],
                ['absent', `Absent (${counts.absent})`],
              ] as [RosterFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`shrink-0 whitespace-nowrap rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  filter === key
                    ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                    : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      {/* Slide-over Learner Attendance Drawer */}
      <RecordDrawer
        open={Boolean(activeRow)}
        onClose={() => setSelectedStudentId(null)}
        title={activeRow?.studentName || 'Learner'}
        subtitle={activeRow ? `${activeRow.admissionNo} · ${classTitle}` : undefined}
        avatarText={activeRow ? getInitials(activeRow.studentName) : undefined}
        status={
          activeRow ? (
            <LiveStatusBadge
              status={activeRow.liveStatus}
              isOverridden={activeRow.isOverridden}
              originalLabel={formatStatusLabel(activeRow.originalStatus)}
              overrideReason={activeRow.overrideReason}
            />
          ) : undefined
        }
        footerLeft={
          activeRow ? (
            <span className="inline-flex items-center gap-1.5 text-[12.5px] text-[var(--tone-ink-muted)]">
              <Radio
                className={`h-3.5 w-3.5 ${
                  session.windowOpen ? 'text-[var(--tone-success)]' : 'text-[var(--tone-ink-subtle)]'
                }`}
                strokeWidth={1.9}
              />
              <span>{session.windowOpen ? 'Live session active' : 'Session window closed'}</span>
            </span>
          ) : undefined
        }
        footerRight={
          activeRow && !isAssistant && activeRow.attendanceRecord ? (
            <button
              type="button"
              onClick={() => {
                const rec = activeRow.attendanceRecord!;
                setSelectedStudentId(null);
                onOverride(rec);
              }}
              className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
            >
              <PenLine className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>Override status</span>
            </button>
          ) : activeRow ? (
            <button
              type="button"
              onClick={() => setSelectedStudentId(null)}
              className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)]"
            >
              Close
            </button>
          ) : undefined
        }
      >
        {activeRow && (
          <>
            <DrawerSection title="Identity">
              <DrawerField label="Full name" value={activeRow.studentName} />
              <DrawerField
                label="Admission no."
                value={activeRow.admissionNo}
                mono
                copyValue={activeRow.admissionNo}
              />
              <DrawerField
                label="Device check"
                value={
                  <StatusText
                    tone={activeRow.deviceMatched ? 'success' : 'warning'}
                    label={activeRow.deviceMatched ? 'Registered device' : 'Check device'}
                    compact
                  />
                }
              />
            </DrawerSection>

            <DrawerSection title="Session verification" subtitle={session.title}>
              <DrawerField
                label="Current status"
                value={formatStatusLabel(activeRow.effectiveStatus)}
                highlight={
                  activeRow.liveStatus === 'present' || activeRow.liveStatus === 'excused'
                    ? 'success'
                    : activeRow.liveStatus === 'absent' || activeRow.liveStatus === 'missed_check'
                      ? 'danger'
                      : 'warning'
                }
              />
              <DrawerField
                label="Joined at"
                value={activeRow.joinedAt ? formatEAT(activeRow.joinedAt, true) : 'Not joined'}
                mono={Boolean(activeRow.joinedAt)}
              />
              <DrawerField
                label="Time present"
                value={activeRow.minutesPresent > 0 ? `${activeRow.minutesPresent} min` : '—'}
              />
              <DrawerField
                label="Rotating code"
                value={
                  <span className="inline-flex items-center gap-1.5">
                    <KeyRound className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>{activeRow.codeSubmitted ? 'Submitted' : 'Pending'}</span>
                  </span>
                }
                highlight={activeRow.codeSubmitted ? 'success' : 'default'}
              />
              <DrawerField
                label="Random checks"
                value={`${activeRow.checksPassed} / ${activeRow.checksSent}${activeRow.missedCheck ? ' (Missed)' : ''}`}
                highlight={activeRow.missedCheck ? 'danger' : activeRow.checksSent > 0 && activeRow.checksPassed >= activeRow.checksSent ? 'success' : 'default'}
              />
            </DrawerSection>

            {activeRow.isOverridden && (
              <DrawerSection title="Manual override">
                <DrawerField
                  label="Original status"
                  value={formatStatusLabel(activeRow.originalStatus)}
                />
                <DrawerField
                  label="Reason"
                  value={activeRow.overrideReason || 'Adjusted by teacher'}
                />
              </DrawerSection>
            )}
          </>
        )}
      </RecordDrawer>
    </div>
  );
};
