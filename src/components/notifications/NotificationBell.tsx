import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  CreditCard,
  Megaphone,
  ShieldAlert,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { formatDateShort, formatEAT } from '../../lib/verification';
import { iosSpringSnappy } from '../../lib/motion';
import type { NotificationItem } from '../../types/eduquench';

type NavTarget = 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications';

interface NotificationBellProps {
  onOpenCentre: () => void;
  onNavigate: (target: NavTarget) => void;
}

function getCategoryIcon(category: NotificationItem['category']) {
  if (category === 'payments') return CreditCard;
  if (category === 'classes' || category === 'attendance') return CalendarClock;
  if (category === 'security') return ShieldAlert;
  return Megaphone;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  onOpenCentre,
  onNavigate,
}) => {
  const { state, currentUser, markNotificationRead, markNotificationsRead } = useEduquench();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const userNotifications = currentUser
    ? state.notifications.filter((n) => n.userId === currentUser.id)
    : [];
  const unreadCount = userNotifications.filter((n) => !n.read).length;
  const recent = userNotifications.slice(0, 6);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleItemClick = (item: NotificationItem) => {
    if (!item.read) markNotificationRead(item.id);
    setOpen(false);
    if (item.actionTarget === 'notifications') {
      onOpenCentre();
    } else if (item.actionTarget) {
      onNavigate(item.actionTarget);
    } else {
      onOpenCentre();
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications'
        }
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--tone-ink-muted)] transition-colors hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
      >
        <Bell className="h-4 w-4" strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span className="tabular-nums absolute -right-0.5 -top-0.5 flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--tone-accent)] px-1 text-[10px] font-semibold leading-none text-[var(--tone-ink-on-accent)] ring-2 ring-[var(--tone-paper)]">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label="Recent notifications"
            initial={{ opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={iosSpringSnappy}
            className="tone-paper fixed right-3 top-[68px] z-50 w-[min(360px,calc(100vw-24px))] overflow-hidden shadow-[0_18px_40px_rgba(12,12,10,0.16)] sm:absolute sm:right-0 sm:top-11"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--tone-border)] px-4 py-3">
              <div>
                <p className="text-[14px] font-semibold text-[var(--tone-ink)]">
                  Notifications
                </p>
                <p className="tabular-nums text-[11.5px] text-[var(--tone-ink-subtle)]">
                  {unreadCount} unread
                </p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markNotificationsRead}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded-full px-2.5 text-[12px] font-medium text-[var(--tone-accent)] transition-colors hover:bg-[var(--tone-accent-soft)]"
                >
                  <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Mark all read</span>
                </button>
              )}
            </div>

            <div className="max-h-[340px] divide-y divide-[var(--tone-border)]/70 overflow-y-auto">
              {recent.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <Bell className="mx-auto h-5 w-5 text-[var(--tone-ink-subtle)]" strokeWidth={1.5} />
                  <p className="mt-2 text-[13px] font-medium text-[var(--tone-ink)]">
                    All caught up
                  </p>
                  <p className="mt-0.5 text-[12px] text-[var(--tone-ink-subtle)]">
                    Class reminders, payments, and announcements will appear here.
                  </p>
                </div>
              ) : (
                recent.map((item) => {
                  const Icon = getCategoryIcon(item.category);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => handleItemClick(item)}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--tone-paper-muted)]/60 ${
                        !item.read ? 'bg-[var(--tone-accent-soft)]/35' : ''
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          item.critical
                            ? 'bg-[var(--tone-warning)]/12 text-[var(--tone-warning)]'
                            : 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                        }`}
                      >
                        <Icon className="h-4 w-4" strokeWidth={1.7} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate text-[13px] font-semibold text-[var(--tone-ink)]">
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
                            />
                          )}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-[var(--tone-ink-muted)]">
                          {item.body}
                        </p>
                        <p className="tabular-nums mt-1 text-[11px] text-[var(--tone-ink-subtle)]">
                          {formatDateShort(item.createdAt)} · {formatEAT(item.createdAt)}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="border-t border-[var(--tone-border)] p-2">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenCentre();
                }}
                className="flex min-h-[40px] w-full items-center justify-center rounded-xl text-[13px] font-medium text-[var(--tone-accent)] transition-colors hover:bg-[var(--tone-accent-soft)]"
              >
                Open Notifications centre
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
