import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  Mail,
  Megaphone,
  Search,
  Send,
  Settings2,
  ShieldAlert,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  checkEmailProviderHealth,
} from '../../lib/notifications/notificationService';
import { formatDateShort, formatEAT } from '../../lib/verification';
import type { NotificationItem, NotificationPreferences } from '../../types/eduquench';

type NavTarget = 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications';

type SectionTab =
  | 'inbox'
  | 'announcements'
  | 'reminders'
  | 'delivery_log'
  | 'preferences';

type InboxFilter = 'all' | 'unread' | 'payments' | 'classes' | 'general';

interface NotificationsViewProps {
  onNavigateTab: (tab: NavTarget) => void;
}

const REMINDER_OFFSET_OPTIONS: { minutes: number; label: string }[] = [
  { minutes: 1440, label: '24 hours before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 15, label: '15 minutes before' },
];

export const NotificationsView: React.FC<NotificationsViewProps> = ({ onNavigateTab }) => {
  const {
    state,
    session,
    currentUser,
    markNotificationRead,
    markNotificationsRead,
    updateNotificationPreferences,
    sendAnnouncement,
    scheduleSessionReminders,
  } = useEduquench();

  const activeRole = session?.activeRole || 'student';
  const activeOrgId = session?.activeOrgId || 'org-1';
  const isStaff =
    activeRole === 'teacher' ||
    activeRole === 'school_admin' ||
    activeRole === 'system_admin';
  const isAdmin = activeRole === 'school_admin' || activeRole === 'system_admin';

  const [section, setSection] = useState<SectionTab>('inbox');
  const [inboxFilter, setInboxFilter] = useState<InboxFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Honest email provider health check
  const [emailHealth, setEmailHealth] = useState<{
    checked: boolean;
    reachable: boolean;
    configured: boolean;
    provider: string;
  }>({ checked: false, reachable: false, configured: false, provider: 'resend' });

  useEffect(() => {
    let active = true;
    void checkEmailProviderHealth().then((res) => {
      if (active) setEmailHealth({ checked: true, ...res });
    });
    return () => {
      active = false;
    };
  }, []);

  // Scoped data
  const orgClasses = useMemo(
    () =>
      state.classes.filter((c) => {
        if (c.orgId !== activeOrgId && activeRole !== 'system_admin') return false;
        if (activeRole === 'teacher') {
          return (
            c.teacherId === currentUser?.id ||
            (c.teacherIds || []).includes(currentUser?.id || '')
          );
        }
        return true;
      }),
    [activeOrgId, activeRole, currentUser?.id, state.classes]
  );

  const uniquePrograms = useMemo(
    () => Array.from(new Set(orgClasses.map((c) => c.programName))).filter(Boolean),
    [orgClasses]
  );

  const orgStudents = useMemo(
    () =>
      state.profiles.filter((p) =>
        p.roles.some((r) => r.role === 'student' && (r.orgId === activeOrgId || activeRole === 'system_admin'))
      ),
    [activeOrgId, activeRole, state.profiles]
  );

  const orgParents = useMemo(
    () =>
      state.profiles.filter((p) =>
        p.roles.some((r) => r.role === 'parent' && (r.orgId === activeOrgId || activeRole === 'system_admin'))
      ),
    [activeOrgId, activeRole, state.profiles]
  );

  const userNotifications = useMemo(
    () =>
      currentUser
        ? state.notifications.filter((n) => n.userId === currentUser.id)
        : [],
    [currentUser, state.notifications]
  );

  const unreadCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return userNotifications.filter((n) => {
      if (inboxFilter === 'unread' && n.read) return false;
      if (inboxFilter === 'payments' && n.category !== 'payments') return false;
      if (
        inboxFilter === 'classes' &&
        n.category !== 'classes' &&
        n.category !== 'attendance'
      ) {
        return false;
      }
      if (inboxFilter === 'general' && n.category !== 'general') return false;
      if (q) {
        const hay = `${n.title} ${n.body}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [inboxFilter, searchQuery, userNotifications]);

  // Preferences for current user
  const userPrefs: NotificationPreferences = useMemo(() => {
    if (!currentUser) return DEFAULT_NOTIFICATION_PREFERENCES;
    return (
      state.notificationPreferences?.[currentUser.id] || {
        ...DEFAULT_NOTIFICATION_PREFERENCES,
        pushEnabled: currentUser.notificationsEnabled.push,
        emailEnabled: currentUser.notificationsEnabled.email,
        smsEnabled: currentUser.notificationsEnabled.sms,
        whatsappEnabled: currentUser.notificationsEnabled.whatsapp,
      }
    );
  }, [currentUser, state.notificationPreferences]);

  // Announcements form state
  const [annScope, setAnnScope] = useState<'institution' | 'program' | 'class' | 'students' | 'parents'>(
    isAdmin ? 'institution' : 'class'
  );
  const [annClassId, setAnnClassId] = useState(orgClasses[0]?.id || '');
  const [annProgram, setAnnProgram] = useState(uniquePrograms[0] || '');
  const [annSelectedIds, setAnnSelectedIds] = useState<string[]>([]);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSendEmail, setAnnSendEmail] = useState(false);
  const [annActionTarget, setAnnActionTarget] = useState<'dashboard' | 'reports' | 'chat' | 'notifications'>('notifications');
  const [annSubmitting, setAnnSubmitting] = useState(false);
  const [annFeedback, setAnnFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Reminder scheduler state
  const availableSessions = useMemo(() => {
    const allowedClassIds = new Set(orgClasses.map((c) => c.id));
    return state.sessions.filter((s) => allowedClassIds.has(s.classId));
  }, [orgClasses, state.sessions]);

  const [remSessionId, setRemSessionId] = useState(
    availableSessions.find((s) => s.status === 'scheduled')?.id || availableSessions[0]?.id || ''
  );
  const [remOffsets, setRemOffsets] = useState<number[]>([60, 15]);
  const [remIncludeEmail, setRemIncludeEmail] = useState(false);
  const [remFeedback, setRemFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const selectedSession = availableSessions.find((s) => s.id === remSessionId);

  const handleToggleRecipient = (id: string) => {
    setAnnSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnnFeedback(null);
    setAnnSubmitting(true);
    try {
      const res = await sendAnnouncement({
        scope: annScope,
        classId: annScope === 'class' ? annClassId : undefined,
        programName: annScope === 'program' ? annProgram : undefined,
        recipientIds:
          annScope === 'students' || annScope === 'parents' ? annSelectedIds : undefined,
        title: annTitle,
        body: annBody,
        sendEmail: annSendEmail,
        actionTarget: annActionTarget,
      });
      setAnnFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        setAnnTitle('');
        setAnnBody('');
        setAnnSelectedIds([]);
      }
    } finally {
      setAnnSubmitting(false);
    }
  };

  const handleScheduleReminders = async (e: React.FormEvent) => {
    e.preventDefault();
    setRemFeedback(null);
    const res = await scheduleSessionReminders(remSessionId, remOffsets, remIncludeEmail);
    setRemFeedback({ ok: res.ok, text: res.message });
  };

  const handleToggleOffset = (minutes: number) => {
    setRemOffsets((prev) =>
      prev.includes(minutes) ? prev.filter((m) => m !== minutes) : [...prev, minutes]
    );
  };

  const handleNotificationAction = (item: NotificationItem) => {
    if (!item.read) markNotificationRead(item.id);
    if (item.actionTarget && item.actionTarget !== 'notifications') {
      onNavigateTab(item.actionTarget);
    }
  };

  const deliveryLogs = (state.notificationDeliveryLogs || []).filter(
    (log) => activeRole === 'system_admin' || !log.orgId || log.orgId === activeOrgId
  );

  const visibleSchedules = (state.notificationSchedules || []).filter(
    (sc) => activeRole === 'system_admin' || sc.orgId === activeOrgId
  );

  const sectionTabs: { id: SectionTab; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; staffOnly?: boolean }[] = [
    { id: 'inbox', label: 'Inbox', icon: Bell },
    { id: 'announcements', label: 'Announcements', icon: Megaphone, staffOnly: true },
    { id: 'reminders', label: 'Reminders', icon: CalendarClock, staffOnly: true },
    { id: 'delivery_log', label: 'Delivery log', icon: Mail, staffOnly: true },
    { id: 'preferences', label: 'Preferences', icon: Settings2 },
  ];

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            In-app alerts, class reminders (EAT), and transactional email status
          </p>
          <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
            Notifications
          </h1>
        </div>
        {unreadCount > 0 && section === 'inbox' && (
          <button
            type="button"
            onClick={markNotificationsRead}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 self-start rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-5 text-[13px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)] sm:self-auto"
          >
            <CheckCheck className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
            <span>Mark all read ({unreadCount})</span>
          </button>
        )}
      </div>

      {/* Honest Email Provider Status Strip */}
      <div
        className={`tone-paper flex flex-col gap-2 px-4 py-3 text-[13px] sm:flex-row sm:items-center sm:justify-between sm:px-5 ${
          emailHealth.configured
            ? 'border-[var(--tone-success)]/35'
            : 'border-[var(--tone-warning)]/35'
        }`}
      >
        <div className="flex items-start gap-2.5">
          {emailHealth.configured ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-success)]" strokeWidth={1.8} />
          ) : (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-warning)]" strokeWidth={1.8} />
          )}
          <p className="leading-snug text-[var(--tone-ink-muted)]">
            {emailHealth.checked ? (
              emailHealth.configured ? (
                <>
                  <strong className="font-semibold text-[var(--tone-ink)]">Email delivery ready</strong>{' '}
                  via {emailHealth.provider} server proxy. Emails are tracked in the Delivery log.
                </>
              ) : (
                <>
                  <strong className="font-semibold text-[var(--tone-ink)]">Email provider not configured</strong>{' '}
                  (<span className="font-mono-code text-[12px]">not_configured</span>). In-app notifications
                  work normally; set <span className="font-mono-code text-[12px]">RESEND_API_KEY</span> and{' '}
                  <span className="font-mono-code text-[12px]">EMAIL_FROM</span> on the Node backend to send real emails.
                </>
              )
            ) : (
              'Checking backend email delivery status…'
            )}
          </p>
        </div>
        <span className="shrink-0 text-[12px] font-medium text-[var(--tone-ink-subtle)]">
          In-app: Active
        </span>
      </div>

      {/* Section Navigation */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {sectionTabs
          .filter((t) => !t.staffOnly || isStaff)
          .map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSection(t.id)}
                className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-colors ${
                  section === t.id
                    ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                    : 'border border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.7} />
                <span>{t.label}</span>
                {t.id === 'inbox' && unreadCount > 0 && (
                  <span className="tabular-nums rounded-full bg-[var(--tone-accent)] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                    {unreadCount}
                  </span>
                )}
              </button>
            );
          })}
      </div>

      {/* INBOX TAB */}
      {section === 'inbox' && (
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'unread', label: 'Unread' },
                  { id: 'payments', label: 'Payments' },
                  { id: 'classes', label: 'Classes' },
                  { id: 'general', label: 'General' },
                ] as { id: InboxFilter; label: string }[]
              ).map((flt) => (
                <button
                  key={flt.id}
                  type="button"
                  onClick={() => setInboxFilter(flt.id)}
                  className={`min-h-[36px] shrink-0 rounded-full px-3.5 text-[12.5px] font-medium transition-colors ${
                    inboxFilter === flt.id
                      ? 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)] ring-1 ring-[var(--tone-accent-border)]'
                      : 'border border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)]'
                  }`}
                >
                  {flt.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--tone-ink-subtle)]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notifications…"
                aria-label="Search notifications"
                className="h-10 w-full rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] pl-9 pr-4 text-[13px] text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] focus:outline-none"
              />
            </div>
          </div>

          <div className="tone-paper divide-y divide-[var(--tone-border)] overflow-hidden">
            {filteredNotifications.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Bell className="mx-auto h-6 w-6 text-[var(--tone-ink-subtle)]" strokeWidth={1.5} />
                <p className="mt-2.5 text-[15px] font-semibold text-[var(--tone-ink)]">
                  No notifications found
                </p>
                <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
                  {inboxFilter === 'unread'
                    ? 'You have read all of your notifications.'
                    : 'Payment confirmations, class reminders, overrides, and announcements appear here.'}
                </p>
              </div>
            ) : (
              filteredNotifications.map((item) => {
                const Icon =
                  item.category === 'payments'
                    ? CreditCard
                    : item.category === 'classes' || item.category === 'attendance'
                      ? CalendarClock
                      : item.category === 'security'
                        ? ShieldAlert
                        : Megaphone;
                return (
                  <article
                    key={item.id}
                    className={`flex flex-col gap-3 p-4 transition-colors sm:flex-row sm:items-start sm:justify-between sm:p-5 ${
                      !item.read ? 'bg-[var(--tone-accent-soft)]/30' : ''
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                          item.critical
                            ? 'bg-[var(--tone-warning)]/12 text-[var(--tone-warning)]'
                            : 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                        }`}
                      >
                        <Icon className="h-4.5 w-4.5" strokeWidth={1.7} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[14.5px] font-semibold text-[var(--tone-ink)]">
                            {item.title}
                          </h3>
                          {!item.read && (
                            <span className="h-2 w-2 rounded-full bg-[var(--tone-accent)]" aria-label="Unread" />
                          )}
                          <span className="rounded-full border border-[var(--tone-border)] px-2 py-0.5 text-[11px] font-medium capitalize text-[var(--tone-ink-subtle)]">
                            {item.category || 'general'}
                          </span>
                        </div>
                        <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--tone-ink-muted)]">
                          {item.body}
                        </p>
                        <p className="tabular-nums mt-1.5 text-[12px] text-[var(--tone-ink-subtle)]">
                          {formatDateShort(item.createdAt)} · {formatEAT(item.createdAt)} · via{' '}
                          {item.channel.replace('_', ' ')}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 pl-12 sm:pl-0">
                      {!item.read && (
                        <button
                          type="button"
                          onClick={() => markNotificationRead(item.id)}
                          className="min-h-[38px] rounded-full border border-[var(--tone-border)] px-3.5 text-[12px] font-medium text-[var(--tone-ink-muted)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-ink)]"
                        >
                          Mark read
                        </button>
                      )}
                      {item.actionTarget && item.actionTarget !== 'notifications' && (
                        <button
                          type="button"
                          onClick={() => handleNotificationAction(item)}
                          className="min-h-[38px] rounded-full bg-[var(--tone-accent)] px-4 text-[12px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                        >
                          {item.actionLabel || 'Open'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* ANNOUNCEMENTS COMPOSER (Staff/Admins) */}
      {section === 'announcements' && isStaff && (
        <section className="tone-paper p-5 sm:p-6">
          <div className="border-b border-[var(--tone-border)] pb-4">
            <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
              Send general announcement
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--tone-ink-muted)]">
              In-app notifications are recorded immediately and logged to the immutable audit trail.
              {!isAdmin && ' As a teacher, you can message your assigned classes, students, or linked parents.'}
            </p>
          </div>

          <form onSubmit={handleSendAnnouncement} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ann-scope"
                  className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink)]"
                >
                  Audience scope
                </label>
                <select
                  id="ann-scope"
                  value={annScope}
                  onChange={(e) => {
                    setAnnScope(e.target.value as typeof annScope);
                    setAnnSelectedIds([]);
                  }}
                  className="h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13.5px] text-[var(--tone-ink)]"
                >
                  {isAdmin && <option value="institution">Entire institution</option>}
                  <option value="program">Programme / course</option>
                  <option value="class">Specific class / cohort</option>
                  <option value="students">Selected students</option>
                  <option value="parents">Linked parents / guardians</option>
                </select>
              </div>

              {annScope === 'class' && (
                <div>
                  <label
                    htmlFor="ann-class"
                    className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink)]"
                  >
                    Class
                  </label>
                  <select
                    id="ann-class"
                    value={annClassId}
                    onChange={(e) => setAnnClassId(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13.5px] text-[var(--tone-ink)]"
                  >
                    {orgClasses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {annScope === 'program' && (
                <div>
                  <label
                    htmlFor="ann-program"
                    className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink)]"
                  >
                    Programme
                  </label>
                  <select
                    id="ann-program"
                    value={annProgram}
                    onChange={(e) => setAnnProgram(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13.5px] text-[var(--tone-ink)]"
                  >
                    {uniquePrograms.map((prog) => (
                      <option key={prog} value={prog}>
                        {prog}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label
                  htmlFor="ann-target"
                  className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink)]"
                >
                  Open page when clicked
                </label>
                <select
                  id="ann-target"
                  value={annActionTarget}
                  onChange={(e) =>
                    setAnnActionTarget(e.target.value as typeof annActionTarget)
                  }
                  className="h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13.5px] text-[var(--tone-ink)]"
                >
                  <option value="notifications">Notifications centre</option>
                  <option value="dashboard">Home dashboard</option>
                  <option value="reports">Reports &amp; certificates</option>
                  <option value="chat">Class chat</option>
                </select>
              </div>
            </div>

            {(annScope === 'students' || annScope === 'parents') && (
              <div>
                <p className="mb-2 text-[12.5px] font-medium text-[var(--tone-ink)]">
                  Select {annScope === 'students' ? 'students' : 'parents/guardians'}{' '}
                  {annScope === 'parents' && '(leave unchecked to notify all linked parents)'}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(annScope === 'students' ? orgStudents : orgParents).map((person) => {
                    const selected = annSelectedIds.includes(person.id);
                    return (
                      <button
                        key={person.id}
                        type="button"
                        onClick={() => handleToggleRecipient(person.id)}
                        className={`min-h-[36px] rounded-full border px-3.5 text-[12.5px] font-medium transition-colors ${
                          selected
                            ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                            : 'border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
                        }`}
                      >
                        {person.fullName}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label
                htmlFor="ann-title"
                className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink)]"
              >
                Title
              </label>
              <input
                id="ann-title"
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="e.g. Revision timetable updated for Week 6"
                className="h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13.5px] text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)]"
              />
            </div>

            <div>
              <label
                htmlFor="ann-body"
                className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink)]"
              >
                Message
              </label>
              <textarea
                id="ann-body"
                required
                rows={4}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Write a clear announcement for learners and families…"
                className="w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] p-3.5 text-[13.5px] text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)]"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-[var(--tone-ink-muted)]">
              <input
                type="checkbox"
                checked={annSendEmail}
                onChange={(e) => setAnnSendEmail(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-[var(--tone-accent)]"
              />
              <span>
                Also send email via backend provider (Resend).{' '}
                {!emailHealth.configured && (
                  <span className="font-medium text-[var(--tone-warning)]">
                    Currently not_configured — attempts will be logged honestly as not sent.
                  </span>
                )}
              </span>
            </label>

            {annFeedback && (
              <p
                className={`rounded-xl border px-3.5 py-2.5 text-[13px] font-medium ${
                  annFeedback.ok
                    ? 'border-[var(--tone-success)]/30 bg-[var(--tone-success)]/5 text-[var(--tone-success)]'
                    : 'border-[var(--tone-danger)]/30 bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                }`}
              >
                {annFeedback.text}
              </p>
            )}

            <button
              type="submit"
              disabled={annSubmitting}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[13.5px] font-medium text-white transition-colors hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
            >
              <Send className="h-4 w-4" strokeWidth={1.8} />
              <span>{annSubmitting ? 'Sending…' : 'Send announcement'}</span>
            </button>
          </form>
        </section>
      )}

      {/* REMINDER SCHEDULES (Staff/Admins) */}
      {section === 'reminders' && isStaff && (
        <div className="space-y-5">
          <section className="tone-paper p-5 sm:p-6">
            <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
              Schedule class reminders (EAT)
            </h2>
            <p className="mt-0.5 text-[13px] text-[var(--tone-ink-muted)]">
              Choose reminder windows before a session starts. Cancelled sessions are blocked
              automatically and duplicate reminder keys are prevented.
            </p>

            <form onSubmit={handleScheduleReminders} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="rem-session"
                  className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink)]"
                >
                  Class session
                </label>
                <select
                  id="rem-session"
                  value={remSessionId}
                  onChange={(e) => setRemSessionId(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13.5px] text-[var(--tone-ink)]"
                >
                  {availableSessions.map((ses) => {
                    const cls = state.classes.find((c) => c.id === ses.classId);
                    return (
                      <option key={ses.id} value={ses.id}>
                        {cls?.title || 'Class'} — {ses.title} ({formatDateShort(ses.startsAt)} ·{' '}
                        {formatEAT(ses.startsAt)}) [{ses.status}]
                      </option>
                    );
                  })}
                </select>
                {selectedSession?.status === 'cancelled' && (
                  <p className="mt-1.5 text-[12.5px] font-medium text-[var(--tone-danger)]">
                    This session is cancelled. Reminders cannot be scheduled for cancelled sessions.
                  </p>
                )}
              </div>

              <div>
                <p className="mb-2 text-[12.5px] font-medium text-[var(--tone-ink)]">
                  Reminder offsets
                </p>
                <div className="flex flex-wrap gap-2">
                  {REMINDER_OFFSET_OPTIONS.map((opt) => {
                    const active = remOffsets.includes(opt.minutes);
                    return (
                      <button
                        key={opt.minutes}
                        type="button"
                        onClick={() => handleToggleOffset(opt.minutes)}
                        className={`min-h-[40px] rounded-full border px-4 text-[13px] font-medium transition-colors ${
                          active
                            ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                            : 'border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-[var(--tone-ink-muted)]">
                <input
                  type="checkbox"
                  checked={remIncludeEmail}
                  onChange={(e) => setRemIncludeEmail(e.target.checked)}
                  className="h-4 w-4 rounded accent-[var(--tone-accent)]"
                />
                <span>Include email delivery when backend email provider is configured</span>
              </label>

              {remFeedback && (
                <p
                  className={`rounded-xl border px-3.5 py-2.5 text-[13px] font-medium ${
                    remFeedback.ok
                      ? 'border-[var(--tone-success)]/30 bg-[var(--tone-success)]/5 text-[var(--tone-success)]'
                      : 'border-[var(--tone-danger)]/30 bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                  }`}
                >
                  {remFeedback.text}
                </p>
              )}

              <button
                type="submit"
                disabled={!remSessionId || selectedSession?.status === 'cancelled'}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[13.5px] font-medium text-white disabled:opacity-50"
              >
                <Clock className="h-4 w-4" strokeWidth={1.8} />
                <span>Save reminder schedule</span>
              </button>
            </form>
          </section>

          <section className="tone-paper overflow-hidden">
            <div className="border-b border-[var(--tone-border)] px-5 py-4">
              <h3 className="text-[15px] font-semibold text-[var(--tone-ink)]">
                Active &amp; cancelled reminder schedules
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[13px]">
                <thead className="border-b border-[var(--tone-border)] text-[12px] text-[var(--tone-ink-subtle)]">
                  <tr>
                    <th className="px-5 py-3">Session</th>
                    <th className="px-4 py-3">Offset</th>
                    <th className="px-4 py-3">Trigger time (EAT)</th>
                    <th className="px-4 py-3">Channels</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--tone-border)]">
                  {visibleSchedules.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-[var(--tone-ink-subtle)]">
                        No reminder schedules saved yet.
                      </td>
                    </tr>
                  ) : (
                    visibleSchedules.map((sc) => (
                      <tr key={sc.id}>
                        <td className="px-5 py-3.5 font-medium text-[var(--tone-ink)]">
                          {sc.sessionTitle}
                          <span className="block text-[11.5px] font-normal text-[var(--tone-ink-subtle)]">
                            By {sc.createdByName}
                          </span>
                        </td>
                        <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink-muted)]">
                          {sc.offsetMinutes >= 60 ? `${sc.offsetMinutes / 60}h` : `${sc.offsetMinutes}m`} before
                        </td>
                        <td className="tabular-nums px-4 py-3.5 text-[var(--tone-ink-muted)]">
                          {formatDateShort(sc.scheduledFor)} · {formatEAT(sc.scheduledFor)}
                        </td>
                        <td className="px-4 py-3.5 text-[var(--tone-ink-muted)]">
                          In-app{sc.includeEmail ? ' + Email' : ''}
                        </td>
                        <td className="px-5 py-3.5 capitalize">
                          <span
                            className={`text-[12.5px] font-semibold ${
                              sc.status === 'cancelled'
                                ? 'text-[var(--tone-danger)]'
                                : sc.status === 'sent'
                                  ? 'text-[var(--tone-success)]'
                                  : 'text-[var(--tone-accent)]'
                            }`}
                          >
                            {sc.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* DELIVERY LOG (Staff/Admins) */}
      {section === 'delivery_log' && isStaff && (
        <section className="tone-paper overflow-hidden">
          <div className="border-b border-[var(--tone-border)] px-5 py-4">
            <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              Notification delivery log
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
              Honest record of every in-app and email delivery attempt. No email is marked sent
              unless the provider returned confirmation.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-[13px]">
              <thead className="border-b border-[var(--tone-border)] text-[12px] text-[var(--tone-ink-subtle)]">
                <tr>
                  <th className="px-5 py-3">Subject</th>
                  <th className="px-4 py-3">Channel / Provider</th>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3">Timestamp (EAT)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tone-border)]">
                {deliveryLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-[var(--tone-ink-subtle)]">
                      No delivery attempts recorded yet. Send an announcement to populate delivery tracking.
                    </td>
                  </tr>
                ) : (
                  deliveryLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-5 py-3.5 font-medium text-[var(--tone-ink)]">
                        {log.subject || 'Notification'}
                        {log.errorMessage && (
                          <span className="mt-0.5 block text-[11.5px] font-normal text-[var(--tone-danger)]">
                            {log.errorMessage}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 capitalize text-[var(--tone-ink-muted)]">
                        {log.channel.replace('_', ' ')} · {log.provider}
                      </td>
                      <td className="px-4 py-3.5 text-[var(--tone-ink-muted)]">
                        {log.recipientEmail || log.userId || '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`text-[12px] font-semibold ${
                            log.status === 'delivered' || log.status === 'sent'
                              ? 'text-[var(--tone-success)]'
                              : log.status === 'not_configured'
                                ? 'text-[var(--tone-warning)]'
                                : 'text-[var(--tone-danger)]'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="tabular-nums px-5 py-3.5 text-[var(--tone-ink-subtle)]">
                        {formatDateShort(log.createdAt)} · {formatEAT(log.createdAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* PREFERENCES */}
      {section === 'preferences' && (
        <section className="tone-paper p-5 sm:p-6">
          <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
            Notification preferences
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--tone-ink-muted)]">
            Control which channels and categories you receive. Essential security and account
            verification notices remain deliverable at all times.
          </p>

          <div className="mt-5 divide-y divide-[var(--tone-border)]">
            {(
              [
                {
                  key: 'inAppEnabled',
                  label: 'In-app notifications',
                  desc: 'Show alerts in the dashboard header bell and Notifications centre.',
                },
                {
                  key: 'emailEnabled',
                  label: 'Email notifications',
                  desc: 'Receive copies by email when the school email provider is configured.',
                },
                {
                  key: 'classReminders',
                  label: 'Class reminders',
                  desc: '24h, 1h, and 15m alerts before scheduled lessons (EAT).',
                },
                {
                  key: 'paymentUpdates',
                  label: 'Payment updates',
                  desc: 'Daraja M-Pesa confirmation receipts and refund decisions.',
                },
                {
                  key: 'attendanceUpdates',
                  label: 'Attendance updates',
                  desc: 'Teacher overrides and verified session attendance summaries.',
                },
                {
                  key: 'generalAnnouncements',
                  label: 'General announcements',
                  desc: 'Institution, programme, and class-wide notices from staff.',
                },
              ] as { key: keyof NotificationPreferences; label: string; desc: string }[]
            ).map((pref) => {
              const enabled = userPrefs[pref.key];
              return (
                <div
                  key={pref.key}
                  className="flex min-h-[60px] items-center justify-between gap-4 py-3.5"
                >
                  <div>
                    <p className="text-[14px] font-medium text-[var(--tone-ink)]">{pref.label}</p>
                    <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">{pref.desc}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={enabled}
                    aria-label={pref.label}
                    onClick={() => updateNotificationPreferences({ [pref.key]: !enabled })}
                    className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
                      enabled ? 'bg-[var(--tone-accent)]' : 'bg-[var(--tone-border-strong)]'
                    }`}
                  >
                    <span
                      className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        enabled ? 'left-6' : 'left-1'
                      }`}
                    />
                  </button>
                </div>
              );
            })}

            <div className="flex items-start gap-2.5 pt-4 text-[12.5px] text-[var(--tone-ink-subtle)]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-accent)]" strokeWidth={1.7} />
              <span>
                Security alerts (new device sign-in blocks, account approval changes, and payment
                dispute notices) cannot be muted.
              </span>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
