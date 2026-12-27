import React from 'react';
import {
  BellOff,
  BookOpen,
  CalendarClock,
  ClipboardCheck,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';

export type EmptyStateTone = 'neutral' | 'accent' | 'success' | 'warning';

export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  icon?: LucideIcon;
  variant?: 'primary' | 'secondary';
}

export interface EmptyStateProps {
  /** Lucide icon component representing the empty concept */
  icon: LucideIcon;
  /** Short, clear headline */
  title: string;
  /** Friendly, concise guidance explaining what appears here next */
  description: string;
  /** Visual accent tone for the icon medallion */
  tone?: EmptyStateTone;
  /** `card` wraps in Eduquench paper surface; `inline` sits cleanly inside existing cards/tables */
  variant?: 'card' | 'inline';
  /** Optional primary call-to-action */
  action?: EmptyStateAction;
  /** Optional secondary action */
  secondaryAction?: EmptyStateAction;
  /** Extra spacing or layout classes */
  className?: string;
}

const TONE_CLASSES: Record<EmptyStateTone, string> = {
  neutral:
    'border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/70 text-[var(--tone-ink-subtle)]',
  accent:
    'border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]',
  success:
    'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]',
  warning:
    'border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]',
};

/**
 * Reusable mobile-first empty state following Eduquench's calm editorial language.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  tone = 'neutral',
  variant = 'card',
  action,
  secondaryAction,
  className = '',
}) => {
  const ActionIcon = action?.icon;
  const SecondaryIcon = secondaryAction?.icon;

  return (
    <div
      role="status"
      className={`flex flex-col items-center justify-center text-center ${
        variant === 'card'
          ? 'tone-paper px-6 py-12 sm:px-8 sm:py-14'
          : 'px-6 py-10 sm:py-12'
      } ${className}`}
    >
      <div
        className={`flex h-12 w-12 items-center justify-center rounded-2xl border ${TONE_CLASSES[tone]}`}
      >
        <Icon className="h-5.5 w-5.5" strokeWidth={1.65} aria-hidden="true" />
      </div>

      <h3 className="mt-4 text-[17px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
        {title}
      </h3>
      <p className="mt-1.5 max-w-md text-[13.5px] leading-[1.6] text-[var(--tone-ink-muted)]">
        {description}
      </p>

      {(action || secondaryAction) && (
        <div className="mt-5 flex w-full flex-col items-center justify-center gap-2.5 sm:w-auto sm:flex-row">
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className={`inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full px-5 text-[13.5px] font-medium transition-transform active:scale-[0.98] sm:w-auto ${
                action.variant === 'secondary'
                  ? 'border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] text-[var(--tone-ink)] hover:border-[var(--tone-accent)]'
                  : 'bg-[var(--tone-accent)] text-[var(--tone-ink-on-accent)] hover:bg-[var(--tone-accent-hover)]'
              }`}
            >
              {ActionIcon && <ActionIcon className="h-4 w-4 shrink-0" strokeWidth={1.8} />}
              <span>{action.label}</span>
            </button>
          )}
          {secondaryAction && (
            <button
              type="button"
              onClick={secondaryAction.onClick}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-5 text-[13px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:border-[var(--tone-accent-border)] hover:text-[var(--tone-ink)] sm:w-auto"
            >
              {SecondaryIcon && <SecondaryIcon className="h-4 w-4 shrink-0" strokeWidth={1.7} />}
              <span>{secondaryAction.label}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Eduquench Domain Empty State Presets
// ---------------------------------------------------------------------------

export const NoUpcomingClassesEmpty: React.FC<{
  onBrowseClasses?: () => void;
  variant?: 'card' | 'inline';
}> = ({ onBrowseClasses, variant = 'card' }) => (
  <EmptyState
    icon={CalendarClock}
    tone="accent"
    variant={variant}
    title="No upcoming classes right now"
    description="You are all caught up for now. Your next live lessons will appear here automatically with East Africa Time schedules and M-Pesa access status."
    action={
      onBrowseClasses
        ? { label: 'Browse classes', onClick: onBrowseClasses, icon: BookOpen }
        : undefined
    }
  />
);

export const NoPendingDeviceRequestsEmpty: React.FC<{
  onRefresh?: () => void;
  variant?: 'card' | 'inline';
}> = ({ onRefresh, variant = 'inline' }) => (
  <EmptyState
    icon={ShieldCheck}
    tone="success"
    variant={variant}
    title="All student devices are up to date"
    description="There are no pending device change requests right now. New requests from students will show up here live as soon as they are submitted."
    action={
      onRefresh
        ? { label: 'Check for new requests', onClick: onRefresh, variant: 'secondary' }
        : undefined
    }
  />
);

export const NoAssignedClassesEmpty: React.FC<{
  isAssistant?: boolean;
  onCreateClass?: () => void;
  variant?: 'card' | 'inline';
}> = ({ isAssistant = false, onCreateClass, variant = 'card' }) => (
  <EmptyState
    icon={BookOpen}
    tone="accent"
    variant={variant}
    title={isAssistant ? 'No classes assigned yet' : 'No classes assigned to your account'}
    description={
      isAssistant
        ? 'Once a teacher or school administrator assigns you to support a class, its live attendance monitor will appear here.'
        : 'Once a school administrator assigns you to a class — or you create one in Class Setup — your live roster and attendance codes will appear here.'
    }
    action={
      !isAssistant && onCreateClass
        ? { label: 'Create a class', onClick: onCreateClass, icon: BookOpen }
        : undefined
    }
  />
);

export const NoAttendanceRecordsEmpty: React.FC<{
  onViewClasses?: () => void;
  variant?: 'card' | 'inline';
}> = ({ onViewClasses, variant = 'inline' }) => (
  <EmptyState
    icon={ClipboardCheck}
    tone="neutral"
    variant={variant}
    title="No attendance records yet"
    description="After you join your first live lesson and enter the session code, your verified attendance history will appear right here."
    action={
      onViewClasses
        ? { label: 'View upcoming classes', onClick: onViewClasses, variant: 'secondary' }
        : undefined
    }
  />
);

export const NoNotificationsEmpty: React.FC<{
  filtered?: boolean;
  unreadOnly?: boolean;
  onClearFilters?: () => void;
  variant?: 'card' | 'inline';
  className?: string;
}> = ({ filtered = false, unreadOnly = false, onClearFilters, variant = 'inline', className }) => (
  <EmptyState
    icon={BellOff}
    tone={unreadOnly ? 'success' : 'neutral'}
    variant={variant}
    className={className}
    title={unreadOnly ? 'You are all caught up' : filtered ? 'No matching notifications' : 'No notifications yet'}
    description={
      unreadOnly
        ? 'You have read all of your notifications. New class reminders and updates will appear here automatically.'
        : filtered
          ? 'Try clearing your search or switching filters to see older alerts.'
          : 'M-Pesa receipts, class reminders, attendance overrides, and school announcements will arrive here.'
    }
    action={
      filtered && onClearFilters
        ? { label: 'Show all notifications', onClick: onClearFilters, variant: 'secondary' }
        : undefined
    }
  />
);
