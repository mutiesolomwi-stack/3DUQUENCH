import React, { useEffect, useState } from 'react';
import { BookOpen, FileSpreadsheet, Users } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { AuditLogViewer } from '../attendance/AuditLogViewer';
import { DeviceApprovalQueue } from '../device/DeviceApprovalQueue';
import { formatKES } from '../../lib/verification';
import { ROLE_SHORT_LABELS } from '../../lib/navigation/navConfig';

interface AdminViewProps {
  onNavigateTab?: (tab: 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications') => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ onNavigateTab }) => {
  const {
    state,
    session,
    grantExemption,
    updateOrgSettings,
    verifyAuditChain,
  } = useEduquench();

  const activeOrgId = session?.activeOrgId || state.organizations[0]?.id;
  const org = state.organizations.find((o) => o.id === activeOrgId) || state.organizations[0];
  const orgClasses = state.classes.filter((c) => c.orgId === org.id);
  const orgMembers = state.profiles.filter((p) => p.roles.some((r) => r.orgId === org.id));
  const orgSessions = state.sessions.filter((s) => orgClasses.some((c) => c.id === s.classId));
  const orgPayments = state.payments.filter((p) => p.orgId === org.id);
  const orgAttendance = state.attendance.filter((a) => orgClasses.some((c) => c.id === a.classId));
  const orgAudit = state.auditLog.filter((a) => !a.orgId || a.orgId === org.id);

  const [exName, setExName] = useState('');
  const [exAdm, setExAdm] = useState('');
  const [exReason, setExReason] = useState('');
  const [exSaved, setExSaved] = useState(false);

  const [budgetInput, setBudgetInput] = useState(String(org.smsBudgetKES));

  useEffect(() => {
    setBudgetInput(String(org.smsBudgetKES));
  }, [org.id, org.smsBudgetKES]);

  const totalCollected = orgPayments
    .filter((p) => p.status !== 'refunded')
    .reduce((sum, p) => sum + p.amountKES, 0);

  const verifiedAll = orgAttendance.filter((r) =>
    ['verified_present', 'excused', 'overridden'].includes(r.status)
  ).length;
  const overallRate = orgAttendance.length
    ? Math.round((verifiedAll / orgAttendance.length) * 100)
    : 0;

  const handleGrantExemption = (e: React.FormEvent) => {
    e.preventDefault();
    grantExemption(orgClasses[0]?.id || 'cls-math-9e', exName, exAdm, exReason);
    setExName('');
    setExAdm('');
    setExReason('');
    setExSaved(true);
    window.setTimeout(() => setExSaved(false), 3000);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            School administration · {org.name} ({org.county})
          </p>
          <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
            Overview, users, classes &amp; reports
          </h1>
        </div>
        {onNavigateTab && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('setup')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-4 text-[13px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
            >
              <BookOpen className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
              <span>Manage classes</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[var(--tone-accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
            >
              <FileSpreadsheet className="h-4 w-4" strokeWidth={1.7} />
              <span>Open reports</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">School attendance rate</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {overallRate}%
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Across {orgSessions.length} sessions
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Confirmed M-Pesa total</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {formatKES(totalCollected)}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            {org.shortCodeType} {org.shortCode} · Daraja reconciled
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">School users</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-accent)]">
            {orgMembers.length}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Staff, students &amp; linked parents
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Active classes</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {orgClasses.length}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Status: <span className="capitalize font-medium">{org.status}</span>
          </p>
        </div>
      </div>

      {/* School Users & Classes Directory */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="tone-paper overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[var(--tone-border)] px-5 py-4">
            <Users className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
            <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              School users ({orgMembers.length})
            </h2>
          </div>
          <div className="max-h-72 divide-y divide-[var(--tone-border)] overflow-y-auto">
            {orgMembers.map((member) => {
              const orgRoles = member.roles
                .filter((r) => r.orgId === org.id)
                .map((r) => ROLE_SHORT_LABELS[r.role]);
              return (
                <div key={member.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-[var(--tone-ink)]">
                      {member.fullName}
                    </p>
                    <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
                      {member.email}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    {orgRoles.map((label) => (
                      <span
                        key={label}
                        className="rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 px-2.5 py-0.5 text-[11px] font-medium text-[var(--tone-ink-muted)]"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="tone-paper overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[var(--tone-border)] px-5 py-4">
            <BookOpen className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
            <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              Classes ({orgClasses.length})
            </h2>
          </div>
          <div className="max-h-72 divide-y divide-[var(--tone-border)] overflow-y-auto">
            {orgClasses.length === 0 ? (
              <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                No classes registered for {org.name} yet.
              </p>
            ) : (
              orgClasses.map((cls) => (
                <div key={cls.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-[var(--tone-ink)]">
                      {cls.title}
                    </p>
                    <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
                      {cls.academicLevel} · {cls.scheduleSummary}
                    </p>
                  </div>
                  <span className="font-mono-code shrink-0 rounded-full border border-[var(--tone-border)] px-2.5 py-0.5 text-[11px] text-[var(--tone-accent)]">
                    {cls.inviteCode}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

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

      {/* Scoped Immutable Hash-Chained Audit Log Viewer */}
      <AuditLogViewer
        entries={orgAudit}
        onVerifyChain={verifyAuditChain}
      />
    </div>
  );
};
