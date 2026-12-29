import React, { useMemo, useState } from 'react';
import { Building2, CheckCircle2, Globe2, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { AuditLogViewer } from '../attendance/AuditLogViewer';
import { formatKES } from '../../lib/verification';
import { KENYAN_COUNTIES } from '../../lib/constants/kenyanCounties';

/**
 * Distinct Platform-Wide System Admin Dashboard Shell.
 * Manages all Kenyan school organizations, pending approvals, final refund sign-offs,
 * platform revenue/commissions, and the immutable audit chain.
 */
export const SystemAdminView: React.FC = () => {
  const { state, approveOrganization, approveRefundStage, verifyAuditChain } = useEduquench();
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'suspended'>('all');
  const [countyFilter, setCountyFilter] = useState<string>('all');
  const [decliningOrgId, setDecliningOrgId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [busyOrgId, setBusyOrgId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleReviewOrg = async (
    orgId: string,
    decision: 'approved' | 'suspended',
    reason?: string
  ) => {
    setBusyOrgId(orgId);
    setFeedback(null);
    const res = await approveOrganization(orgId, decision, reason);
    setBusyOrgId(null);
    setFeedback({ ok: res.ok, text: res.message });
    if (res.ok && decision === 'suspended') {
      setDecliningOrgId(null);
      setDeclineReason('');
    }
  };

  const counts = useMemo(
    () => ({
      all: state.organizations.length,
      pending: state.organizations.filter((o) => o.status === 'pending').length,
      approved: state.organizations.filter((o) => o.status === 'approved').length,
      suspended: state.organizations.filter((o) => o.status === 'suspended').length,
    }),
    [state.organizations]
  );

  const visibleOrgs = useMemo(
    () =>
      state.organizations.filter((o) => {
        const matchesStatus = filter === 'all' || o.status === filter;
        const matchesCounty =
          countyFilter === 'all' ||
          o.county.toLowerCase() === countyFilter.toLowerCase();
        return matchesStatus && matchesCounty;
      }),
    [countyFilter, filter, state.organizations]
  );

  const totalCollected = state.payments
    .filter((p) => p.status !== 'refunded')
    .reduce((sum, p) => sum + p.amountKES, 0);
  const totalCommission = state.payments
    .filter((p) => p.status !== 'refunded')
    .reduce((sum, p) => sum + p.commissionKES, 0);
  const teacherApprovedRefunds = state.payments.filter(
    (p) => p.status === 'refund_teacher_approved'
  );

  return (
    <div className="space-y-8">
      <div>
        <p className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--tone-accent)]">
          <Globe2 className="h-3.5 w-3.5" strokeWidth={1.8} />
          <span>System administration · Platform-wide Kenyan schools</span>
        </p>
        <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
          School approvals &amp; platform governance
        </h1>
      </div>

      {/* Platform KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Registered schools</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {counts.all}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            {counts.approved} active · {counts.pending} pending
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Platform accounts</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {state.profiles.length}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Across {state.classes.length} active classes
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Platform commission</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-accent)]">
            {formatKES(totalCommission)}
          </p>
          <p className="mt-1 tabular-nums text-[12px] text-[var(--tone-ink-muted)]">
            From {formatKES(totalCollected)} gross M-Pesa
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Pending sign-offs</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {counts.pending + teacherApprovedRefunds.length}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            {counts.pending} schools · {teacherApprovedRefunds.length} refunds
          </p>
        </div>
      </div>

      {/* School Directory & Approval Queue */}
      <section className="tone-paper overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[var(--tone-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-4.5 w-4.5 text-[var(--tone-accent)]" strokeWidth={1.8} />
            <div>
              <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
                School approval queue &amp; directory
              </h2>
              <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                Approve new Kenyan schools before M-Pesa collection goes live.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter schools by county"
              value={countyFilter}
              onChange={(e) => setCountyFilter(e.target.value)}
              className="min-h-[34px] rounded-full border border-[var(--tone-border)] bg-[var(--tone-canvas)] px-3 text-[12px] font-medium text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none"
            >
              <option value="all">All 47 counties</option>
              {KENYAN_COUNTIES.map((c) => (
                <option key={c} value={c}>
                  {c} County
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-1.5">
              {(['all', 'pending', 'approved', 'suspended'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`min-h-[34px] rounded-full px-3 text-[12px] font-medium capitalize transition-colors ${
                    filter === tab
                      ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                      : 'border border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
                  }`}
                >
                  {tab} ({counts[tab]})
                </button>
              ))}
            </div>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mx-5 mt-4 rounded-xl border px-4 py-2.5 text-[13px] font-medium sm:mx-6 ${
              feedback.ok
                ? 'border-[var(--tone-success)]/25 bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                : 'border-[var(--tone-danger)]/25 bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="divide-y divide-[var(--tone-border)]">
          {visibleOrgs.length === 0 ? (
            <p className="p-6 text-center text-[13.5px] text-[var(--tone-ink-subtle)]">
              No schools match the selected filters
              {countyFilter !== 'all' ? ` in ${countyFilter} County` : ''}.
            </p>
          ) : (
            visibleOrgs.map((o) => {
              const memberCount = state.profiles.filter((p) =>
                p.roles.some((r) => r.orgId === o.id)
              ).length;
              const classCount = state.classes.filter((c) => c.orgId === o.id).length;
              const fallbackApplicant = state.profiles.find(
                (p) =>
                  p.id === o.applicantUserId ||
                  p.roles.some((r) => r.orgId === o.id && r.role === 'school_admin')
              );
              const applicantName = o.applicantName || fallbackApplicant?.fullName;
              const applicantEmail = o.applicantEmail || fallbackApplicant?.email;
              const applicantPhone = o.applicantPhone || fallbackApplicant?.phone;
              const isDecliningThis = decliningOrgId === o.id;
              const isBusy = busyOrgId === o.id;

              return (
                <div key={o.id} className="space-y-3 p-5 sm:px-6">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[15px] font-semibold text-[var(--tone-ink)]">{o.name}</p>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                            o.status === 'approved'
                              ? 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                              : o.status === 'pending'
                                ? 'bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]'
                                : 'bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                          }`}
                        >
                          {o.status === 'approved' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <ShieldAlert className="h-3 w-3" />
                          )}
                          <span>{o.status === 'pending' ? 'Pending approval' : o.status}</span>
                        </span>
                      </div>
                      <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
                        {o.county} County · {o.shortCodeType} {o.shortCode} · {memberCount} users ·{' '}
                        {classCount} classes · {o.commissionPct}% commission
                      </p>
                      {(applicantName || applicantEmail || applicantPhone) && (
                        <p className="mt-1 text-[12.5px] text-[var(--tone-ink-muted)]">
                          Applicant: <span className="font-medium text-[var(--tone-ink)]">{applicantName || 'School Admin'}</span>
                          {applicantEmail ? ` · ${applicantEmail}` : ''}
                          {applicantPhone ? ` · ${applicantPhone}` : ''}
                        </p>
                      )}
                      {o.status === 'suspended' && o.rejectionReason && (
                        <p className="mt-1 text-[12px] text-[var(--tone-danger)]">
                          Note: {o.rejectionReason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {o.status !== 'approved' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReviewOrg(o.id, 'approved')}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>{isBusy ? 'Saving…' : 'Approve school'}</span>
                          </button>
                          {o.status === 'pending' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setDecliningOrgId(isDecliningThis ? null : o.id);
                                setDeclineReason('');
                              }}
                              className="min-h-[38px] rounded-full border border-[var(--tone-border-strong)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-muted)] hover:border-[var(--tone-danger)] hover:text-[var(--tone-danger)]"
                            >
                              Decline
                            </button>
                          )}
                        </>
                      )}
                      {o.status === 'approved' && o.id !== 'org-1' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReviewOrg(o.id, 'suspended')}
                          className="min-h-[38px] rounded-full border border-[var(--tone-border-strong)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-muted)] hover:border-[var(--tone-danger)] hover:text-[var(--tone-danger)] disabled:opacity-60"
                        >
                          Suspend
                        </button>
                      )}
                    </div>
                  </div>

                  {isDecliningThis && (
                    <div className="flex flex-col gap-2 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-3 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                        placeholder="Optional reason for declining this school application..."
                        className="h-10 flex-1 rounded-lg border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-[13px] text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReviewOrg(o.id, 'suspended', declineReason)}
                          className="h-10 rounded-full bg-[var(--tone-danger)] px-4 text-[12.5px] font-medium text-white hover:opacity-90 disabled:opacity-60"
                        >
                          Confirm decline
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDecliningOrgId(null);
                            setDeclineReason('');
                          }}
                          className="h-10 rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] text-[var(--tone-ink-muted)]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Final Refund Approvals */}
      <section className="tone-paper overflow-hidden">
        <div className="flex items-center gap-2.5 border-b border-[var(--tone-border)] px-5 py-4 sm:px-6">
          <Users className="h-4.5 w-4.5 text-[var(--tone-accent)]" strokeWidth={1.8} />
          <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
            Final refund approvals ({teacherApprovedRefunds.length})
          </h2>
        </div>
        <div className="divide-y divide-[var(--tone-border)]">
          {teacherApprovedRefunds.length === 0 ? (
            <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)] sm:px-6">
              No teacher-approved refunds awaiting final System Admin sign-off.
            </p>
          ) : (
            teacherApprovedRefunds.map((pay) => (
              <div
                key={pay.id}
                className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div>
                  <p className="text-[14.5px] font-semibold text-[var(--tone-ink)]">
                    {pay.studentName} · {formatKES(pay.amountKES)}
                  </p>
                  <p className="mt-0.5 text-[13px] text-[var(--tone-ink-muted)]">
                    {pay.refundReason} ·{' '}
                    <span className="font-mono-code text-[12px]">{pay.mpesaReceipt}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => approveRefundStage(pay.id, 'system_admin')}
                  className="min-h-[38px] self-start rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] sm:self-auto"
                >
                  Approve final refund
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Immutable Hash-Chained Platform Audit Log */}
      <AuditLogViewer entries={state.auditLog} onVerifyChain={verifyAuditChain} />
    </div>
  );
};
