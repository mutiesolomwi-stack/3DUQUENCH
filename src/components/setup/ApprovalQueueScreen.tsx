import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Inbox,
  Search,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { enrollmentDecisionSchema } from '../../lib/schemas/invitations';
import { formatEAT } from '../../lib/verification';
import { iosSpringSheet } from '../../lib/motion';
import type { Enrollment } from '../../types/eduquench';

interface ApprovalQueueScreenProps {
  classId?: string | null;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

type StatusFilter = 'pending' | 'approved' | 'rejected' | 'all';

const STATUS_META: Record<
  Enrollment['status'],
  { label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; classes: string }
> = {
  pending: {
    label: 'Pending',
    icon: Clock,
    classes: 'bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]',
  },
  approved: {
    label: 'Approved',
    icon: CheckCircle2,
    classes: 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]',
  },
  rejected: {
    label: 'Rejected',
    icon: XCircle,
    classes: 'bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]',
  },
};

export const ApprovalQueueScreen: React.FC<ApprovalQueueScreenProps> = ({
  classId,
  onNotify,
}) => {
  const { state, session, currentUser, reviewEnrollmentRequest } = useEduquench();

  const isAdmin =
    session?.activeRole === 'school_admin' || session?.activeRole === 'system_admin';
  const activeOrg =
    state.organizations.find((o) => o.id === session?.activeOrgId) ?? state.organizations[0];

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Reject dialog state
  const [rejectTarget, setRejectTarget] = useState<Enrollment | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  useEffect(() => {
    if (!rejectTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRejectTarget(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rejectTarget]);

  const scopedClassIds = useMemo(() => {
    if (classId) return new Set([classId]);
    if (!activeOrg) return new Set<string>();
    return new Set(
      state.classes
        .filter((cls) => {
          if (cls.orgId !== activeOrg.id) return false;
          if (isAdmin) return true;
          if (!currentUser) return false;
          return (
            cls.teacherId === currentUser.id ||
            cls.assistantId === currentUser.id ||
            (cls.teacherIds ?? []).includes(currentUser.id)
          );
        })
        .map((c) => c.id)
    );
  }, [activeOrg, classId, currentUser, isAdmin, state.classes]);

  const scopedEnrollments = useMemo(() => {
    return state.enrollments
      .filter((enr) => scopedClassIds.has(enr.classId))
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  }, [scopedClassIds, state.enrollments]);

  const counts = useMemo(
    () => ({
      pending: scopedEnrollments.filter((e) => e.status === 'pending').length,
      approved: scopedEnrollments.filter((e) => e.status === 'approved').length,
      rejected: scopedEnrollments.filter((e) => e.status === 'rejected').length,
      all: scopedEnrollments.length,
    }),
    [scopedEnrollments]
  );

  const visibleRequests = useMemo(() => {
    return scopedEnrollments.filter((enr) => {
      if (statusFilter !== 'all' && enr.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const cls = state.classes.find((c) => c.id === enr.classId);
        const hay = `${enr.studentName} ${enr.phone || ''} ${enr.admissionNo} ${enr.email || ''} ${cls?.title || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedEnrollments, search, state.classes, statusFilter]);

  const selectedClass = classId
    ? state.classes.find((c) => c.id === classId) ?? null
    : null;

  const handleApprove = async (enr: Enrollment) => {
    setBusyId(enr.id);
    const res = await reviewEnrollmentRequest(enr.id, 'approved');
    setBusyId(null);
    onNotify(res.ok ? 'success' : 'error', res.message);
  };

  const confirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setRejectError(null);

    const parsed = enrollmentDecisionSchema.safeParse({
      decision: 'rejected',
      reason: rejectReason.trim() || undefined,
    });
    if (!parsed.success) {
      setRejectError(parsed.error.issues[0]?.message || 'Enter a valid reason.');
      return;
    }

    setBusyId(rejectTarget.id);
    const res = await reviewEnrollmentRequest(
      rejectTarget.id,
      'rejected',
      parsed.data.reason
    );
    setBusyId(null);
    setRejectTarget(null);
    setRejectReason('');
    onNotify(res.ok ? 'success' : 'error', res.message);
  };

  const getClassTitle = (cid: string) =>
    state.classes.find((c) => c.id === cid)?.title || 'Class';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            {selectedClass
              ? `${selectedClass.academicLevel} · ${selectedClass.subject}`
              : `${activeOrg?.name || 'School'} · All assigned classes`}
          </p>
          <h1 className="font-greeting mt-1 text-[34px] leading-tight text-[var(--tone-ink)] sm:text-[42px]">
            {selectedClass ? `${selectedClass.title} approvals` : 'Enrollment approval queue'}
          </h1>
          <p className="mt-1.5 max-w-2xl text-[14.5px] text-[var(--tone-ink-muted)]">
            Students must be explicitly approved here before they can pay via M-Pesa or join any
            live class session.
          </p>
        </div>

        <div className="tone-paper inline-flex shrink-0 items-center gap-2 self-start px-4 py-2.5 sm:self-auto">
          <UserCheck className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
          <span className="tabular-nums text-[14px] font-semibold text-[var(--tone-ink)]">
            {counts.pending} pending
          </span>
        </div>
      </div>

      {/* Filters & search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex flex-wrap items-center gap-1 self-start rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] p-1"
          role="tablist"
          aria-label="Filter enrollment requests by status"
        >
          {(['pending', 'approved', 'rejected', 'all'] as const).map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setStatusFilter(tab)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-medium capitalize transition-colors ${
                  active
                    ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                    : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                }`}
              >
                <span>{tab}</span>
                <span className="tabular-nums text-[12px] opacity-75">{counts[tab]}</span>
              </button>
            );
          })}
        </div>

        <label className="relative block w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--tone-ink-subtle)]"
            strokeWidth={1.7}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, or ADM…"
            className="h-10 w-full rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] pl-9 pr-4 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[13.5px]"
          />
        </label>
      </div>

      {/* Empty state or list/table */}
      {visibleRequests.length === 0 ? (
        <section className="tone-paper flex flex-col items-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]">
            <Inbox className="h-6 w-6" strokeWidth={1.6} />
          </div>
          <h2 className="mt-4 text-[19px] font-semibold text-[var(--tone-ink)]">
            {statusFilter === 'pending' && !search.trim()
              ? 'No pending requests'
              : 'No matching requests'}
          </h2>
          <p className="mt-1.5 max-w-md text-[14px] text-[var(--tone-ink-muted)]">
            {statusFilter === 'pending' && !search.trim()
              ? 'When students submit a join request from an invitation link, they will appear here for review.'
              : 'Try switching status tabs or clearing your search filter.'}
          </p>
        </section>
      ) : (
        <section className="tone-paper overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[740px] text-left text-[13.5px]">
              <thead className="border-b border-[var(--tone-border)] text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                <tr>
                  <th className="px-6 py-3.5">Student</th>
                  {!selectedClass && <th className="px-4 py-3.5">Class</th>}
                  <th className="px-4 py-3.5">Phone</th>
                  <th className="px-4 py-3.5">Requested (EAT)</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--tone-border)]">
                {visibleRequests.map((enr) => {
                  const meta = STATUS_META[enr.status];
                  const Icon = meta.icon;
                  const busy = busyId === enr.id;
                  return (
                    <tr key={enr.id} className="hover:bg-[var(--tone-paper-muted)]/40">
                      <td className="px-6 py-4">
                        <p className="font-semibold text-[var(--tone-ink)]">{enr.studentName}</p>
                        <p className="font-mono-code text-[12px] text-[var(--tone-ink-subtle)]">
                          {enr.admissionNo}
                          {enr.email ? ` · ${enr.email}` : ''}
                        </p>
                        {enr.status === 'rejected' && enr.rejectionReason && (
                          <p className="mt-1 text-[12px] text-[var(--tone-danger)]">
                            Reason: {enr.rejectionReason}
                          </p>
                        )}
                      </td>
                      {!selectedClass && (
                        <td className="px-4 py-4 text-[var(--tone-ink-muted)]">
                          {getClassTitle(enr.classId)}
                        </td>
                      )}
                      <td className="tabular-nums px-4 py-4 text-[var(--tone-ink-muted)]">
                        {enr.phone || '—'}
                      </td>
                      <td className="tabular-nums px-4 py-4 text-[var(--tone-ink-muted)]">
                        {formatEAT(enr.requestedAt, true)}
                      </td>
                      <td className="px-4 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ${meta.classes}`}
                        >
                          <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                          <span>{meta.label}</span>
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        {enr.status === 'pending' ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleApprove(enr)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-3.5 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                              <span>{busy ? 'Saving…' : 'Approve'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRejectTarget(enr);
                                setRejectReason('');
                                setRejectError(null);
                              }}
                              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] font-medium text-[var(--tone-danger)] hover:border-[var(--tone-danger)] hover:bg-[var(--tone-danger-soft)] disabled:opacity-60"
                            >
                              <XCircle className="h-3.5 w-3.5" strokeWidth={1.9} />
                              <span>Reject</span>
                            </button>
                          </div>
                        ) : (
                          <span className="text-[12px] text-[var(--tone-ink-subtle)]">
                            {enr.reviewedBy ? `By ${enr.reviewedBy}` : enr.entitlementStatus === 'paid' ? 'Paid' : 'Reviewed'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <ul className="divide-y divide-[var(--tone-border)] md:hidden">
            {visibleRequests.map((enr) => {
              const meta = STATUS_META[enr.status];
              const Icon = meta.icon;
              const busy = busyId === enr.id;
              return (
                <li key={enr.id} className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[16px] font-semibold text-[var(--tone-ink)]">
                        {enr.studentName}
                      </p>
                      <p className="font-mono-code mt-0.5 text-[12px] text-[var(--tone-ink-subtle)]">
                        {enr.admissionNo}
                      </p>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium ${meta.classes}`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                      <span>{meta.label}</span>
                    </span>
                  </div>

                  <dl className="grid grid-cols-2 gap-2 text-[13px]">
                    {!selectedClass && (
                      <div className="col-span-2">
                        <dt className="text-[11.5px] text-[var(--tone-ink-subtle)]">Class</dt>
                        <dd className="font-medium text-[var(--tone-ink)]">
                          {getClassTitle(enr.classId)}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="text-[11.5px] text-[var(--tone-ink-subtle)]">Phone</dt>
                      <dd className="tabular-nums text-[var(--tone-ink-muted)]">
                        {enr.phone || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11.5px] text-[var(--tone-ink-subtle)]">Requested</dt>
                      <dd className="tabular-nums text-[var(--tone-ink-muted)]">
                        {formatEAT(enr.requestedAt, true)}
                      </dd>
                    </div>
                  </dl>

                  {enr.status === 'rejected' && enr.rejectionReason && (
                    <p className="rounded-xl bg-[var(--tone-danger-soft)] px-3 py-2 text-[12.5px] text-[var(--tone-danger)]">
                      Reason: {enr.rejectionReason}
                    </p>
                  )}

                  {enr.status === 'pending' && (
                    <div className="flex gap-2.5 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleApprove(enr)}
                        className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--tone-accent)] text-[13.5px] font-medium text-white"
                      >
                        <CheckCircle2 className="h-4 w-4" strokeWidth={1.9} />
                        <span>{busy ? 'Saving…' : 'Approve'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setRejectTarget(enr);
                          setRejectReason('');
                          setRejectError(null);
                        }}
                        className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--tone-border)] text-[13.5px] font-medium text-[var(--tone-danger)]"
                      >
                        <XCircle className="h-4 w-4" strokeWidth={1.9} />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Reject Reason Dialog */}
      <AnimatePresence>
        {rejectTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setRejectTarget(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="reject-enrollment-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          >
            <motion.form
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void confirmReject(e)}
              className="tone-paper w-full max-w-md p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2
                    id="reject-enrollment-title"
                    className="text-[19px] font-semibold text-[var(--tone-ink)]"
                  >
                    Reject {rejectTarget.studentName}?
                  </h2>
                  <p className="mt-1 text-[13.5px] text-[var(--tone-ink-muted)]">
                    They will not be able to pay for or join this class. You can optionally share a
                    short reason.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  aria-label="Close reject dialog"
                  className="rounded-full p-1 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <label className="mt-4 block">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  Reason <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                </span>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. Admission number not on class register"
                  className="w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] p-3 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                />
                {rejectError && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {rejectError}
                  </span>
                )}
              </label>

              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="h-10 rounded-full border border-[var(--tone-border)] px-5 text-[13.5px] font-medium text-[var(--tone-ink-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === rejectTarget.id}
                  className="h-10 rounded-full bg-[var(--tone-danger)] px-5 text-[13.5px] font-medium text-white disabled:opacity-60"
                >
                  {busyId === rejectTarget.id ? 'Rejecting…' : 'Confirm rejection'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
