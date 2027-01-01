import React from 'react';
import type { LucideIcon } from 'lucide-react';

export type MetricTone = 'default' | 'accent' | 'success' | 'warning' | 'danger';

export interface MetricCardProps {
  label: string;
  value: string | number;
  detail?: string;
  statusLabel?: string;
  statusTone?: MetricTone;
  icon: LucideIcon;
  onClick?: () => void;
}

const ICON_TONE_CLASS: Record<MetricTone, string> = {
  default: 'bg-[var(--tone-paper-muted)] text-[var(--tone-ink-muted)]',
  accent: 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]',
  success: 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]',
  warning: 'bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]',
  danger: 'bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]',
};

const STATUS_TEXT_CLASS: Record<MetricTone, string> = {
  default: 'text-[var(--tone-ink-subtle)]',
  accent: 'text-[var(--tone-accent)]',
  success: 'text-[var(--tone-success)]',
  warning: 'text-[var(--tone-warning)]',
  danger: 'text-[var(--tone-danger)]',
};

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  detail,
  statusLabel,
  statusTone = 'default',
  icon: Icon,
  onClick,
}) => {
  const interactiveClasses = onClick
    ? 'cursor-pointer text-left transition-colors hover:border-[var(--tone-border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]'
    : '';

  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">{label}</p>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${ICON_TONE_CLASS[statusTone]}`}
          aria-hidden="true"
        >
          <Icon className="h-4 w-4" strokeWidth={1.8} />
        </span>
      </div>

      <p className="mt-4 tabular-nums text-[30px] font-semibold leading-none tracking-[-0.025em] text-[var(--tone-ink)]">
        {value}
      </p>

      {(detail || statusLabel) && (
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12.5px] leading-snug">
          {statusLabel && (
            <span className={`font-medium ${STATUS_TEXT_CLASS[statusTone]}`}>
              {statusLabel}
            </span>
          )}
          {statusLabel && detail && (
            <span aria-hidden="true" className="text-[var(--tone-border-strong)]">
              ·
            </span>
          )}
          {detail && <span className="text-[var(--tone-ink-muted)]">{detail}</span>}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`flex h-full w-full flex-col justify-between rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-5 ${interactiveClasses}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className="flex h-full flex-col justify-between rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-5">
      {content}
    </div>
  );
};
