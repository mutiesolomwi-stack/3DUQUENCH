import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, CheckCheck } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { sortNotificationsByRecent } from '../../lib/notifications/notificationService';
import { iosSpringSnappy } from '../../lib/motion';
import { NotificationList } from './NotificationList';
import type { NotificationItem } from '../../types/eduquench';

type NavTarget = 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications';

interface NotificationBellProps {
  onOpenCentre: () => void;
  onNavigate: (target: NavTarget) => void;
}

export const NotificationBell: React.FC<NotificationBellProps> = ({
  onOpenCentre,
  onNavigate,
}) => {
  const { state, currentUser, markNotificationRead, markNotificationsRead } = useEduquench();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const userNotifications = useMemo(
    () =>
      currentUser
        ? sortNotificationsByRecent(
            state.notifications.filter((n) => n.userId === currentUser.id)
          )
        : [],
    [currentUser, state.notifications]
  );

  const unreadCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  const recent = useMemo(() => userNotifications.slice(0, 6), [userNotifications]);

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
          unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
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
            className="tone-paper fixed right-3 top-[68px] z-50 w-[min(372px,calc(100vw-24px))] overflow-hidden shadow-[0_18px_40px_rgba(12,12,10,0.16)] sm:absolute sm:right-0 sm:top-11"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--tone-border)] px-4 py-3">
              <div>
                <p className="text-[14px] font-semibold text-[var(--tone-ink)]">Notifications</p>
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

            <div className="max-h-[360px] overflow-y-auto">
              <NotificationList
                items={recent}
                variant="compact"
                onMarkRead={markNotificationRead}
                onItemAction={handleItemClick}
              />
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
