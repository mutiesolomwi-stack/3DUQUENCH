import React from 'react';
import {
  ChevronRight,
  CreditCard,
  History,
  KeyRound,
  Layers,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { formatDateShort, formatEAT } from '../../lib/verification';
import type { AuditLogEntry } from '../../types/eduquench';

interface RecentActivityCardProps {
  entries: AuditLogEntry[];
  onViewAll: () => void;
}

function getActionMeta(action: string): {
  label: string;
  icon: typeof History;
  toneClass: string;
} {
  if (action.startsWith('payment.') || action.startsWith('refund.')) {
    return {
      label: action.replace('.', ' · '),
      icon: CreditCard,
      toneClass: 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]',
    };
  }
  if (action.startsWith('class.') || action.startsWith('session.')) {
    return {
      label: action.replace('.', ' · '),
      icon: Layers,
      toneClass: 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]',
    };
  }
  if (action.startsWith('teacher.') || action.startsWith('enrollment.')) {
    return {
      label: action.replace('.', ' · '),
      icon: UserPlus,
      toneClass: 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]',
    };
  }
  if (action.startsWith('device.') || action.startsWith('auth.')) {
    return {
      label: action.replace('.', ' · '),
      icon: KeyRound,
      toneClass: 'bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]',
    };
  }
  if (action.startsWith('exemption.') || action.startsWith('school.')) {
    return {
      label: action.replace('.', ' · '),
      icon: ShieldCheck,
      toneClass: 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]',
    };
  }
  return {
    label: action.replace('.', ' · '),
    icon: History,
    toneClass: 'bg-[var(--tone-paper-muted)] text-[var(--tone-ink-muted)]',
  };
}

export const RecentActivityCard: React.FC<RecentActivityCardProps> = ({
  entries,
  onViewAll,
}) => {
  const recent = [...entries].reverse().slice(0, 6);

  return (
    <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            Recent activity
          </h2>
          <p className="mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
            Latest {recent.length || 0} audit log entries for your school.
          </p>
        </div>
        <button
          type="button"
          onClick={onViewAll}
          className="inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap text-[12.5px] font-medium text-[var(--tone-accent)] hover:underline"
        >
          <span>View all</span>
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} />
        </button>
      </div>

      {recent.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 px-4 py-6 text-center">
          <p className="text-[13px] font-medium text-[var(--tone-ink)]">No activity logged yet</p>
          <p className="mt-0.5 text-[12px] text-[var(--tone-ink-subtle)]">
            Teacher accounts, class updates, payments, and exemptions are recorded here.
          </p>
        </div>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--tone-border)] border-t border-[var(--tone-border)]">
          {recent.map((entry) => {
            const meta = getActionMeta(entry.action);
            const Icon = meta.icon;
            return (
              <li key={entry.id} className="flex items-start gap-3 py-3 first:pt-3.5 last:pb-0">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${meta.toneClass}`}
                  aria-hidden="true"
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-[var(--tone-ink)]">
                    {entry.target}
                  </p>
                  <p className="mt-0.5 truncate text-[12px] text-[var(--tone-ink-subtle)]">
                    <span className="capitalize">{meta.label}</span>
                    <span aria-hidden="true"> · </span>
                    <span>{entry.actorName}</span>
                  </p>
                </div>
                <span className="tabular-nums shrink-0 text-right text-[11.5px] text-[var(--tone-ink-subtle)]">
                  {formatDateShort(entry.timestamp)}
                  <span className="block">{formatEAT(entry.timestamp)}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
