import React from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Radio,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { formatDateShort, formatEAT } from '../../lib/verification';
import type { ClassCourse, ClassSession, Profile } from '../../types/eduquench';

interface StudentOverviewCardProps {
  student: Profile;
  schoolName: string;
  attendancePct: number;
  verifiedCount: number;
  totalSessions: number;
  lateCount: number;
  missedCount: number;
  excusedCount: number;
  unpaidCount: number;
  liveOrNextSession: ClassSession | null;
  liveOrNextClass?: ClassCourse;
  copiedKey: string | null;
  onCopyCredentials: (key: string, text: string) => void;
  onManagePayments: () => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export const StudentOverviewCard: React.FC<StudentOverviewCardProps> = ({
  student,
  schoolName,
  attendancePct,
  verifiedCount,
  totalSessions,
  lateCount,
  missedCount,
  excusedCount,
  unpaidCount,
  liveOrNextSession,
  liveOrNextClass,
  copiedKey,
  onCopyCredentials,
  onManagePayments,
}) => {
  const rateTone =
    totalSessions === 0
      ? 'text-[var(--tone-ink)]'
      : attendancePct >= 75
        ? 'text-[var(--tone-success)]'
        : 'text-[var(--tone-warning)]';

  const barTone =
    totalSessions === 0 || attendancePct >= 75
      ? 'bg-[var(--tone-success)]'
      : 'bg-[var(--tone-warning)]';

  return (
    <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          <span
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--tone-accent-soft)] text-[14px] font-semibold text-[var(--tone-accent)]"
            aria-hidden="true"
          >
            {getInitials(student.fullName)}
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.015em] text-[var(--tone-ink)]">
              {student.fullName}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
              <span>{schoolName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[var(--tone-ink-muted)]">
                {student.classLevel || 'Assigned class'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-code font-medium text-[var(--tone-accent)]">
                {student.admissionNo || 'No adm. no.'}
              </span>
            </p>
            <p className="mt-1.5 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--tone-success)]">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.85} />
              <span>
                Guardian consent on file
                {student.guardianConsentAt
                  ? ` · ${formatDateShort(student.guardianConsentAt)}`
                  : ''}
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onManagePayments}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[var(--tone-accent)] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[var(--tone-accent-hover)]"
        >
          <Wallet className="h-4 w-4" strokeWidth={1.8} />
          <span>
            {unpaidCount > 0 ? `Pay unpaid (${unpaidCount})` : 'Manage courses'}
          </span>
        </button>
      </div>

      {/* Attendance Rate & Breakdown */}
      <div className="mt-5 border-t border-[var(--tone-border)] pt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[12.5px] font-medium text-[var(--tone-ink-subtle)]">
            Verified attendance rate
          </p>
          <p className={`tabular-nums text-[22px] font-semibold leading-none ${rateTone}`}>
            {attendancePct}%
          </p>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--tone-paper-muted)]">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barTone}`}
            style={{ width: `${totalSessions === 0 ? 0 : attendancePct}%` }}
          />
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1 text-[12.5px] text-[var(--tone-ink-muted)]">
          <span className="tabular-nums">
            <strong className="font-semibold text-[var(--tone-success)]">{verifiedCount}</strong>{' '}
            verified
          </span>
          <span className="tabular-nums">
            <strong className="font-semibold text-[var(--tone-warning)]">{lateCount}</strong> late
          </span>
          <span className="tabular-nums">
            <strong className="font-semibold text-[var(--tone-danger)]">{missedCount}</strong>{' '}
            missed
          </span>
          <span className="tabular-nums">
            <strong className="font-semibold text-[var(--tone-ink)]">{excusedCount}</strong> excused
          </span>
          <span className="tabular-nums text-[var(--tone-ink-subtle)]">
            ({totalSessions} session{totalSessions === 1 ? '' : 's'})
          </span>
        </div>
      </div>

      {/* Live / Upcoming Session Banner */}
      {liveOrNextSession && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)]/45 px-4 py-2.5 text-[13px]">
          <div className="flex min-w-0 items-center gap-2">
            <Radio
              className={`h-4 w-4 shrink-0 ${
                liveOrNextSession.windowOpen
                  ? 'text-[var(--tone-success)]'
                  : 'text-[var(--tone-accent)]'
              }`}
              strokeWidth={1.9}
            />
            <span className="truncate text-[var(--tone-ink)]">
              <strong>{liveOrNextSession.windowOpen ? 'Live now:' : 'Next lesson:'}</strong>{' '}
              {liveOrNextClass?.title ? `${liveOrNextClass.title} — ` : ''}
              {liveOrNextSession.title}
            </span>
          </div>
          <span className="tabular-nums shrink-0 text-[12px] text-[var(--tone-ink-muted)]">
            {formatEAT(liveOrNextSession.startsAt, true)}
          </span>
        </div>
      )}

      {/* Student Portal Login Credentials */}
      {student.studentInviteCode && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-2.5">
            <KeyRound
              className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-accent)]"
              strokeWidth={1.8}
            />
            <div className="min-w-0 text-[13px]">
              <p className="font-medium text-[var(--tone-ink)]">Student portal login</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[var(--tone-ink-muted)]">
                <span>
                  Username:{' '}
                  <strong className="font-mono-code font-semibold text-[var(--tone-accent)]">
                    {student.studentInviteCode}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Password:{' '}
                  <strong className="font-mono-code font-semibold text-[var(--tone-ink)]">
                    {student.admissionNo}
                  </strong>
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              onCopyCredentials(
                `cred-${student.id}`,
                `Username: ${student.studentInviteCode}\nPassword: ${student.admissionNo}`
              )
            }
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)]"
          >
            {copiedKey === `cred-${student.id}` ? (
              <Check className="h-3.5 w-3.5 text-[var(--tone-success)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedKey === `cred-${student.id}` ? 'Copied' : 'Copy login'}</span>
          </button>
        </div>
      )}
    </section>
  );
};
