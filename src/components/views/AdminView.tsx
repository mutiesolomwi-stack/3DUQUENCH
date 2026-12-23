import React, { useState } from 'react';
import { CheckCircle2, Lock, ShieldCheck, ShieldAlert } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { DeviceApprovalQueue } from '../device/DeviceApprovalQueue';
import { formatDateShort, formatEAT, formatKES } from '../../lib/verification';

export const AdminView: React.FC = () => {
  const {
    state,
    session,
    grantExemption,
    approveOrganization,
    approveRefundStage,
    updateOrgSettings,
    verifyAuditChain,
  } = useEduquench();

  const isSystemAdmin = session?.activeRole === 'system_admin';
  const org = state.organizations[0];

  const [exName, setExName] = useState('');
  const [exAdm, setExAdm] = useState('');
  const [exReason, setExReason] = useState('');
  const [exSaved, setExSaved] = useState(false);

  const [budgetInput, setBudgetInput] = useState(String(org.smsBudgetKES));
  const [chainResult, setChainResult] = useState<{
    valid: boolean;
    checked: number;
    brokenAtSeq?: number;
  } | null>(null);

  const totalCollected = state.payments
    .filter((p) => p.status !== 'refunded')
    .reduce((sum, p) => sum + p.amountKES, 0);
  const totalCommission = state.payments
    .filter((p) => p.status !== 'refunded')
    .reduce((sum, p) => sum + p.commissionKES, 0);
  const teacherApprovedRefunds = state.payments.filter(
    (p) => p.status === 'refund_teacher_approved'
  );

  const verifiedAll = state.attendance.filter((r) =>
    ['verified_present', 'excused', 'overridden'].includes(r.status)
  ).length;
  const overallRate = state.attendance.length
    ? Math.round((verifiedAll / state.attendance.length) * 100)
    : 0;

  const handleGrantExemption = (e: React.FormEvent) => {
    e.preventDefault();
    grantExemption('cls-math-9e', exName, exAdm, exReason);
    setExName('');
    setExAdm('');
    setExReason('');
    setExSaved(true);
    window.setTimeout(() => setExSaved(false), 3000);
  };

  const handleVerifyChain = async () => {
    const res = await verifyAuditChain();
    setChainResult(res);
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
          {isSystemAdmin ? 'System administration · All Kenyan schools' : `School administration · ${org.name}`}
        </p>
        <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
          {isSystemAdmin ? 'Approvals, commissions & audit log' : 'Analytics, exemptions & budget'}
        </h1>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">School attendance rate</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {overallRate}%
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Across {state.sessions.length} Term 1 sessions
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Confirmed M-Pesa total</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {formatKES(totalCollected)}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Paybill {org.shortCode} · Daraja reconciled
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Platform commission</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-accent)]">
            {formatKES(totalCommission)}
          </p>
          <p className="mt-1 tabular-nums text-[12px] text-[var(--tone-ink-muted)]">
            {org.commissionPct}% rate · School keeps remainder
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Audit chain entries</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {state.auditLog.length}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Append-only · Locked for all roles
          </p>
        </div>
      </div>

      {/* System Admin: School Approval Queue + Final Refunds */}
      {isSystemAdmin && (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="tone-paper overflow-hidden">
            <div className="border-b border-[var(--tone-border)] px-5 py-4">
              <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
                School approval queue
              </h2>
            </div>
            <div className="divide-y divide-[var(--tone-border)]">
              {state.organizations.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
                  <div>
                    <p className="text-[15px] font-semibold text-[var(--tone-ink)]">{o.name}</p>
                    <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                      {o.county} · {o.shortCodeType} {o.shortCode} ·{' '}
                      <span className="capitalize font-medium text-[var(--tone-ink)]">
                        {o.status}
                      </span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {o.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => approveOrganization(o.id, 'approved')}
                        className="h-9 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white"
                      >
                        Approve school
                      </button>
                    )}
                    {o.status === 'approved' && o.id !== 'org-1' && (
                      <button
                        type="button"
                        onClick={() => approveOrganization(o.id, 'suspended')}
                        className="h-9 rounded-full border border-[var(--tone-border)] px-4 text-[12.5px] font-medium text-[var(--tone-ink-muted)]"
                      >
                        Suspend
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="tone-paper overflow-hidden">
            <div className="border-b border-[var(--tone-border)] px-5 py-4">
              <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
                Final refund approvals ({teacherApprovedRefunds.length})
              </h2>
            </div>
            <div className="divide-y divide-[var(--tone-border)]">
              {teacherApprovedRefunds.length === 0 ? (
                <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                  No refunds awaiting final system admin sign-off.
                </p>
              ) : (
                teacherApprovedRefunds.map((pay) => (
                  <div key={pay.id} className="p-5">
                    <p className="text-[14.5px] font-semibold text-[var(--tone-ink)]">
                      {pay.studentName} · {formatKES(pay.amountKES)}
                    </p>
                    <p className="mt-1 text-[13px] text-[var(--tone-ink-muted)]">
                      Teacher approved · {pay.refundReason} ·{' '}
                      <span className="font-mono-code">{pay.mpesaReceipt}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => approveRefundStage(pay.id, 'system_admin')}
                      className="mt-3 h-9 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white"
                    >
                      Approve final refund
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {/* Device Change Requests Approval Queue */}
      <DeviceApprovalQueue orgId={org.id} />

      {/* Attendance Trend Chart (clean inline SVG bar visual) + SMS Budget */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="tone-paper p-6 lg:col-span-7">
          <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
            Weekly verified attendance trend
          </h2>
          <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
            Share of students meeting time and check thresholds per week (Term 1, 2027).
          </p>
          <div className="mt-6 grid h-44 grid-cols-7 items-end gap-3 border-b border-[var(--tone-border)] pb-2">
            {[
              ['Wk 1', 72],
              ['Wk 2', 78],
              ['Wk 3', 84],
              ['Wk 4', 81],
              ['Wk 5', 89],
              ['Wk 6', 91],
              ['Wk 7', overallRate || 86],
            ].map(([label, pct]) => (
              <div key={String(label)} className="flex h-full flex-col items-center justify-end gap-2">
                <span className="tabular-nums text-[11.5px] font-medium text-[var(--tone-ink-muted)]">
                  {pct}%
                </span>
                <div
                  className="w-full max-w-[44px] rounded-t-lg bg-[var(--tone-accent)]/85 transition-all"
                  style={{ height: `${pct}%` }}
                />
                <span className="text-[11.5px] text-[var(--tone-ink-subtle)]">{label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="tone-paper p-6 lg:col-span-5">
          <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
            SMS &amp; WhatsApp message budget
          </h2>
          <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
            Free push and in-app alerts run first. Paid SMS uses Africa’s Talking.
          </p>
          <div className="mt-5">
            <div className="flex justify-between text-[13.5px]">
              <span className="text-[var(--tone-ink-muted)]">Spent this month</span>
              <span className="tabular-nums font-semibold text-[var(--tone-ink)]">
                {formatKES(org.smsSpentKES)} / {formatKES(org.smsBudgetKES)}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--tone-paper-muted)]">
              <div
                className="h-full rounded-full bg-[var(--tone-accent)]"
                style={{
                  width: `${Math.min(100, (org.smsSpentKES / Math.max(1, org.smsBudgetKES)) * 100)}%`,
                }}
              />
            </div>
          </div>
          <div className="mt-5 flex gap-2">
            <input
              type="number"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              className="tabular-nums h-10 flex-1 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[14px]"
            />
            <button
              type="button"
              onClick={() => updateOrgSettings(org.id, { smsBudgetKES: Number(budgetInput) || 12000 })}
              className="h-10 rounded-full bg-[var(--tone-pill-bg)] px-4 text-[13px] font-medium text-[var(--tone-pill-ink)]"
            >
              Update cap
            </button>
          </div>
          <label className="mt-4 inline-flex items-center gap-2 text-[13px] text-[var(--tone-ink-muted)]">
            <input
              type="checkbox"
              checked={org.whatsappEnabled}
              onChange={(e) =>
                updateOrgSettings(org.id, { whatsappEnabled: e.target.checked })
              }
              className="h-4 w-4 accent-[var(--tone-accent)]"
            />
            <span>Enable WhatsApp reminders (paid by school)</span>
          </label>
        </section>
      </div>

      {/* Grant Free Access (Scholarship / Staff / Trial) */}
      <section className="tone-paper p-6">
        <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
          Grant manual exemption (scholarship, staff, or free trial)
        </h2>
        <form onSubmit={handleGrantExemption} className="mt-4 grid gap-3 md:grid-cols-4">
          <input
            type="text"
            required
            value={exName}
            onChange={(e) => setExName(e.target.value)}
            placeholder="Student full name"
            className="h-11 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base sm:text-[13.5px]"
          />
          <input
            type="text"
            required
            value={exAdm}
            onChange={(e) => setExAdm(e.target.value)}
            placeholder="Admission no."
            className="font-mono-code h-11 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base sm:text-[13.5px]"
          />
          <input
            type="text"
            required
            value={exReason}
            onChange={(e) => setExReason(e.target.value)}
            placeholder="Reason (e.g., County bursary)"
            className="h-11 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base sm:text-[13.5px]"
          />
          <button
            type="submit"
            className="h-11 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-white"
          >
            Grant access
          </button>
        </form>
        {exSaved && (
          <p className="mt-2 text-[13px] font-medium text-[var(--tone-success)]">
            Exemption recorded and appended to the audit log.
          </p>
        )}
      </section>

      {/* Immutable Hash-Chained Audit Log Viewer */}
      <section className="tone-paper overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--tone-border)] px-5 py-4 sm:px-6">
          <div>
            <h2 className="flex items-center gap-2 text-[17px] font-semibold text-[var(--tone-ink)]">
              <Lock className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
              <span>Immutable audit log</span>
            </h2>
            <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
              Insert-only hash chain. No role — including system admins — can edit or delete rows.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {chainResult && (
              <span
                className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${
                  chainResult.valid ? 'text-[var(--tone-success)]' : 'text-[var(--tone-danger)]'
                }`}
              >
                {chainResult.valid ? (
                  <ShieldCheck className="h-4 w-4" />
                ) : (
                  <ShieldAlert className="h-4 w-4" />
                )}
                <span>
                  {chainResult.valid
                    ? `Chain intact (${chainResult.checked} entries)`
                    : `Mismatch at #${chainResult.brokenAtSeq}`}
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={() => void handleVerifyChain()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border-strong)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>Verify chain</span>
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-[13px]">
            <thead className="border-b border-[var(--tone-border)] text-[12px] font-medium text-[var(--tone-ink-subtle)]">
              <tr>
                <th className="px-5 py-3">#</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Target</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Digest</th>
                <th className="px-5 py-3 text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--tone-border)]">
              {[...state.auditLog].reverse().map((row) => (
                <tr key={row.id} className="hover:bg-[var(--tone-paper-muted)]/35">
                  <td className="tabular-nums px-5 py-3 text-[var(--tone-ink-subtle)]">{row.seq}</td>
                  <td className="font-mono-code px-4 py-3 text-[12px] text-[var(--tone-accent)]">
                    {row.action}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-medium text-[var(--tone-ink)]">{row.target}</span>
                    {row.reason && (
                      <span className="block text-[12px] text-[var(--tone-ink-subtle)]">
                        {row.reason}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-[var(--tone-ink-muted)]">{row.actorName}</td>
                  <td className="font-mono-code px-4 py-3 text-[11.5px] text-[var(--tone-ink-subtle)]">
                    {row.hash.slice(0, 12)}…
                  </td>
                  <td className="tabular-nums px-5 py-3 text-right text-[12px] text-[var(--tone-ink-subtle)]">
                    {formatDateShort(row.timestamp)} · {formatEAT(row.timestamp)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
