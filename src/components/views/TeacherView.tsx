import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Check,
  KeyRound,
  Percent,
  Radio,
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
import {
  buildLiveRosterRows,
  computeSessionSummary,
  filterClassesForRole,
  subscribeToDashboardRealtime,
} from '../../lib/dashboard/dashboardService';
import { formatDateShort, formatEAT } from '../../lib/verification';
import { useOnlineStatus } from '../../lib/pwa';
import type { AttendanceRecord } from '../../types/eduquench';

export const TeacherView: React.FC = () => {
  const {
    state,
    session,
    currentUser,
    refreshWorkspaceData,
    toggleSessionWindow,
    overrideAttendance,
    resolveReview,
    updateClassRules,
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
        <section className="tone-paper flex flex-col items-center justify-center px-6 py-14 text-center">
          <BookOpen className="h-7 w-7 text-[var(--tone-ink-subtle)]" strokeWidth={1.6} />
          <h2 className="mt-3 text-[17px] font-semibold text-[var(--tone-ink)]">
            No classes assigned yet
          </h2>
          <p className="mt-1 max-w-md text-[13.5px] text-[var(--tone-ink-muted)]">
            Once a school admin assigns you to a class (or you create one in Class Setup), its live
            attendance monitor will appear here automatically.
          </p>
        </section>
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

      {/* Role-Scoped My Classes Selector */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            My classes ({myClasses.length})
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

            return (
              <button
                key={cls.id}
                type="button"
                onClick={() => setSelectedClassId(cls.id)}
                className={`tone-paper flex flex-col justify-between p-4 text-left transition-colors ${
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
                <div className="mt-3 flex items-center justify-between border-t border-[var(--tone-border)] pt-2.5 text-[12px] text-[var(--tone-ink-subtle)]">
                  <span className="tabular-nums">{clsEnrolled} enrolled</span>
                  <span className="tabular-nums">
                    {clsNext ? formatEAT(clsNext.startsAt) : 'No session'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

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
      <AttendanceEventsFeed events={state.attendanceEvents || []} sessionId={liveSession.id} />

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
        sessionTitle={liveSession.title}
        onClose={() => setOverrideTarget(null)}
        onSubmit={handleOverrideSubmit}
      />
    </div>
  );
};
