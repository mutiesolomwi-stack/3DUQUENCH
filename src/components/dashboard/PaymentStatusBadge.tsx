import React from 'react';
import {
  AlertCircle,
  Ban,
  Clock,
  ShieldCheck,
  ShieldOff,
} from 'lucide-react';
import type { PaymentBadgeState } from '../../lib/dashboard/dashboardService';

const PAYMENT_BADGE_META: Record<
  PaymentBadgeState,
  {
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    className: string;
  }
> = {
  paid: {
    label: 'Paid',
    icon: ShieldCheck,
    className: 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]',
  },
  exempt: {
    label: 'Scholarship exempt',
    icon: ShieldCheck,
    className: 'border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] text-[var(--tone-accent)]',
  },
  partial: {
    label: 'Partial paid',
    icon: Clock,
    className: 'border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]',
  },
  pending: {
    label: 'Pending',
    icon: Clock,
    className: 'border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]',
  },
  expired: {
    label: 'Expired',
    icon: ShieldOff,
    className: 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]',
  },
  approval_pending: {
    label: 'Approval pending',
    icon: AlertCircle,
    className: 'border-[var(--tone-border-strong)] bg-[var(--tone-paper-muted)] text-[var(--tone-ink-muted)]',
  },
  rejected: {
    label: 'Declined',
    icon: Ban,
    className: 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]',
  },
};

export const PaymentStatusBadge: React.FC<{
  status: PaymentBadgeState;
}> = ({ status }) => {
  const meta = PAYMENT_BADGE_META[status];
  const Icon = meta.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] font-medium ${meta.className}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
      <span>{meta.label}</span>
    </span>
  );
};
