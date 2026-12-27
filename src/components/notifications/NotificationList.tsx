import React from 'react';
import { Check } from 'lucide-react';
import {
  formatNotificationTime,
  getNotificationMeta,
  sortNotificationsByRecent,
  type NotificationVisualTone,
} from '../../lib/notifications/notificationService';
import { NoNotificationsEmpty } from '../ui/EmptyState';
import { SkeletonList } from '../ui/Skeleton';
import type { NotificationItem } from '../../types/eduquench';

const TONE_BADGE_CLASSES: Record<NotificationVisualTone, string> = {
  accent:
    'border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]',
  success:
    'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]',
  warning:
    'border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]',
  danger:
    'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]',
  neutral:
    'border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/70 text-[var(--tone-ink-subtle)]',
};

export interface NotificationListProps {
  items: NotificationItem[];
  variant?: 'compact' | 'full';
  isLoading?: boolean;
  emptyFiltered?: boolean;
  emptyUnreadOnly?: boolean;
  onClearFilters?: () => void;
  onMarkRead: (notificationId: string) => void;
  onItemAction?: (item: NotificationItem) => void;
}

/**
 * Reusable mobile-first notification list shared between the header bell dropdown
 * (`variant="compact"`) and the dedicated Notifications Centre (`variant="full"`).
 */
export const NotificationList: React.FC<NotificationListProps> = ({
  items,
  variant = 'full',
  isLoading = false,
  emptyFiltered = false,
  emptyUnreadOnly = false,
  onClearFilters,
  onMarkRead,
  onItemAction,
}) => {
  if (isLoading && items.length === 0) {
    return (
      <SkeletonList
        rows={variant === 'compact' ? 3 : 5}
        showAvatar
        showAction={variant === 'full'}
        className="border-0 shadow-none"
      />
    );
  }

  const ordered = sortNotificationsByRecent(items);

  if (ordered.length === 0) {
    return (
      <NoNotificationsEmpty
        variant="inline"
        filtered={emptyFiltered}
        unreadOnly={emptyUnreadOnly}
        onClearFilters={onClearFilters}
        className={variant === 'compact' ? 'px-4 py-8' : undefined}
      />
    );
  }

  if (variant === 'compact') {
    return (
      <div className="divide-y divide-[var(--tone-border)]/70">
        {ordered.map((item) => {
          const meta = getNotificationMeta(item);
          const Icon = meta.icon;
          return (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              onClick={() => (onItemAction ? onItemAction(item) : onMarkRead(item.id))}
              className={`relative flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--tone-paper-muted)]/60 focus-visible:bg-[var(--tone-paper-muted)]/60 focus-visible:outline-none ${
                !item.read ? 'bg-[var(--tone-accent-soft)]/35' : ''
              }`}
            >
              {!item.read && (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-[3px] bg-[var(--tone-accent)]"
                />
              )}
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${TONE_BADGE_CLASSES[meta.tone]}`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p
                    className={`truncate text-[13px] ${
                      !item.read
                        ? 'font-semibold text-[var(--tone-ink)]'
                        : 'font-medium text-[var(--tone-ink-muted)]'
                    }`}
                  >
                    {item.title}
                  </p>
                  {!item.read ? (
                    <span
                      className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[var(--tone-accent)]"
                      aria-label="Unread"
                    />
                  ) : (
                    <Check
                      className="mt-1 h-3 w-3 shrink-0 text-[var(--tone-ink-subtle)]"
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  )}
                </div>
                <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-[var(--tone-ink-muted)]">
                  {item.body}
                </p>
                <p className="tabular-nums mt-1 text-[11px] text-[var(--tone-ink-subtle)]">
                  {meta.label} · {formatNotificationTime(item.createdAt)}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="divide-y divide-[var(--tone-border)]">
      {ordered.map((item) => {
        const meta = getNotificationMeta(item);
        const Icon = meta.icon;
        return (
          <article
            key={item.id}
            className={`relative flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-start sm:justify-between sm:p-5 ${
              !item.read ? 'bg-[var(--tone-accent-soft)]/28' : ''
            }`}
          >
            {!item.read && (
              <span
                aria-hidden="true"
                className="absolute inset-y-0 left-0 w-[3px] bg-[var(--tone-accent)]"
              />
            )}
            <div className="flex min-w-0 flex-1 items-start gap-3.5">
              <span
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${TONE_BADGE_CLASSES[meta.tone]}`}
              >
                <Icon className="h-4.5 w-4.5" strokeWidth={1.75} aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3
                    className={`text-[14.5px] ${
                      !item.read
                        ? 'font-semibold text-[var(--tone-ink)]'
                        : 'font-medium text-[var(--tone-ink)]/90'
                    }`}
                  >
                    {item.title}
                  </h3>
                  {!item.read && (
                    <span
                      className="h-2 w-2 rounded-full bg-[var(--tone-accent)]"
                      aria-label="Unread"
                    />
                  )}
                  <span className="rounded-full border border-[var(--tone-border)] px-2 py-0.5 text-[11px] font-medium text-[var(--tone-ink-subtle)]">
                    {meta.label}
                  </span>
                </div>
                <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--tone-ink-muted)]">
                  {item.body}
                </p>
                <p className="tabular-nums mt-1.5 text-[12px] text-[var(--tone-ink-subtle)]">
                  {formatNotificationTime(item.createdAt)} · via{' '}
                  {item.channel.replace('_', ' ')}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2 pl-12 sm:pl-0">
              {!item.read && (
                <button
                  type="button"
                  onClick={() => onMarkRead(item.id)}
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:border-[var(--tone-accent)] hover:text-[var(--tone-ink)]"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>Mark read</span>
                </button>
              )}
              {item.actionTarget && item.actionTarget !== 'notifications' && onItemAction && (
                <button
                  type="button"
                  onClick={() => onItemAction(item)}
                  className="min-h-[38px] rounded-full bg-[var(--tone-accent)] px-4 text-[12px] font-medium text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)]"
                >
                  {item.actionLabel || 'Open'}
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
};
