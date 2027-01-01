import React, { useMemo } from 'react';
import { ArrowRight, CheckCheck, Megaphone, X } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { sortNotificationsByRecent } from '../../lib/notifications/notificationService';
import { formatDateShort, formatEAT } from '../../lib/verification';
import type { NotificationItem } from '../../types/eduquench';

type NavTarget = 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications';

interface AnnouncementBannerCardProps {
  onNavigate: (target: NavTarget) => void;
}

export const AnnouncementBannerCard: React.FC<AnnouncementBannerCardProps> = ({
  onNavigate,
}) => {
  const { state, currentUser, markNotificationRead } = useEduquench();

  const unreadAnnouncements = useMemo(() => {
    if (!currentUser) return [];
    const list = state.notifications.filter(
      (n) =>
        n.userId === currentUser.id &&
        !n.read &&
        (n.eventType?.toLowerCase().startsWith('announcement') ||
          (n.category === 'general' && n.classId))
    );
    return sortNotificationsByRecent(list);
  }, [currentUser, state.notifications]);

  if (unreadAnnouncements.length === 0) return null;

  const visible = unreadAnnouncements.slice(0, 2);
  const remainingCount = unreadAnnouncements.length - visible.length;

  const handleOpen = (item: NotificationItem) => {
    markNotificationRead(item.id);
    if (item.actionTarget && item.actionTarget !== 'dashboard') {
      onNavigate(item.actionTarget);
    } else {
      onNavigate('notifications');
    }
  };

  const handleDismissAll = () => {
    for (const item of unreadAnnouncements) {
      markNotificationRead(item.id);
    }
  };

  return (
    <section
      aria-label="New announcements"
      role="status"
      className="mb-6 rounded-2xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)]/55 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--tone-accent)] text-[var(--tone-ink-on-accent)]">
            <Megaphone className="h-3.5 w-3.5" strokeWidth={1.9} />
          </span>
          <h2 className="text-[14px] font-semibold text-[var(--tone-ink)]">
            New announcement{unreadAnnouncements.length > 1 ? `s (${unreadAnnouncements.length})` : ''}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          {unreadAnnouncements.length > 1 && (
            <button
              type="button"
              onClick={handleDismissAll}
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-[var(--tone-accent)] transition-colors hover:bg-[var(--tone-paper-solid)]/70"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>Mark all read</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('notifications')}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--tone-accent-border)] bg-[var(--tone-paper-solid)] px-3 py-1 text-[12px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)]"
          >
            <span>View alerts</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="mt-3 space-y-2.5">
        {visible.map((item) => (
          <div
            key={item.id}
            className="flex items-start justify-between gap-3 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-4 py-3"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <p className="text-[13.5px] font-semibold text-[var(--tone-ink)]">{item.title}</p>
                <span className="tabular-nums text-[11.5px] text-[var(--tone-ink-subtle)]">
                  {formatDateShort(item.createdAt)} · {formatEAT(item.createdAt)}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-[var(--tone-ink-muted)]">
                {item.body}
              </p>
              <button
                type="button"
                onClick={() => handleOpen(item)}
                className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
              >
                <span>{item.actionLabel || 'Open notification'}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => markNotificationRead(item.id)}
              aria-label={`Dismiss announcement ${item.title}`}
              title="Mark as read"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] transition-colors hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {remainingCount > 0 && (
        <p className="mt-2.5 text-[12px] text-[var(--tone-ink-muted)]">
          +{remainingCount} more unread announcement{remainingCount > 1 ? 's' : ''} in Alerts.
        </p>
      )}
    </section>
  );
};
