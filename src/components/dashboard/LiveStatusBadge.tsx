import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  LogIn,
  LogOut,
  MinusCircle,
  PenLine,
  ShieldAlert,
} from 'lucide-react';
import type { LiveRosterStatus } from '../../lib/dashboard/dashboardService';

const LIVE_STATUS_META: Record<
  LiveRosterStatus,
  {
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    className: string;
  }
> = {
  present: {
    label: 'Present',
    icon: CheckCircle2,
    className: 'text-[var(--tone-success)]',
  },
  joined: {
    label: 'Joined',
    icon: LogIn,
    className: 'text-[var(--tone-accent)]',
  },
  late: {
    label: 'Late',
    icon: Clock,
    className: 'text-[var(--tone-warning)]',
  },
  missed_check: {
    label: 'Missed check',
    icon: AlertTriangle,
    className: 'text-[var(--tone-danger)]',
  },
  absent: {
    label: 'Absent',
    icon: AlertCircle,
    className: 'text-[var(--tone-danger)]',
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
};

export const LiveStatusBadge: React.FC<{
  status: LiveRosterStatus;
  isOverridden?: boolean;
  originalLabel?: string;
  overrideReason?: string | null;
}> = ({ status, isOverridden = false, originalLabel, overrideReason }) => {
  const meta = LIVE_STATUS_META[status];
  const Icon = meta.icon;

  return (
    <div
      className="flex flex-col gap-0.5"
      title={
        isOverridden && overrideReason
          ? `Overridden${originalLabel ? ` from ${originalLabel}` : ''}: ${overrideReason}`
          : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span
          className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium ${meta.className}`}
        >
          <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
          <span>{meta.label}</span>
        </span>
        {isOverridden && (
          <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium text-[var(--tone-accent)]">
            <PenLine className="h-3 w-3 shrink-0" strokeWidth={1.8} />
            <span>Overridden</span>
          </span>
        )}
      </div>
      {isOverridden && originalLabel && (
        <span className="text-[11px] text-[var(--tone-ink-subtle)]">
          Was {originalLabel.toLowerCase()}
        </span>
      )}
    </div>
  );
};
