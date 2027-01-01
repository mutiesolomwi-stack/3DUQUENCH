import React from 'react';
import {
  CheckCircle2,
  Lock,
  Wallet,
} from 'lucide-react';
import { formatKES } from '../../lib/verification';
import {
  getEffectiveAttendanceStatus,
  isCountedAsPresent,
} from '../../lib/attendance/effectiveStatus';
import { resolveStudentLessonAccess } from '../../lib/dashboard/dashboardService';
import type {
  AttendanceOverride,
  AttendanceRecord,
  ClassCourse,
  Enrollment,
  PaymentRecord,
} from '../../types/eduquench';

interface LessonsFeesListProps {
  studentId: string;
  gradeLabel: string;
  schoolName: string;
  classes: ClassCourse[];
  attendance: AttendanceRecord[];
  overrides: AttendanceOverride[];
  enrollments: Enrollment[];
  payments: PaymentRecord[];
  onPayClass: (classId: string) => void;
  onInspectClass: (classId: string) => void;
  onBrowseAll: () => void;
}

export const LessonsFeesList: React.FC<LessonsFeesListProps> = ({
  studentId,
  gradeLabel,
  schoolName,
  classes,
  attendance,
  overrides,
  enrollments,
  payments,
  onPayClass,
  onInspectClass,
  onBrowseAll,
}) => {
  const paidCount = classes.filter((cls) =>
    resolveStudentLessonAccess({
      studentId,
      classId: cls.id,
      enrollments,
      payments,
    }).isUnlocked
  ).length;
  const unpaidCount = Math.max(0, classes.length - paidCount);

  return (
    <section className="overflow-hidden rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--tone-border)] px-6 py-4">
        <div>
          <h3 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            {gradeLabel} lessons &amp; fees
          </h3>
          <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
            Only lessons matching {gradeLabel} are shown here.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[12.5px] font-medium">
          <span className="tabular-nums text-[var(--tone-success)]">{paidCount} paid</span>
          <span aria-hidden="true" className="text-[var(--tone-border-strong)]">
            ·
          </span>
          <span
            className={`tabular-nums ${
              unpaidCount > 0 ? 'text-[var(--tone-warning)]' : 'text-[var(--tone-ink-subtle)]'
            }`}
          >
            {unpaidCount} unpaid
          </span>
        </div>
      </div>

      {classes.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <p className="text-[14px] font-medium text-[var(--tone-ink)]">
            No lessons published for {gradeLabel} yet
          </p>
          <p className="mx-auto mt-1 max-w-sm text-[13px] text-[var(--tone-ink-subtle)]">
            Browse all classes offered by {schoolName} or check back once teachers publish lessons.
          </p>
          <button
            type="button"
            onClick={onBrowseAll}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
          >
            Browse school catalog
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--tone-border)]">
          {classes.map((cls) => {
            const access = resolveStudentLessonAccess({
              studentId,
              classId: cls.id,
              enrollments,
              payments,
            });
            const isPaid = access.isUnlocked;
            const classRecs = attendance.filter((r) => r.classId === cls.id);
            const classVerified = classRecs.filter((r) =>
              isCountedAsPresent(getEffectiveAttendanceStatus(r, overrides))
            ).length;
            const classPct = classRecs.length
              ? Math.round((classVerified / classRecs.length) * 100)
              : 0;

            const statusText =
              access.badgeStatus === 'exempt'
                ? 'Exempt · Unlocked'
                : access.badgeStatus === 'partial'
                  ? 'Paid (partial) · Unlocked'
                  : access.badgeStatus === 'paid'
                    ? 'Paid · Unlocked'
                    : 'Unpaid · Locked';

            return (
              <li key={cls.id} className="space-y-3 px-6 py-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="text-[14.5px] font-semibold text-[var(--tone-ink)]">
                        {cls.title}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 text-[12px] font-semibold ${
                          isPaid ? 'text-[var(--tone-success)]' : 'text-[var(--tone-warning)]'
                        }`}
                      >
                        {isPaid ? (
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                        ) : (
                          <Lock className="h-3.5 w-3.5" strokeWidth={1.9} />
                        )}
                        <span>{statusText}</span>
                      </span>
                    </div>

                    <p className="mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
                      {cls.academicLevel || cls.programName}
                      <span aria-hidden="true"> · </span>
                      {cls.scheduleSummary || 'Scheduled lesson'}
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums font-medium text-[var(--tone-ink-muted)]">
                        {formatKES(cls.feeFullKES)}
                      </span>
                    </p>

                    {isPaid && (access.paidByLabel || access.receipt) && (
                      <p className="mt-0.5 text-[12px] font-medium text-[var(--tone-success)]">
                        {[
                          access.paidByLabel,
                          access.receipt ? `Receipt ${access.receipt}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onInspectClass(cls.id)}
                      className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[12.5px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-border-strong)]"
                    >
                      Details
                    </button>
                    {!isPaid && (
                      <button
                        type="button"
                        onClick={() => onPayClass(cls.id)}
                        className="inline-flex h-9 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--tone-accent)] px-3.5 text-[12.5px] font-medium text-white transition-colors hover:bg-[var(--tone-accent-hover)]"
                      >
                        <Wallet className="h-3.5 w-3.5" strokeWidth={1.8} />
                        <span>Pay with M-Pesa</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Attendance Progress per Lesson */}
                <div className="flex items-center gap-3 text-[12px] text-[var(--tone-ink-muted)]">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--tone-paper-muted)]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isPaid ? 'bg-[var(--tone-accent)]' : 'bg-[var(--tone-border-strong)]'
                      }`}
                      style={{ width: `${classRecs.length ? classPct : 0}%` }}
                    />
                  </div>
                  <span className="tabular-nums shrink-0 text-[var(--tone-ink-subtle)]">
                    {classRecs.length === 0
                      ? 'No sessions yet'
                      : `${classVerified}/${classRecs.length} verified (${classPct}%)`}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
