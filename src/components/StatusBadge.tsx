import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileCheck2,
  LogOut,
  MinusCircle,
  PenLine,
  ShieldAlert,
} from 'lucide-react';
import type { AttendanceStatus } from '../types/eduquench';

const STATUS_META: Record<
  AttendanceStatus,
  {
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    className: string;
  }
> = {
  verified_present: {
    label: 'Verified present',
    icon: CheckCircle2,
    className: 'text-[var(--tone-success)]',
  },
  late: {
    label: 'Late',
    icon: Clock,
    className: 'text-[var(--tone-warning)]',
  },
  left_early: {
    label: 'Left early',
    icon: LogOut,
    className: 'text-[var(--tone-warning)]',
  },
  partial: {
    label: 'Partial',
    icon: MinusCircle,
    className: 'text-[var(--tone-ink-muted)]',
  },
  pending_review: {
    label: 'Pending review',
    icon: ShieldAlert,
    className: 'text-[var(--tone-accent)]',
  },
  excused: {
    label: 'Excused',
    icon: FileCheck2,
    className: 'text-[var(--tone-accent-teal)]',
  },
  absent: {
    label: 'Absent',
    icon: AlertCircle,
    className: 'text-[var(--tone-danger)]',
  },
  overridden: {
    label: 'Overridden',
    icon: PenLine,
    className: 'text-[var(--tone-accent)]',
  },
};

export const StatusBadge: React.FC<{
  status: AttendanceStatus;
  compact?: boolean;
}> = ({ status, compact = false }) => {
  const meta = STATUS_META[status];
  const Icon = meta.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap font-medium ${
        compact ? 'text-[12px]' : 'text-[13px]'
      } ${meta.className}`}
    >
      <Icon className={compact ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'} strokeWidth={1.7} />
      <span>{meta.label}</span>
    </span>
  );
};

export const EffectiveStatusBadge: React.FC<{
  effectiveStatus: AttendanceStatus;
  originalStatus: AttendanceStatus;
  isOverridden: boolean;
  overrideReason?: string | null;
  compact?: boolean;
}> = ({ effectiveStatus, originalStatus, isOverridden, overrideReason, compact = false }) => {
  const originalMeta = STATUS_META[originalStatus];

  if (!isOverridden) {
    return <StatusBadge status={effectiveStatus} compact={compact} />;
  }

  return (
    <div
      className="flex flex-col gap-0.5"
      title={
        overrideReason
          ? `Overridden from ${originalMeta.label}: ${overrideReason}`
          : `Overridden from ${originalMeta.label}`
      }
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <StatusBadge status={effectiveStatus} compact={compact} />
        <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-[var(--tone-accent)]">
          <PenLine className="h-3 w-3 shrink-0" strokeWidth={1.8} />
          <span>Overridden</span>
        </span>
      </div>
      <span className="text-[11px] text-[var(--tone-ink-subtle)]">
        Was {originalMeta.label.toLowerCase()}
      </span>
    </div>
  );
};

