import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  XCircle,
} from 'lucide-react';

export type SemanticTone = 'success' | 'warning' | 'danger' | 'accent' | 'neutral';

interface StatusTextProps {
  tone: SemanticTone;
  label: string;
  compact?: boolean;
}

const TONE_CLASS: Record<SemanticTone, string> = {
  success: 'text-[var(--tone-success)]',
  warning: 'text-[var(--tone-warning)]',
  danger: 'text-[var(--tone-danger)]',
  accent: 'text-[var(--tone-accent)]',
  neutral: 'text-[var(--tone-ink-muted)]',
};

const TONE_ICON: Record<SemanticTone, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  success: CheckCircle2,
  warning: Clock,
  danger: XCircle,
  accent: Info,
  neutral: AlertCircle,
};

/**
 * Accessible semantic status label pairing an explicit icon and readable text.
 * Keeps dashboard rows and drawers calm and free of cluttered pill enclosures.
 */
export const StatusText: React.FC<StatusTextProps> = ({ tone, label, compact = false }) => {
  const Icon = TONE_ICON[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap font-medium ${TONE_CLASS[tone]} ${
        compact ? 'text-[12px]' : 'text-[12.5px]'
      }`}
    >
      <Icon className={compact ? 'h-3.5 w-3.5 shrink-0' : 'h-3.5 w-3.5 shrink-0'} strokeWidth={1.9} />
      <span>{label}</span>
    </span>
  );
};
