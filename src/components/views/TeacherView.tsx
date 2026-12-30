import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Check,
  ExternalLink,
  KeyRound,
  Link2,
  Megaphone,
  MessageSquare,
  Pencil,
  Percent,
  Radio,
  Send,
  Settings2,
  ShieldAlert,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { SummaryStatCard } from '../dashboard/SummaryStatCard';
import { TeacherLiveAttendancePanel } from '../dashboard/TeacherLiveAttendancePanel';
import { TeacherLiveCodePanel } from '../attendance/TeacherLiveCodePanel';
import { AttendanceEventsFeed } from '../attendance/AttendanceEventsFeed';
import { OverrideDialog } from '../attendance/OverrideDialog';
import { DeviceApprovalQueue } from '../device/DeviceApprovalQueue';
import { NoAssignedClassesEmpty } from '../ui/EmptyState';
import { TeacherDashboardSkeleton } from '../ui/Skeleton';
import {
  buildLiveRosterRows,
  computeSessionSummary,
  filterClassesForRole,
  subscribeToDashboardRealtime,
} from '../../lib/dashboard/dashboardService';
import { formatDateShort, formatEAT } from '../../lib/verification';
import { useOnlineStatus } from '../../lib/pwa';
import type {
  AttendanceRecord,
  ChatMessage,
  ClassCourse,
  MeetingPlatform,
} from '../../types/eduquench';

function isSafeHttpUrl(raw?: string): boolean {
  if (!raw?.trim()) return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

interface TeacherViewProps {
  isLoading?: boolean;
  onOpenSetup?: () => void;
}

export const TeacherView: React.FC<TeacherViewProps> = ({ isLoading = false, onOpenSetup }) => {
  const {
    state,
    session,
    currentUser,
    refreshWorkspaceData,
    toggleSessionWindow,
    overrideAttendance,
    resolveReview,
    updateClassRules,
    updateLessonDetails,
    sendChatMessage,
    sendAnnouncement,
    approveRefundStage,
  } = useEduquench();

  const isOnline = useOnlineStatus();
  const activeOrgId = session?.activeOrgId || state.organizations[0]?.id || 'org-1';
  const isAssistant = session?.activeRole === 'assistant';
  const myClasses = useMemo(
    () =>
      filterClassesForRole(
        state.classes,
        currentUser?.id,
        session?.activeRole,
        activeOrgId
      ),
    [state.classes, currentUser?.id, session?.activeRole, activeOrgId]
  );

  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const activeClass =
    myClasses.find((c) => c.id === selectedClassId) ?? myClasses[0] ?? state.classes[0];

  const classSessions = useMemo(
    () =>
      activeClass
        ? state.sessions
            .filter((s) => s.classId === activeClass.id)
            .sort((a, b) => {
              if (a.windowOpen !== b.windowOpen) return a.windowOpen ? -1 : 1;
              if (a.status === 'live' && b.status !== 'live') return -1;
              if (b.status === 'live' && a.status !== 'live') return 1;
              return new Date(b.startsAt).getTime() - new Date(a.startsAt).getTime();
            })
        : [],
    [state.sessions, activeClass]
  );

  const liveSession =
    classSessions.find((s) => s.windowOpen || s.status === 'live') ??
    classSessions[0] ??
    state.sessions[0];

  const [refreshNonce, setRefreshNonce] = useState(0);
  const [overrideTarget, setOverrideTarget] = useState<AttendanceRecord | null>(null);
  const [overrideNotice, setOverrideNotice] = useState('');
  const [showRules, setShowRules] = useState(false);

  // Edit lesson & joining link modal state
  const [editingLesson, setEditingLesson] = useState<ClassCourse | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editSchedule, setEditSchedule] = useState('');
  const [editPlatform, setEditPlatform] = useState<MeetingPlatform>('google_meet');
  const [editMeetingUrl, setEditMeetingUrl] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editBanner, setEditBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  // Announcement composer state
  const [annClassId, setAnnClassId] = useState('all');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSending, setAnnSending] = useState(false);
  const [annBanner, setAnnBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  // Student message replies state
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyNotice, setReplyNotice] = useState('');

  // Subscribe to Supabase Realtime Postgres Changes + Broadcast channel for live attendance
  useEffect(() => {
    if (!liveSession) return;
    return subscribeToDashboardRealtime(liveSession.id, () => {
      setRefreshNonce((n) => n + 1);
      void refreshWorkspaceData('*');
    });
  }, [liveSession?.id, refreshWorkspaceData]);

  const liveRosterRows = useMemo(
    () =>
      liveSession
        ? buildLiveRosterRows({
            session: liveSession,
            enrollments: state.enrollments,
            attendance: state.attendance,
            overrides: state.overrides || [],
            attendanceEvents: state.attendanceEvents || [],
            challenges: state.challenges || [],
          })
        : [],
    [
      liveSession,
      state.enrollments,
      state.attendance,
      state.overrides,
      state.attendanceEvents,
      state.challenges,
      refreshNonce,
    ]
  );

  const summary = useMemo(() => computeSessionSummary(liveRosterRows), [liveRosterRows]);
  const pendingReviews = state.reviews.filter(
    (r) =>
      r.status === 'pending' &&
      (session?.activeRole === 'system_admin' ||
        session?.activeRole === 'school_admin' ||
        myClasses.some((c) => c.id === r.classId))
  );
  const pendingRefunds = state.payments.filter(
    (p) =>
      p.status === 'refund_requested' &&
      (session?.activeRole === 'system_admin' ||
        session?.activeRole === 'school_admin' ||
        myClasses.some((c) => c.id === p.classId))
  );

  const handleOverrideSubmit = async (
    recordId: string,
    newStatus: Parameters<typeof overrideAttendance>[1],
    reason: string
  ) => {
    const res = await overrideAttendance(recordId, newStatus, reason);
    if (res.ok) {
      setOverrideNotice(res.message);
      window.setTimeout(() => setOverrideNotice(''), 4500);
    }
    return res;
  };

  const myClassIds = useMemo(() => new Set(myClasses.map((c) => c.id)), [myClasses]);
  const studentMessages = useMemo(
    () =>
      state.messages
        .filter((m) => myClassIds.has(m.classId) && m.channel !== 'announcements')
        .slice()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [state.messages, myClassIds]
  );

  const openEditLesson = (cls: ClassCourse) => {
    setEditingLesson(cls);
    setEditTitle(cls.title);
    setEditSubject(cls.subject);
    setEditSchedule(cls.scheduleSummary);
    setEditPlatform(cls.meetingPlatform || 'google_meet');
    setEditMeetingUrl(cls.meetingUrl || '');
    setEditBanner(null);
  };

  const handleSaveLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLesson) return;
    setEditBanner(null);
    setEditSaving(true);
    try {
      const res = await updateLessonDetails(editingLesson.id, {
        title: editTitle.trim(),
        subject: editSubject.trim(),
        scheduleSummary: editSchedule.trim(),
        meetingPlatform: editPlatform,
        meetingUrl: editMeetingUrl.trim(),
      });
      if (!res.ok) {
        setEditBanner({ kind: 'error', text: res.message });
        return;
      }
      setEditBanner({ kind: 'success', text: res.message });
      window.setTimeout(() => {
        setEditingLesson(null);
        setEditBanner(null);
      }, 900);
    } finally {
      setEditSaving(false);
    }
  };

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annBody.trim()) return;
    setAnnBanner(null);
    setAnnSending(true);
    try {
      const targetClassId =
        annClassId === 'all' ? myClasses[0]?.id || '' : annClassId;
      const titleText = annTitle.trim() || 'Class announcement';
      const bodyText = annBody.trim();

      const res = await sendAnnouncement({
        scope: 'class',
        title: titleText,
        body: bodyText,
        classId: targetClassId || undefined,
        sendEmail: false,
        actionTarget: 'chat',
      });

      const targets =
        annClassId === 'all' ? myClasses : myClasses.filter((c) => c.id === annClassId);
      targets.forEach((cls) => {
        sendChatMessage({
          classId: cls.id,
          channel: 'announcements',
          body: titleText !== 'Class announcement' ? `${titleText}: ${bodyText}` : bodyText,
        });
      });

      if (!res.ok) {
        setAnnBanner({ kind: 'error', text: res.message });
        return;
      }
      setAnnBanner({ kind: 'success', text: 'Announcement posted to students and parents.' });
      setAnnTitle('');
      setAnnBody('');
    } finally {
      setAnnSending(false);
    }
  };

  const handleReplyToMessage = (
    messageId: string,
    classId: string,
    channel: ChatMessage['channel']
  ) => {
    const draft = (replyDrafts[messageId] || '').trim();
    if (!draft) return;
    const res = sendChatMessage({
      classId,
      channel,
      body: draft,
    });
    if (res.ok) {
      setReplyDrafts((prev) => ({ ...prev, [messageId]: '' }));
      setReplyNotice('Reply sent to class thread.');
      window.setTimeout(() => setReplyNotice(''), 2500);
    }
  };

  if (isLoading) {
    return <TeacherDashboardSkeleton />;
  }

  if (myClasses.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            {isAssistant ? 'Teaching assistant view' : 'Teacher dashboard'}
          </p>
          <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
            My classes
          </h1>
        </div>
        <NoAssignedClassesEmpty isAssistant={isAssistant} onCreateClass={onOpenSetup} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            {isAssistant
              ? 'Teaching assistant view'
              : session?.activeRole === 'school_admin' || session?.activeRole === 'system_admin'
                ? 'Admin live monitor'
                : 'Teacher dashboard'}{' '}
            · {activeClass.title}
          </p>
          <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
            Live attendance &amp; classes
          </h1>
        </div>

        {!isAssistant && (
          <button
            type="button"
            onClick={() => setShowRules((prev) => !prev)}
            className="inline-flex min-h-[40px] items-center gap-2 self-start rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-4 text-[13px] font-medium text-[var(--tone-ink)] sm:self-auto"
          >
            <Settings2 className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
            <span>Class rules</span>
          </button>
        )}
      </div>

      {!isOnline && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] px-4 py-3 text-[13px] text-[var(--tone-warning)]"
        >
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
          <div>
            <p className="font-semibold">
              You’re offline — showing last saved roster &amp; schedule
            </p>
            <p className="mt-0.5 text-[12px] opacity-90">
              Last updated {formatDateShort(state.lastUpdatedAt)} at{' '}
              {formatEAT(state.lastUpdatedAt)}. Some data may be outdated. Live rotating codes,
              random checks, and overrides require an internet connection.
            </p>
          </div>
        </div>
      )}

      {/* Summary Stat Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryStatCard
          label="Students present"
          value={`${summary.presentCount} / ${summary.totalEnrolled}`}
          hint="Includes verified, late, joined & excused"
          icon={Users}
          tone="accent"
        />
        <SummaryStatCard
          label="Attendance rate"
          value={`${summary.attendanceRate}%`}
          hint="Current session live ratio"
          icon={Percent}
          tone={summary.attendanceRate >= 75 ? 'success' : 'warning'}
        />
        <SummaryStatCard
          label="Codes submitted"
          value={summary.codeSubmittedCount}
          hint={`${summary.missedCheckCount} missed check${summary.missedCheckCount === 1 ? '' : 's'}`}
          icon={KeyRound}
          tone={summary.missedCheckCount > 0 ? 'warning' : 'success'}
        />
        <SummaryStatCard
          label="Pending reviews"
          value={pendingReviews.length}
          hint="Connection claims & device requests"
          icon={ShieldAlert}
          tone={pendingReviews.length > 0 ? 'warning' : 'default'}
        />
      </div>

      {/* Role-Scoped My Classes & Joining Links */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            My lessons &amp; joining links ({myClasses.length})
          </h2>
          <span className="text-[12.5px] text-[var(--tone-ink-subtle)]">
            All times in EAT (Africa/Nairobi)
          </span>
        </div>
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {myClasses.map((cls) => {
            const clsSelected = cls.id === activeClass.id;
            const clsEnrolled = state.enrollments.filter(
              (e) => e.classId === cls.id && e.status === 'approved'
            ).length;
            const clsLive = state.sessions.find(
              (s) => s.classId === cls.id && (s.windowOpen || s.status === 'live')
            );
            const clsNext =
              clsLive ??
              state.sessions.find((s) => s.classId === cls.id && s.status === 'scheduled');
            const validLink = isSafeHttpUrl(cls.meetingUrl);

            return (
              <div
                key={cls.id}
                onClick={() => setSelectedClassId(cls.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedClassId(cls.id);
                  }
                }}
                className={`tone-paper flex cursor-pointer flex-col justify-between p-4 text-left transition-colors ${
                  clsSelected
                    ? 'border-[var(--tone-accent)] ring-1 ring-[var(--tone-accent)]'
                    : 'hover:border-[var(--tone-border-strong)]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[var(--tone-accent)]">
                      {cls.subject} · {cls.academicLevel}
                    </span>
                    {clsLive && (
                      <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--tone-success)]">
                        <Radio className="h-3 w-3" strokeWidth={2} />
                        <span>Live</span>
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[15.5px] font-semibold text-[var(--tone-ink)]">
                    {cls.title}
                  </p>
                  <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-muted)]">
                    {cls.scheduleSummary}
                  </p>
                </div>

                <div className="mt-3 space-y-2 border-t border-[var(--tone-border)] pt-2.5">
                  <div className="flex items-center justify-between text-[12px] text-[var(--tone-ink-subtle)]">
                    <span className="tabular-nums">{clsEnrolled} enrolled</span>
                    <span className="tabular-nums">
                      {clsNext ? formatEAT(clsNext.startsAt) : 'No session'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    {validLink ? (
                      <a
                        href={cls.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--tone-success)] hover:underline"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        <span>Link ready</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[12px] text-[var(--tone-ink-subtle)]">
                        <Link2 className="h-3.5 w-3.5" />
                        <span>No link yet</span>
                      </span>
                    )}
                    {!isAssistant && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditLesson(cls);
                        }}
                        className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 px-2.5 text-[11.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)]"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit lesson &amp; link</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Announcements & Student Messages */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="tone-paper p-5">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
            <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              Make an announcement
            </h2>
          </div>
          <p className="mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
            Share updates, homework notes, or joining reminders with your students.
          </p>
          <form onSubmit={handlePostAnnouncement} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <select
                value={annClassId}
                onChange={(e) => setAnnClassId(e.target.value)}
                className="h-10 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13px]"
              >
                <option value="all">All my lessons ({myClasses.length})</option>
                {myClasses.map((cls) => (
                  <option key={cls.id} value={cls.id}>
                    {cls.title}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Headline (optional)"
                className="h-10 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13px]"
              />
            </div>
            <textarea
              required
              rows={3}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              placeholder="Write your announcement for students and parents…"
              className="w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 py-2.5 text-[13.5px]"
            />
            {annBanner && (
              <p
                className={`text-[12.5px] font-medium ${
                  annBanner.kind === 'error'
                    ? 'text-[var(--tone-danger)]'
                    : 'text-[var(--tone-success)]'
                }`}
              >
                {annBanner.text}
              </p>
            )}
            <button
              type="submit"
              disabled={annSending}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{annSending ? 'Posting…' : 'Post announcement'}</span>
            </button>
          </form>
        </section>

        <section className="tone-paper overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--tone-border)] px-5 py-4">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
              <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
                Student messages ({studentMessages.length})
              </h2>
            </div>
            {replyNotice && (
              <span className="text-[12px] font-medium text-[var(--tone-success)]">
                {replyNotice}
              </span>
            )}
          </div>
          <div className="max-h-80 divide-y divide-[var(--tone-border)] overflow-y-auto">
            {studentMessages.length === 0 ? (
              <p className="p-5 text-[13px] text-[var(--tone-ink-subtle)]">
                No student questions or messages in your lessons yet.
              </p>
            ) : (
              studentMessages.slice(0, 12).map((msg) => {
                const msgClass = myClasses.find((c) => c.id === msg.classId);
                return (
                  <div key={msg.id} className="space-y-2 p-4">
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="font-semibold text-[var(--tone-ink)]">
                        {msg.authorName}{' '}
                        <span className="font-normal capitalize text-[var(--tone-ink-subtle)]">
                          ({msg.authorRole.replace('_', ' ')})
                        </span>
                      </span>
                      <span className="text-[var(--tone-ink-subtle)]">
                        {msgClass?.title || msg.channel} · {formatEAT(msg.createdAt)}
                      </span>
                    </div>
                    <p className="text-[13.5px] leading-snug text-[var(--tone-ink-muted)]">
                      {msg.body}
                    </p>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleReplyToMessage(msg.id, msg.classId, msg.channel);
                      }}
                      className="flex gap-2 pt-1"
                    >
                      <input
                        type="text"
                        value={replyDrafts[msg.id] || ''}
                        onChange={(e) =>
                          setReplyDrafts((prev) => ({ ...prev, [msg.id]: e.target.value }))
                        }
                        placeholder={`Reply in ${msgClass?.title || 'thread'}…`}
                        className="h-8 flex-1 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[12.5px]"
                      />
                      <button
                        type="submit"
                        className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--tone-pill-bg)] px-3 text-[12px] font-medium text-[var(--tone-pill-ink)]"
                      >
                        <Send className="h-3 w-3" />
                        <span>Reply</span>
                      </button>
                    </form>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Live Attendance Window, Rotating Code & Pop-Up Check Dispatcher */}
      {liveSession && (
        <TeacherLiveCodePanel
          liveSession={liveSession}
          rosterCount={summary.totalEnrolled}
          verifiedCount={summary.verifiedCount}
          pendingReviewCount={pendingReviews.length}
          refreshNonce={refreshNonce}
        />
      )}

      {/* Expandable Class Rules Editor */}
      <AnimatePresence initial={false}>
        {showRules && !isAssistant && (
          <motion.section
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="tone-paper p-6">
              <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
                Attendance rules · {activeClass.title}
              </h3>
              <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
                Changes apply to future sessions only so past records remain reproducible.
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-4">
                <label className="text-[13px]">
                  <span className="text-[var(--tone-ink-muted)]">Min time present (%)</span>
                  <input
                    type="number"
                    min={10}
                    max={100}
                    value={activeClass.rules.minPresencePct}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, { minPresencePct: Number(e.target.value) })
                    }
                    className="tabular-nums mt-1 h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3"
                  />
                </label>
                <label className="text-[13px]">
                  <span className="text-[var(--tone-ink-muted)]">Late after (min)</span>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={activeClass.rules.lateThresholdMinutes}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, {
                        lateThresholdMinutes: Number(e.target.value),
                      })
                    }
                    className="tabular-nums mt-1 h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3"
                  />
                </label>
                <label className="text-[13px]">
                  <span className="text-[var(--tone-ink-muted)]">Early exit before end (min)</span>
                  <input
                    type="number"
                    min={5}
                    max={60}
                    value={activeClass.rules.earlyDepartureMinutes}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, {
                        earlyDepartureMinutes: Number(e.target.value),
                      })
                    }
                    className="tabular-nums mt-1 h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3"
                  />
                </label>
                <label className="text-[13px]">
                  <span className="text-[var(--tone-ink-muted)]">Disconnect grace (min)</span>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={activeClass.rules.disconnectGraceMinutes}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, {
                        disconnectGraceMinutes: Number(e.target.value),
                      })
                    }
                    className="tabular-nums mt-1 h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3"
                  />
                </label>
              </div>
              <div className="mt-4 flex flex-wrap gap-6 text-[13px] text-[var(--tone-ink-muted)]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={activeClass.rules.optionalSelfieCheck}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, { optionalSelfieCheck: e.target.checked })
                    }
                    className="h-4 w-4 accent-[var(--tone-accent)]"
                  />
                  <span>Enable optional selfie check</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={activeClass.rules.recordingCountsAsAttendance}
                    onChange={(e) =>
                      updateClassRules(activeClass.id, {
                        recordingCountsAsAttendance: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-[var(--tone-accent)]"
                  />
                  <span>Recorded lessons count toward attendance</span>
                </label>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Real-Time Live Attendance Panel (All Enrolled Students) */}
      {liveSession && (
        <TeacherLiveAttendancePanel
          session={liveSession}
          classTitle={activeClass.title}
          rows={liveRosterRows}
          isAssistant={isAssistant}
          notice={overrideNotice}
          onToggleWindow={(sid) => toggleSessionWindow(sid, !liveSession.windowOpen)}
          onOverride={(rec) => setOverrideTarget(rec)}
        />
      )}

      {/* Append-Only Live Attendance Events Feed */}
      {liveSession && (
        <AttendanceEventsFeed events={state.attendanceEvents || []} sessionId={liveSession.id} />
      )}

      {/* Device Change Requests Approval Queue */}
      <DeviceApprovalQueue orgId={activeClass.orgId} readOnly={isAssistant} />

      {/* Review Queue + First-Stage Refund Approvals */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="tone-paper overflow-hidden">
          <div className="border-b border-[var(--tone-border)] px-5 py-4">
            <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              Review queue ({pendingReviews.length})
            </h3>
          </div>
          <div className="divide-y divide-[var(--tone-border)]">
            {pendingReviews.length === 0 ? (
              <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                All connection claims, device requests, and join approvals are clear.
              </p>
            ) : (
              pendingReviews.map((rev) => (
                <div key={rev.id} className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[12px] font-medium capitalize text-[var(--tone-accent)]">
                        {rev.type.replace('_', ' ')} · {rev.classTitle}
                      </p>
                      <p className="mt-0.5 text-[14.5px] font-semibold text-[var(--tone-ink)]">
                        {rev.studentName}
                      </p>
                      <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">{rev.detail}</p>
                      {rev.metaValue && (
                        <p className="font-mono-code mt-1 text-[12px] text-[var(--tone-ink-subtle)]">
                          {rev.metaValue}
                        </p>
                      )}
                    </div>
                  </div>
                  {!isAssistant && (
                    <div className="mt-3.5 flex gap-2">
                      <button
                        type="button"
                        onClick={() => resolveReview(rev.id, 'approved', 'Verified by teacher')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => resolveReview(rev.id, 'rejected', 'Needs follow-up')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-muted)]"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Decline</span>
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="tone-paper overflow-hidden">
          <div className="border-b border-[var(--tone-border)] px-5 py-4">
            <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              Refund first-stage approvals ({pendingRefunds.length})
            </h3>
          </div>
          <div className="divide-y divide-[var(--tone-border)]">
            {pendingRefunds.length === 0 ? (
              <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                No refund requests awaiting teacher review.
              </p>
            ) : (
              pendingRefunds.map((pay) => (
                <div key={pay.id} className="p-5">
                  <p className="text-[14.5px] font-semibold text-[var(--tone-ink)]">
                    {pay.studentName} · <span className="tabular-nums">KES {pay.amountKES.toLocaleString('en-KE')}</span>
                  </p>
                  <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
                    {pay.refundReason || 'Refund requested'} ·{' '}
                    <span className="font-mono-code">{pay.mpesaReceipt}</span>
                  </p>
                  {!isAssistant && (
                    <button
                      type="button"
                      onClick={() => approveRefundStage(pay.id, 'teacher')}
                      className="mt-3 h-9 rounded-full bg-[var(--tone-pill-bg)] px-4 text-[12.5px] font-medium text-[var(--tone-pill-ink)]"
                    >
                      Approve stage 1 (send to system admin)
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Reusable Teacher Override Dialog */}
      <OverrideDialog
        record={overrideTarget}
        overrides={state.overrides || []}
        sessionTitle={liveSession?.title || activeClass.title}
        onClose={() => setOverrideTarget(null)}
        onSubmit={handleOverrideSubmit}
      />

      {/* Edit Lesson & Joining Link Modal */}
      <AnimatePresence>
        {editingLesson && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
            onClick={() => setEditingLesson(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper w-full max-w-lg rounded-2xl p-6 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[12px] font-medium text-[var(--tone-accent)]">
                    {editingLesson.academicLevel}
                  </p>
                  <h3 className="mt-0.5 text-[18px] font-semibold text-[var(--tone-ink)]">
                    Edit lesson &amp; joining link
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingLesson(null)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                  aria-label="Close"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveLesson} className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Lesson title
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                      Subject
                    </label>
                    <input
                      type="text"
                      required
                      value={editSubject}
                      onChange={(e) => setEditSubject(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                      Platform
                    </label>
                    <select
                      value={editPlatform}
                      onChange={(e) => setEditPlatform(e.target.value as MeetingPlatform)}
                      className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                    >
                      <option value="google_meet">Google Meet</option>
                      <option value="microsoft_teams">Microsoft Teams</option>
                      <option value="zoom">Zoom</option>
                      <option value="custom_link">Custom link</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Schedule (EAT)
                  </label>
                  <input
                    type="text"
                    value={editSchedule}
                    onChange={(e) => setEditSchedule(e.target.value)}
                    placeholder="Mon & Wed · 4:00 PM EAT"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Joining link URL (https://...)
                  </label>
                  <input
                    type="url"
                    value={editMeetingUrl}
                    onChange={(e) => setEditMeetingUrl(e.target.value)}
                    placeholder="https://meet.google.com/abc-defg-hij"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                  <p className="mt-1 text-[11.5px] text-[var(--tone-ink-subtle)]">
                    Updates the lesson and syncs to its open and upcoming sessions for paid students.
                  </p>
                </div>

                {editBanner && (
                  <p
                    className={`rounded-xl border px-3 py-2 text-[12.5px] ${
                      editBanner.kind === 'error'
                        ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                        : 'border-[var(--tone-success)]/40 bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                    }`}
                  >
                    {editBanner.text}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingLesson(null)}
                    className="h-10 rounded-full border border-[var(--tone-border)] px-4 text-[13px] font-medium text-[var(--tone-ink-muted)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editSaving}
                    className="h-10 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                  >
                    {editSaving ? 'Saving…' : 'Save lesson & link'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
