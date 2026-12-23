import React from 'react';

interface SummaryStatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  tone?: 'default' | 'accent' | 'success' | 'warning';
}

const TONE_ICON_CLASS: Record<NonNullable<SummaryStatCardProps['tone']>, string> = {
  default: 'text-[var(--tone-ink-subtle)]',
  accent: 'text-[var(--tone-accent)]',
  success: 'text-[var(--tone-success)]',
  warning: 'text-[var(--tone-warning)]',
};

export const SummaryStatCard: React.FC<SummaryStatCardProps> = ({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'default',
}) => (
  <div className="tone-paper p-5">
    <div className="flex items-start justify-between gap-2">
      <p className="text-[13px] text-[var(--tone-ink-subtle)]">{label}</p>
      {Icon && (
        <Icon className={`h-4 w-4 shrink-0 ${TONE_ICON_CLASS[tone]}`} strokeWidth={1.7} />
      )}
    </div>
    <p className="mt-1 tabular-nums text-[30px] font-semibold tracking-[-0.02em] text-[var(--tone-ink)] sm:text-[32px]">
      {value}
    </p>
    {hint && (
      <p className="mt-1 text-[12.5px] leading-snug text-[var(--tone-ink-muted)]">{hint}</p>
    )}
  </div>
);
