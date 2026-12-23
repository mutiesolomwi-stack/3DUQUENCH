import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Ban,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  List,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { sessionRescheduleSchema, sessionScheduleSchema } from '../../lib/schemas/setup';
import {
  buildMonthCalendarCells,
  formatEatDateHeading,
  formatEatRange,
  formatMonthLabel,
  generateSessionSlots,
  getDayOfWeek,
  getTodayEatDate,
  isoToEatDate,
  isoToEatTime,
  WEEKDAY_OPTIONS,
} from '../../lib/eatTime';
import { iosSpringSheet } from '../../lib/motion';
import type { ClassSession, MeetingPlatform } from '../../types/eduquench';

interface SessionScheduleScreenProps {
  classId: string;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

const PLATFORM_LABELS: Record<MeetingPlatform, string> = {
  google_meet: 'Google Meet',
  microsoft_teams: 'Microsoft Teams',
  zoom: 'Zoom',
  custom_link: 'Pasted link',
};

const STATUS_META: Record<
  ClassSession['status'],
  { label: string; colorClass: string }
> = {
  scheduled: { label: 'Scheduled', colorClass: 'text-[var(--tone-accent)]' },
  live: { label: 'Live now', colorClass: 'text-[var(--tone-success)]' },
  closed: { label: 'Completed', colorClass: 'text-[var(--tone-ink-subtle)]' },
  rescheduled: { label: 'Rescheduled', colorClass: 'text-[var(--tone-warning)]' },
  cancelled: { label: 'Cancelled', colorClass: 'text-[var(--tone-danger)]' },
};

type ScheduleFieldErrors = Partial<
  Record<
    'date' | 'startTime' | 'endTime' | 'title' | 'meetingUrl' | 'daysOfWeek' | 'weeksCount',
    string
  >
>;

function mapIssues(issues: { path: PropertyKey[]; message: string }[]): ScheduleFieldErrors {
  const errs: ScheduleFieldErrors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? '') as keyof ScheduleFieldErrors;
    if (key && !errs[key]) errs[key] = issue.message;
  }
  return errs;
}

export const SessionScheduleScreen: React.FC<SessionScheduleScreenProps> = ({
  classId,
  onNotify,
}) => {
  const { state, createSessions, rescheduleSession, cancelSession, restoreSession } =
    useEduquench();

  const cls = state.classes.find((c) => c.id === classId);
  const classSessions = useMemo(
    () =>
      state.sessions
        .filter((s) => s.classId === classId)
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [classId, state.sessions]
  );

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');

  // Calendar month state (anchored in Africa/Nairobi today)
  const todayEat = getTodayEatDate();
  const [calYear, setCalYear] = useState(() => Number(todayEat.slice(0, 4)));
  const [calMonth, setCalMonth] = useState(() => Number(todayEat.slice(5, 7)) - 1);

  // Create session modal
  const [createOpen, setCreateOpen] = useState(false);
  const [date, setDate] = useState(todayEat);
  const [startTime, setStartTime] = useState('16:00');
  const [endTime, setEndTime] = useState('17:15');
  const [title, setTitle] = useState('');
  const [topic, setTopic] = useState('');
  const [meetingPlatform, setMeetingPlatform] = useState<MeetingPlatform>(
    cls?.meetingPlatform ?? 'google_meet'
  );
  const [meetingUrl, setMeetingUrl] = useState(cls?.meetingUrl ?? '');
  const [isRecurring, setIsRecurring] = useState(false);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(() => [getDayOfWeek(todayEat)]);
  const [weeksCount, setWeeksCount] = useState(4);
  const [createErrors, setCreateErrors] = useState<ScheduleFieldErrors>({});
  const [savingCreate, setSavingCreate] = useState(false);

  // Reschedule modal
  const [rescheduleTarget, setRescheduleTarget] = useState<ClassSession | null>(null);
  const [rsDate, setRsDate] = useState(todayEat);
  const [rsStart, setRsStart] = useState('16:00');
  const [rsEnd, setRsEnd] = useState('17:15');
  const [rsTitle, setRsTitle] = useState('');
  const [rsPlatform, setRsPlatform] = useState<MeetingPlatform>('google_meet');
  const [rsUrl, setRsUrl] = useState('');
  const [rsReason, setRsReason] = useState('');
  const [rsErrors, setRsErrors] = useState<ScheduleFieldErrors>({});
  const [savingRs, setSavingRs] = useState(false);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState<ClassSession | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    if (!cls) return;
    setMeetingPlatform(cls.meetingPlatform);
    setMeetingUrl(cls.meetingUrl || '');
  }, [cls]);

  useEffect(() => {
    if (!createOpen && !rescheduleTarget && !cancelTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreateOpen(false);
        setRescheduleTarget(null);
        setCancelTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelTarget, createOpen, rescheduleTarget]);

  const recurrencePreviewCount = useMemo(() => {
    if (!isRecurring || !date || !startTime || !endTime || endTime <= startTime) return 0;
    try {
      return generateSessionSlots({
        date,
        startTime,
        endTime,
        isRecurring: true,
        daysOfWeek,
        weeksCount,
      }).length;
    } catch {
      return 0;
    }
  }, [date, daysOfWeek, endTime, isRecurring, startTime, weeksCount]);

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, ClassSession[]>();
    for (const s of classSessions) {
      const key = isoToEatDate(s.startsAt);
      const list = map.get(key) ?? [];
      list.push(s);
      map.set(key, list);
    }
    return map;
  }, [classSessions]);

  const calendarCells = useMemo(
    () => buildMonthCalendarCells(calYear, calMonth),
    [calMonth, calYear]
  );

  if (!cls) {
    return (
      <div className="tone-paper p-8 text-center">
        <p className="text-[15px] font-medium text-[var(--tone-ink)]">Class not found.</p>
      </div>
    );
  }

  const toggleDay = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateErrors({});

    const parsed = sessionScheduleSchema.safeParse({
      date,
      startTime,
      endTime,
      title,
      topic,
      meetingPlatform,
      meetingUrl,
      isRecurring,
      daysOfWeek,
      weeksCount: Number(weeksCount),
    });

    if (!parsed.success) {
      setCreateErrors(mapIssues(parsed.error.issues));
      return;
    }

    setSavingCreate(true);
    const res = await createSessions(cls.id, parsed.data);
    setSavingCreate(false);
    if (res.ok) {
      setCreateOpen(false);
      setTitle('');
      setTopic('');
      setIsRecurring(false);
      onNotify('success', res.message);
    } else {
      onNotify('error', res.message);
    }
  };

  const openReschedule = (ses: ClassSession) => {
    setRescheduleTarget(ses);
    setRsDate(isoToEatDate(ses.startsAt) || todayEat);
    setRsStart(isoToEatTime(ses.startsAt));
    setRsEnd(isoToEatTime(ses.endsAt));
    setRsTitle(ses.title);
    setRsPlatform(ses.meetingPlatform);
    setRsUrl(ses.meetingUrl || cls.meetingUrl || '');
    setRsReason('');
    setRsErrors({});
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setRsErrors({});

    const parsed = sessionRescheduleSchema.safeParse({
      date: rsDate,
      startTime: rsStart,
      endTime: rsEnd,
      title: rsTitle,
      meetingPlatform: rsPlatform,
      meetingUrl: rsUrl,
      reason: rsReason,
    });

    if (!parsed.success) {
      setRsErrors(mapIssues(parsed.error.issues));
      return;
    }

    setSavingRs(true);
    const res = await rescheduleSession(rescheduleTarget.id, parsed.data);
    setSavingRs(false);
    if (res.ok) {
      setRescheduleTarget(null);
      onNotify('success', res.message);
    } else {
      onNotify('error', res.message);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    const res = await cancelSession(cancelTarget.id, cancelReason);
    setCancelTarget(null);
    setCancelReason('');
    onNotify(res.ok ? 'success' : 'error', res.message);
  };

  const handleRestore = async (ses: ClassSession) => {
    const res = await restoreSession(ses.id);
    onNotify(res.ok ? 'success' : 'error', res.message);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(calYear, calMonth + delta, 1));
    setCalYear(next.getUTCFullYear());
    setCalMonth(next.getUTCMonth());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            {cls.academicLevel} · {cls.subject} · All times in East Africa Time (EAT)
          </p>
          <h1 className="font-greeting mt-1 text-[34px] leading-tight text-[var(--tone-ink)] sm:text-[42px]">
            {cls.title}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => {
            setDate(todayEat);
            setDaysOfWeek([getDayOfWeek(todayEat)]);
            setCreateErrors({});
            setCreateOpen(true);
          }}
          className="inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium whitespace-nowrap text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] sm:self-auto"
        >
          <Plus className="h-4 w-4" strokeWidth={1.9} />
          <span>Schedule session</span>
        </button>
      </div>

      {/* View Switcher (List / Calendar) */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="tabular-nums text-[13.5px] text-[var(--tone-ink-muted)]">
          {classSessions.length} session{classSessions.length === 1 ? '' : 's'} total
        </p>

        <div
          className="inline-flex items-center gap-1 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] p-1"
          role="tablist"
          aria-label="Session view layout"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'list'}
            onClick={() => setViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
              viewMode === 'list'
                ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
            }`}
          >
            <List className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>List</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'calendar'}
            onClick={() => setViewMode('calendar')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
              viewMode === 'calendar'
                ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
            }`}
          >
            <Calendar className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Calendar</span>
          </button>
        </div>
      </div>

      {/* Empty State */}
      {classSessions.length === 0 ? (
        <section className="tone-paper flex flex-col items-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]">
            <Calendar className="h-6 w-6" strokeWidth={1.6} />
          </div>
          <h2 className="mt-4 text-[19px] font-semibold text-[var(--tone-ink)]">
            No sessions yet – Schedule your first lesson
          </h2>
          <p className="mt-1.5 max-w-md text-[14px] text-[var(--tone-ink-muted)]">
            Add a single lesson or create a recurring weekly timetable in East Africa Time so
            students know when to join.
          </p>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-white"
          >
            <Plus className="h-4 w-4" strokeWidth={1.9} />
            <span>Schedule session</span>
          </button>
        </section>
      ) : viewMode === 'list' ? (
        <section className="tone-paper overflow-hidden">
          <div className="divide-y divide-[var(--tone-border)]">
            {classSessions.map((ses) => {
              const meta = STATUS_META[ses.status];
              const dateKey = isoToEatDate(ses.startsAt);
              return (
                <div
                  key={ses.id}
                  className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                      <span className={`font-semibold ${meta.colorClass}`}>{meta.label}</span>
                      <span aria-hidden="true" className="text-[var(--tone-ink-subtle)]">
                        ·
                      </span>
                      <span className="tabular-nums text-[var(--tone-ink-muted)]">
                        {formatEatDateHeading(dateKey)}
                      </span>
                      <span aria-hidden="true" className="text-[var(--tone-ink-subtle)]">
                        ·
                      </span>
                      <span className="tabular-nums text-[var(--tone-ink-subtle)]">
                        {formatEatRange(ses.startsAt, ses.endsAt)}
                      </span>
                    </div>

                    <h3
                      className={`mt-1 text-[16px] font-semibold tracking-[-0.01em] ${
                        ses.status === 'cancelled'
                          ? 'text-[var(--tone-ink-subtle)] line-through'
                          : 'text-[var(--tone-ink)]'
                      }`}
                    >
                      {ses.title}
                    </h3>

                    <p className="mt-0.5 text-[13px] text-[var(--tone-ink-muted)]">
                      {PLATFORM_LABELS[ses.meetingPlatform]} · {ses.durationMinutes} min
                      {ses.topic ? ` · ${ses.topic}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {ses.meetingUrl && ses.status !== 'cancelled' && (
                      <a
                        href={ses.meetingUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.7} />
                        <span>Link</span>
                      </a>
                    )}

                    {ses.status !== 'closed' && ses.status !== 'cancelled' && (
                      <>
                        <button
                          type="button"
                          onClick={() => openReschedule(ses)}
                          className="inline-flex h-9 items-center rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                        >
                          Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCancelTarget(ses);
                            setCancelReason('');
                          }}
                          className="inline-flex h-9 items-center gap-1 rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink-muted)] hover:border-[var(--tone-danger)] hover:text-[var(--tone-danger)]"
                        >
                          <Ban className="h-3.5 w-3.5" strokeWidth={1.7} />
                          <span>Cancel</span>
                        </button>
                      </>
                    )}

                    {ses.status === 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => void handleRestore(ses)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.7} />
                        <span>Restore</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        /* Month Calendar View (EAT Africa/Nairobi) */
        <section className="tone-paper overflow-hidden p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
              {formatMonthLabel(calYear, calMonth)}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--tone-border)] text-[var(--tone-ink)] hover:bg-[var(--tone-paper-muted)]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalYear(Number(todayEat.slice(0, 4)));
                  setCalMonth(Number(todayEat.slice(5, 7)) - 1);
                }}
                className="h-9 rounded-full border border-[var(--tone-border)] px-3 text-[12.5px] font-medium text-[var(--tone-ink)] hover:bg-[var(--tone-paper-muted)]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--tone-border)] text-[var(--tone-ink)] hover:bg-[var(--tone-paper-muted)]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-7 border-b border-[var(--tone-border)] pb-2 text-center text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-[var(--tone-border)]/70 border-b border-l border-r border-[var(--tone-border)]/70">
                {calendarCells.map((cell) => {
                  const daySessions = sessionsByDate.get(cell.date) ?? [];
                  const isToday = cell.date === todayEat;
                  return (
                    <div
                      key={cell.date}
                      className={`min-h-[96px] p-2 ${
                        cell.inMonth
                          ? 'bg-[var(--tone-paper)]'
                          : 'bg-[var(--tone-paper-muted)]/35 opacity-60'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`tabular-nums inline-flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-medium ${
                            isToday
                              ? 'bg-[var(--tone-accent)] text-white'
                              : 'text-[var(--tone-ink-muted)]'
                          }`}
                        >
                          {cell.dayNumber}
                        </span>
                      </div>
                      <div className="mt-1.5 space-y-1">
                        {daySessions.map((ses) => (
                          <button
                            key={ses.id}
                            type="button"
                            onClick={() =>
                              ses.status === 'cancelled' || ses.status === 'closed'
                                ? undefined
                                : openReschedule(ses)
                            }
                            className={`block w-full truncate rounded-lg border px-2 py-1 text-left text-[11px] font-medium transition-colors ${
                              ses.status === 'cancelled'
                                ? 'border-[var(--tone-border)] text-[var(--tone-ink-subtle)] line-through'
                                : 'border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] text-[var(--tone-accent)] hover:border-[var(--tone-accent)]'
                            }`}
                          >
                            {isoToEatTime(ses.startsAt)} {ses.title}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Create Session Modal (single or weekly recurring) */}
      <AnimatePresence>
        {createOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCreateOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="schedule-session-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          >
            <motion.form
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleCreate(e)}
              noValidate
              className="tone-paper max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                    {cls.title} · EAT (Africa/Nairobi)
                  </p>
                  <h2
                    id="schedule-session-title"
                    className="mt-0.5 text-[21px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]"
                  >
                    Schedule lesson session
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  aria-label="Close modal"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Lesson title <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                  </span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Algebra & Simultaneous Equations"
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    {isRecurring ? 'Start date' : 'Date'}
                  </span>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {createErrors.date && (
                    <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                      {createErrors.date}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Start time (EAT)
                  </span>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    End time (EAT)
                  </span>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {createErrors.endTime && (
                    <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                      {createErrors.endTime}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Meeting platform
                  </span>
                  <select
                    value={meetingPlatform}
                    onChange={(e) => setMeetingPlatform(e.target.value as MeetingPlatform)}
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  >
                    <option value="google_meet">Google Meet</option>
                    <option value="microsoft_teams">Microsoft Teams</option>
                    <option value="zoom">Zoom</option>
                    <option value="custom_link">Pasted link</option>
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Meeting URL
                  </span>
                  <input
                    type="url"
                    value={meetingUrl}
                    onChange={(e) => setMeetingUrl(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {createErrors.meetingUrl && (
                    <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                      {createErrors.meetingUrl}
                    </span>
                  )}
                </label>

                {/* Simple Weekly Recurrence */}
                <div className="rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-4 sm:col-span-2">
                  <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] font-medium text-[var(--tone-ink)]">
                    <input
                      type="checkbox"
                      checked={isRecurring}
                      onChange={(e) => setIsRecurring(e.target.checked)}
                      className="h-4 w-4 accent-[var(--tone-accent)]"
                    />
                    <span>Repeat weekly</span>
                  </label>

                  {isRecurring && (
                    <div className="mt-3.5 space-y-3">
                      <div className="flex flex-wrap gap-1.5">
                        {WEEKDAY_OPTIONS.map((w) => {
                          const selected = daysOfWeek.includes(w.day);
                          return (
                            <button
                              key={w.day}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleDay(w.day)}
                              className={`h-9 min-w-[46px] rounded-full border px-3 text-[12.5px] font-medium transition-colors ${
                                selected
                                  ? 'border-[var(--tone-accent)] bg-[var(--tone-accent)] text-white'
                                  : 'border-[var(--tone-border-strong)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)]'
                              }`}
                            >
                              {w.short}
                            </button>
                          );
                        })}
                      </div>
                      {createErrors.daysOfWeek && (
                        <span className="block text-[12.5px] text-[var(--tone-danger)]">
                          {createErrors.daysOfWeek}
                        </span>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="flex items-center gap-2 text-[13px] text-[var(--tone-ink-muted)]">
                          <span>Repeat for</span>
                          <input
                            type="number"
                            min={1}
                            max={12}
                            value={weeksCount}
                            onChange={(e) => setWeeksCount(Number(e.target.value) || 1)}
                            className="tabular-nums h-9 w-16 rounded-lg border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-2 text-center text-[13.5px] text-[var(--tone-ink)]"
                          />
                          <span>weeks</span>
                        </label>
                        <p className="tabular-nums text-[12.5px] font-medium text-[var(--tone-accent)]">
                          Creates {recurrencePreviewCount} session
                          {recurrencePreviewCount === 1 ? '' : 's'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="h-10 rounded-full border border-[var(--tone-border)] px-5 text-[13.5px] font-medium text-[var(--tone-ink-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCreate}
                  className="h-10 rounded-full bg-[var(--tone-accent)] px-6 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                >
                  {savingCreate
                    ? 'Scheduling…'
                    : isRecurring && recurrencePreviewCount > 1
                      ? `Schedule ${recurrencePreviewCount} sessions`
                      : 'Schedule session'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reschedule Modal */}
      <AnimatePresence>
        {rescheduleTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setRescheduleTarget(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reschedule-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleReschedule(e)}
              noValidate
              className="tone-paper w-full max-w-md space-y-3.5 p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id="reschedule-title" className="text-[19px] font-semibold text-[var(--tone-ink)]">
                  Reschedule session
                </h2>
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  aria-label="Close modal"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <label className="block">
                <span className="mb-1 block text-[13px] font-medium text-[var(--tone-ink)]">Title</span>
                <input
                  type="text"
                  value={rsTitle}
                  onChange={(e) => setRsTitle(e.target.value)}
                  className="h-10 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base sm:text-[14px]"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[13px] font-medium text-[var(--tone-ink)]">New date</span>
                <input
                  type="date"
                  value={rsDate}
                  onChange={(e) => setRsDate(e.target.value)}
                  className="tabular-nums h-10 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base sm:text-[14px]"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Start (EAT)
                  </span>
                  <input
                    type="time"
                    value={rsStart}
                    onChange={(e) => setRsStart(e.target.value)}
                    className="tabular-nums h-10 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base sm:text-[14px]"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-[13px] font-medium text-[var(--tone-ink)]">
                    End (EAT)
                  </span>
                  <input
                    type="time"
                    value={rsEnd}
                    onChange={(e) => setRsEnd(e.target.value)}
                    className="tabular-nums h-10 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base sm:text-[14px]"
                  />
                </label>
              </div>
              {rsErrors.endTime && (
                <p className="text-[12.5px] text-[var(--tone-danger)]">{rsErrors.endTime}</p>
              )}

              <label className="block">
                <span className="mb-1 block text-[13px] font-medium text-[var(--tone-ink)]">
                  Reason <span className="font-normal text-[var(--tone-ink-subtle)]">(optional, logged)</span>
                </span>
                <input
                  type="text"
                  value={rsReason}
                  onChange={(e) => setRsReason(e.target.value)}
                  placeholder="e.g. Moved to avoid school assembly"
                  className="h-10 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base sm:text-[14px]"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="h-10 rounded-full border border-[var(--tone-border)] px-4 text-[13px] font-medium text-[var(--tone-ink-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingRs}
                  className="h-10 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white"
                >
                  {savingRs ? 'Saving…' : 'Save new time'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Cancel Session Confirmation */}
      <AnimatePresence>
        {cancelTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCancelTarget(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cancel-session-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper w-full max-w-md space-y-4 p-6"
            >
              <div>
                <h2
                  id="cancel-session-title"
                  className="text-[19px] font-semibold text-[var(--tone-ink)]"
                >
                  Cancel “{cancelTarget.title}”?
                </h2>
                <p className="mt-1.5 text-[13.5px] text-[var(--tone-ink-muted)]">
                  Cancelled sessions are excluded from student attendance percentages and logged in
                  the audit trail.
                </p>
              </div>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason (optional, e.g. Public holiday)"
                className="h-10 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base sm:text-[14px]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="h-10 rounded-full border border-[var(--tone-border)] px-4 text-[13px] font-medium text-[var(--tone-ink-muted)]"
                >
                  Keep session
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmCancel()}
                  className="h-10 rounded-full bg-[var(--tone-danger)] px-5 text-[13px] font-medium text-white"
                >
                  Cancel session
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
