import React from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  Smartphone,
  UserCheck,
  Wallet,
} from 'lucide-react';

interface PendingItemsCardProps {
  deviceRequestCount: number;
  enrollmentApprovalCount: number;
  unpaidEnrollmentCount: number;
  onOpenDevices: () => void;
  onOpenClasses: () => void;
  onOpenPeople: () => void;
}

export const PendingItemsCard: React.FC<PendingItemsCardProps> = ({
  deviceRequestCount,
  enrollmentApprovalCount,
  unpaidEnrollmentCount,
  onOpenDevices,
  onOpenClasses,
  onOpenPeople,
}) => {
  const totalPending =
    deviceRequestCount + enrollmentApprovalCount + unpaidEnrollmentCount;

  const items = [
    {
      id: 'devices',
      title: 'Device change requests',
      description:
        deviceRequestCount > 0
          ? 'Students waiting for a replacement phone or laptop to be verified.'
          : 'All student devices are currently verified.',
      count: deviceRequestCount,
      icon: Smartphone,
      tone: deviceRequestCount > 0 ? 'warning' : 'success',
      actionLabel: deviceRequestCount > 0 ? 'Review queue' : 'View history',
      onClick: onOpenDevices,
    },
    {
      id: 'approvals',
      title: 'Enrollment approvals',
      description:
        enrollmentApprovalCount > 0
          ? 'Pending class joins awaiting teacher or admin confirmation.'
          : 'No class join requests waiting right now.',
      count: enrollmentApprovalCount,
      icon: UserCheck,
      tone: enrollmentApprovalCount > 0 ? 'accent' : 'success',
      actionLabel: 'Open classes',
      onClick: onOpenClasses,
    },
    {
      id: 'unpaid',
      title: 'Unpaid enrollments',
      description:
        unpaidEnrollmentCount > 0
          ? 'Registered students whose selected lessons are still locked pending M-Pesa payment.'
          : 'All active enrollments are paid or exempt.',
      count: unpaidEnrollmentCount,
      icon: Wallet,
      tone: unpaidEnrollmentCount > 0 ? 'warning' : 'success',
      actionLabel: 'View students',
      onClick: onOpenPeople,
    },
  ] as const;

  return (
    <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            Pending items
          </h2>
          <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
            {totalPending === 0
              ? 'Everything is up to date across your school.'
              : `${totalPending} item${totalPending === 1 ? '' : 's'} need attention across devices and enrollments.`}
          </p>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium ${
            totalPending > 0 ? 'text-[var(--tone-warning)]' : 'text-[var(--tone-success)]'
          }`}
        >
          {totalPending > 0 ? (
            <Clock className="h-3.5 w-3.5" strokeWidth={1.8} />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
          )}
          <span className="tabular-nums">
            {totalPending > 0 ? `${totalPending} open` : 'All clear'}
          </span>
        </span>
      </div>

      <div className="mt-5 divide-y divide-[var(--tone-border)] border-t border-[var(--tone-border)]">
        {items.map(({ id, title, description, count, icon: Icon, tone, actionLabel, onClick }) => (
          <div
            key={id}
            className="flex flex-col gap-3 py-4 first:pt-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  tone === 'warning'
                    ? 'bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]'
                    : tone === 'accent'
                      ? 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                      : 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                }`}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" strokeWidth={1.8} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2">
                  <p className="text-[14px] font-semibold text-[var(--tone-ink)]">{title}</p>
                  <span
                    className={`tabular-nums text-[12.5px] font-semibold ${
                      count === 0
                        ? 'text-[var(--tone-success)]'
                        : tone === 'accent'
                          ? 'text-[var(--tone-accent)]'
                          : 'text-[var(--tone-warning)]'
                    }`}
                  >
                    {count}
                  </span>
                </div>
                <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--tone-ink-subtle)]">
                  {description}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClick}
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1 self-start whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[12.5px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-border-strong)] sm:self-auto"
            >
              <span>{actionLabel}</span>
              <ChevronRight className="h-3.5 w-3.5 text-[var(--tone-ink-subtle)]" strokeWidth={1.8} />
            </button>
          </div>
        ))}
      </div>
    </section>
  );
};
