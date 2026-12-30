import React, { useMemo, useState } from 'react';
import {
  Building2,
  CreditCard,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { AuditLogViewer } from '../attendance/AuditLogViewer';
import { SummaryStatCard } from '../dashboard/SummaryStatCard';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { DrawerField, DrawerSection, RecordDrawer } from '../ui/RecordDrawer';
import { StatusText, type SemanticTone } from '../ui/StatusText';
import { formatDateShort, formatKES } from '../../lib/verification';
import { KENYAN_COUNTIES } from '../../lib/constants/kenyanCounties';
import type { Organization, PaymentRecord } from '../../types/eduquench';

function getOrgStatusMeta(status: Organization['status']): { tone: SemanticTone; label: string } {
  if (status === 'approved') return { tone: 'success', label: 'Approved' };
  if (status === 'pending') return { tone: 'warning', label: 'Pending review' };
  return { tone: 'danger', label: 'Suspended' };
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

/**
 * Platform-Wide System Admin Dashboard.
 * Pairs paginated, searchable DataTables with slide-over RecordDrawers so admins
 * can review schools and refunds without ever losing table page or filter state.
 */
export const SystemAdminView: React.FC = () => {
  const { state, approveOrganization, approveRefundStage, verifyAuditChain } = useEduquench();
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'suspended'>('all');
  const [countyFilter, setCountyFilter] = useState<string>('all');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [orgDrawerTab, setOrgDrawerTab] = useState<string>('overview');
  const [selectedRefundId, setSelectedRefundId] = useState<string | null>(null);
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
          countyFilter === 'all' || o.county.toLowerCase() === countyFilter.toLowerCase();
        return matchesStatus && matchesCounty;
      }),
    [countyFilter, filter, state.organizations]
  );

  const selectedOrg = useMemo(
    () => state.organizations.find((o) => o.id === selectedOrgId) || null,
    [selectedOrgId, state.organizations]
  );

  const getApplicantForOrg = (o: Organization) => {
    const fallback = state.profiles.find(
      (p) =>
        p.id === o.applicantUserId ||
        p.roles.some((r) => r.orgId === o.id && r.role === 'school_admin')
    );
    return {
      name: o.applicantName || fallback?.fullName || '',
      email: o.applicantEmail || fallback?.email || '',
      phone: o.applicantPhone || fallback?.phone || '',
    };
  };

  const totalCollected = state.payments
    .filter((p) => p.status !== 'refunded')
    .reduce((sum, p) => sum + p.amountKES, 0);
  const totalCommission = state.payments
    .filter((p) => p.status !== 'refunded')
    .reduce((sum, p) => sum + p.commissionKES, 0);
  const teacherApprovedRefunds = useMemo(
    () => state.payments.filter((p) => p.status === 'refund_teacher_approved'),
    [state.payments]
  );
  const selectedRefund = useMemo(
    () => teacherApprovedRefunds.find((p) => p.id === selectedRefundId) || null,
    [selectedRefundId, teacherApprovedRefunds]
  );

  const orgColumns: DataTableColumn<Organization>[] = [
    {
      id: 'school',
      header: 'School',
      cell: (o) => {
        const applicant = getApplicantForOrg(o);
        return (
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[11.5px] font-semibold text-[var(--tone-accent)]">
              {getInitials(o.name)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-medium text-[var(--tone-ink)]">{o.name}</p>
              <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
                {applicant.email || `${o.county} County`}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      id: 'county',
      header: 'County',
      cell: (o) => <span className="text-[var(--tone-ink-muted)]">{o.county}</span>,
    },
    {
      id: 'shortcode',
      header: 'M-Pesa account',
      cell: (o) => (
        <span className="font-mono-code whitespace-nowrap text-[12px] text-[var(--tone-ink-muted)]">
          {o.shortCodeType} {o.shortCode}
        </span>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (o) => {
        const meta = getOrgStatusMeta(o.status);
        return <StatusText tone={meta.tone} label={meta.label} compact />;
      },
    },
    {
      id: 'users',
      header: 'Users',
      align: 'right',
      cell: (o) => (
        <span className="text-[var(--tone-ink)]">
          {state.profiles.filter((p) => p.roles.some((r) => r.orgId === o.id)).length}
        </span>
      ),
    },
    {
      id: 'classes',
      header: 'Classes',
      align: 'right',
      cell: (o) => (
        <span className="text-[var(--tone-ink-muted)]">
          {state.classes.filter((c) => c.orgId === o.id).length}
        </span>
      ),
    },
    {
      id: 'commission',
      header: 'Fee rate',
      align: 'right',
      cell: (o) => <span className="text-[var(--tone-ink-muted)]">{o.commissionPct}%</span>,
    },
  ];

  const refundColumns: DataTableColumn<PaymentRecord>[] = [
    {
      id: 'student',
      header: 'Student',
      cell: (pay) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-[var(--tone-ink)]">{pay.studentName}</p>
          <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">{pay.classTitle}</p>
        </div>
      ),
    },
    {
      id: 'receipt',
      header: 'M-Pesa receipt',
      cell: (pay) => (
        <span className="font-mono-code text-[12px] text-[var(--tone-accent)]">
          {pay.mpesaReceipt}
        </span>
      ),
    },
    {
      id: 'reason',
      header: 'Reason',
      cell: (pay) => (
        <span className="line-clamp-1 max-w-[260px] text-[13px] text-[var(--tone-ink-muted)]">
          {pay.refundReason || 'Requested by student'}
        </span>
      ),
    },
    {
      id: 'date',
      header: 'Submitted',
      cell: (pay) => (
        <span className="whitespace-nowrap text-[12.5px] text-[var(--tone-ink-subtle)]">
          {formatDateShort(pay.createdAt)}
        </span>
      ),
    },
    {
      id: 'amount',
      header: 'Amount',
      align: 'right',
      cell: (pay) => (
        <span className="font-semibold text-[var(--tone-ink)]">{formatKES(pay.amountKES)}</span>
      ),
    },
  ];

  const selectedApplicant = selectedOrg ? getApplicantForOrg(selectedOrg) : null;
  const selectedOrgStatus = selectedOrg ? getOrgStatusMeta(selectedOrg.status) : null;
  const selectedOrgMembers = selectedOrg
    ? state.profiles.filter((p) => p.roles.some((r) => r.orgId === selectedOrg.id)).length
    : 0;
  const selectedOrgClasses = selectedOrg
    ? state.classes.filter((c) => c.orgId === selectedOrg.id).length
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <p className="text-[12.5px] font-medium text-[var(--tone-ink-subtle)]">
          System administration · Platform-wide Kenyan schools
        </p>
        <h1 className="font-greeting text-[34px] leading-tight text-[var(--tone-ink)] sm:text-[40px]">
          School approvals &amp; governance
        </h1>
      </div>

      {/* Platform KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryStatCard
          label="Registered schools"
          value={counts.all}
          hint={`${counts.approved} approved · ${counts.pending} pending`}
          icon={Building2}
          tone="default"
        />
        <SummaryStatCard
          label="Platform accounts"
          value={state.profiles.length}
          hint={`Across ${state.classes.length} active classes`}
          icon={Users}
          tone="default"
        />
        <SummaryStatCard
          label="Platform commission"
          value={formatKES(totalCommission)}
          hint={`From ${formatKES(totalCollected)} gross M-Pesa`}
          icon={Wallet}
          tone="accent"
        />
        <SummaryStatCard
          label="Pending sign-offs"
          value={counts.pending + teacherApprovedRefunds.length}
          hint={`${counts.pending} schools · ${teacherApprovedRefunds.length} refunds`}
          icon={ShieldCheck}
          tone={counts.pending + teacherApprovedRefunds.length > 0 ? 'warning' : 'success'}
        />
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-2.5 text-[13px] font-medium ${
            feedback.ok
              ? 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
              : 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Schools Directory & Approval Queue (Click any row to open side panel) */}
      <DataTable
        title="School directory & approval queue"
        subtitle="Select any school row to inspect applicant details, billing limits, or approve access."
        data={visibleOrgs}
        columns={orgColumns}
        getRowId={(o) => o.id}
        activeRowId={selectedOrgId}
        onRowClick={(o) => {
          setSelectedOrgId(o.id);
          setOrgDrawerTab('overview');
          setDecliningOrgId(null);
          setDeclineReason('');
        }}
        searchPlaceholder="Search schools, counties, or emails…"
        searchFilter={(o, q) => {
          const applicant = getApplicantForOrg(o);
          return (
            o.name.toLowerCase().includes(q) ||
            o.county.toLowerCase().includes(q) ||
            o.shortCode.toLowerCase().includes(q) ||
            applicant.name.toLowerCase().includes(q) ||
            applicant.email.toLowerCase().includes(q)
          );
        }}
        filterSlot={
          <>
            <select
              aria-label="Filter schools by county"
              value={countyFilter}
              onChange={(e) => setCountyFilter(e.target.value)}
              className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-2.5 text-[12.5px] font-medium text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none"
            >
              <option value="all">All counties</option>
              {KENYAN_COUNTIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-0.5 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 p-0.5">
              {(['all', 'pending', 'approved', 'suspended'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`h-8 whitespace-nowrap rounded-md px-2.5 text-[12px] font-medium capitalize transition-colors ${
                    filter === tab
                      ? 'bg-[var(--tone-paper-solid)] text-[var(--tone-ink)] shadow-sm'
                      : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                  }`}
                >
                  {tab} ({counts[tab]})
                </button>
              ))}
            </div>
          </>
        }
        exportCsv={{
          filename: 'eduquench-schools.csv',
          headers: ['School Name', 'County', 'Status', 'M-Pesa Type', 'Short Code', 'Users', 'Classes', 'Commission %', 'Applicant Email'],
          buildRows: (rows) =>
            rows.map((o) => [
              o.name,
              o.county,
              o.status,
              o.shortCodeType,
              o.shortCode,
              String(state.profiles.filter((p) => p.roles.some((r) => r.orgId === o.id)).length),
              String(state.classes.filter((c) => c.orgId === o.id).length),
              String(o.commissionPct),
              getApplicantForOrg(o).email,
            ]),
        }}
        itemLabel="schools"
        emptyTitle="No schools registered yet"
        emptyDescription="New School Admin applications will appear here for your review and approval."
      />

      {/* Final Refund Approvals */}
      <DataTable
        title={`Final refund approvals (${teacherApprovedRefunds.length})`}
        subtitle="Teacher-approved refunds awaiting final System Admin sign-off."
        data={teacherApprovedRefunds}
        columns={refundColumns}
        getRowId={(p) => p.id}
        activeRowId={selectedRefundId}
        onRowClick={(p) => setSelectedRefundId(p.id)}
        searchPlaceholder="Search student or M-Pesa receipt…"
        searchFilter={(p, q) =>
          p.studentName.toLowerCase().includes(q) ||
          p.mpesaReceipt.toLowerCase().includes(q) ||
          p.classTitle.toLowerCase().includes(q)
        }
        itemLabel="refunds"
        emptyTitle="All refund sign-offs are clear"
        emptyDescription="No teacher-approved refunds are currently waiting for System Admin approval."
      />

      {/* Immutable Hash-Chained Platform Audit Log */}
      <AuditLogViewer entries={state.auditLog} onVerifyChain={verifyAuditChain} />

      {/* Slide-over School Detail Drawer */}
      <RecordDrawer
        open={Boolean(selectedOrg)}
        onClose={() => {
          setSelectedOrgId(null);
          setDecliningOrgId(null);
          setDeclineReason('');
        }}
        title={selectedOrg?.name || ''}
        subtitle={
          selectedOrg
            ? `${selectedOrg.county} County · ${selectedOrg.shortCodeType} ${selectedOrg.shortCode}`
            : undefined
        }
        avatarText={selectedOrg ? getInitials(selectedOrg.name) : undefined}
        status={
          selectedOrgStatus ? (
            <StatusText tone={selectedOrgStatus.tone} label={selectedOrgStatus.label} compact />
          ) : undefined
        }
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'applicant', label: 'Applicant' },
          { id: 'billing', label: 'Billing & limits' },
        ]}
        activeTab={orgDrawerTab}
        onTabChange={setOrgDrawerTab}
        footerLeft={
          selectedOrg && selectedOrgStatus ? (
            <StatusText tone={selectedOrgStatus.tone} label={selectedOrgStatus.label} />
          ) : null
        }
        footerRight={
          selectedOrg && (
            <>
              {selectedOrg.status !== 'approved' && (
                <>
                  {selectedOrg.status === 'pending' && decliningOrgId !== selectedOrg.id && (
                    <button
                      type="button"
                      disabled={busyOrgId === selectedOrg.id}
                      onClick={() => {
                        setDecliningOrgId(selectedOrg.id);
                        setDeclineReason('');
                      }}
                      className="h-9 rounded-lg border border-[var(--tone-border-strong)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-danger)] hover:text-[var(--tone-danger)] disabled:opacity-60"
                    >
                      Decline
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busyOrgId === selectedOrg.id}
                    onClick={() => void handleReviewOrg(selectedOrg.id, 'approved')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>{busyOrgId === selectedOrg.id ? 'Saving…' : 'Approve school'}</span>
                  </button>
                </>
              )}
              {selectedOrg.status === 'approved' && (
                <button
                  type="button"
                  disabled={busyOrgId === selectedOrg.id}
                  onClick={() => void handleReviewOrg(selectedOrg.id, 'suspended')}
                  className="h-9 rounded-lg border border-[var(--tone-border-strong)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-danger)] hover:text-[var(--tone-danger)] disabled:opacity-60"
                >
                  {busyOrgId === selectedOrg.id ? 'Saving…' : 'Suspend'}
                </button>
              )}
            </>
          )
        }
      >
        {selectedOrg && orgDrawerTab === 'overview' && (
          <>
            <DrawerSection title="Institution" subtitle="School identity and approval record">
              <DrawerField label="School name" value={selectedOrg.name} />
              <DrawerField label="County" value={`${selectedOrg.county} County`} />
              <DrawerField
                label="M-Pesa account"
                value={`${selectedOrg.shortCodeType} ${selectedOrg.shortCode}`}
                mono
                copyValue={selectedOrg.shortCode}
              />
              <DrawerField label="Registered on" value={formatDateShort(selectedOrg.createdAt)} />
              <DrawerField label="Organization ID" value={selectedOrg.id} mono copyValue={selectedOrg.id} />
            </DrawerSection>

            <DrawerSection title="Activity" subtitle="Users and classes linked to this school">
              <DrawerField label="Total users" value={selectedOrgMembers} />
              <DrawerField label="Active classes" value={selectedOrgClasses} />
              <DrawerField
                label="WhatsApp alerts"
                value={selectedOrg.whatsappEnabled ? 'Enabled' : 'Disabled'}
              />
            </DrawerSection>

            {selectedOrg.status === 'suspended' && selectedOrg.rejectionReason && (
              <DrawerSection title="Review note">
                <DrawerField
                  label="Reason"
                  value={selectedOrg.rejectionReason}
                  highlight="danger"
                />
              </DrawerSection>
            )}

            {decliningOrgId === selectedOrg.id && (
              <div className="space-y-3 rounded-xl border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)]/50 p-4">
                <p className="text-[13px] font-semibold text-[var(--tone-danger)]">
                  Decline school application
                </p>
                <input
                  type="text"
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  placeholder="Optional reason shown to the applicant…"
                  className="h-9 w-full rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3 text-[13px] text-[var(--tone-ink)] focus:border-[var(--tone-danger)] focus:outline-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDecliningOrgId(null);
                      setDeclineReason('');
                    }}
                    className="h-8 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3 text-[12px] font-medium text-[var(--tone-ink-muted)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyOrgId === selectedOrg.id}
                    onClick={() =>
                      void handleReviewOrg(selectedOrg.id, 'suspended', declineReason)
                    }
                    className="h-8 rounded-lg bg-[var(--tone-danger)] px-3 text-[12px] font-medium text-white hover:opacity-90 disabled:opacity-60"
                  >
                    Confirm decline
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {selectedOrg && selectedApplicant && orgDrawerTab === 'applicant' && (
          <DrawerSection title="Primary applicant" subtitle="Contact submitted with this school application">
            <DrawerField label="Full name" value={selectedApplicant.name || 'Not provided'} />
            <DrawerField
              label="Email"
              value={selectedApplicant.email || 'Not provided'}
              copyValue={selectedApplicant.email || undefined}
            />
            <DrawerField
              label="Phone"
              value={selectedApplicant.phone || 'Not provided'}
              mono
              copyValue={selectedApplicant.phone || undefined}
            />
            <DrawerField
              label="Approved at"
              value={selectedOrg.approvedAt ? formatDateShort(selectedOrg.approvedAt) : 'Not approved yet'}
            />
          </DrawerSection>
        )}

        {selectedOrg && orgDrawerTab === 'billing' && (
          <DrawerSection title="Commercial settings" subtitle="Fees and messaging caps">
            <DrawerField label="Commission rate" value={`${selectedOrg.commissionPct}%`} highlight="accent" />
            <DrawerField label="SMS budget" value={formatKES(selectedOrg.smsBudgetKES)} />
            <DrawerField label="SMS spent" value={formatKES(selectedOrg.smsSpentKES)} />
            <DrawerField
              label="Remaining budget"
              value={formatKES(Math.max(0, selectedOrg.smsBudgetKES - selectedOrg.smsSpentKES))}
            />
            <DrawerField
              label="WhatsApp reminders"
              value={selectedOrg.whatsappEnabled ? 'Enabled' : 'Disabled'}
            />
          </DrawerSection>
        )}
      </RecordDrawer>

      {/* Slide-over Refund Detail Drawer */}
      <RecordDrawer
        open={Boolean(selectedRefund)}
        onClose={() => setSelectedRefundId(null)}
        title={selectedRefund?.studentName || ''}
        subtitle={selectedRefund ? `${selectedRefund.classTitle}` : undefined}
        avatarText={selectedRefund ? getInitials(selectedRefund.studentName) : undefined}
        status={<StatusText tone="warning" label="Stage 2 pending" compact />}
        footerLeft={
          selectedRefund && (
            <span className="inline-flex items-center gap-1.5 tabular-nums font-medium text-[var(--tone-ink)]">
              <CreditCard className="h-3.5 w-3.5 text-[var(--tone-ink-subtle)]" />
              <span>{formatKES(selectedRefund.amountKES)}</span>
            </span>
          )
        }
        footerRight={
          selectedRefund && (
            <button
              type="button"
              onClick={() => {
                approveRefundStage(selectedRefund.id, 'system_admin');
                setSelectedRefundId(null);
              }}
              className="h-9 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
            >
              Approve final refund
            </button>
          )
        }
      >
        {selectedRefund && (
          <DrawerSection title="Refund request" subtitle="Already verified by class teacher">
            <DrawerField label="Student" value={selectedRefund.studentName} />
            <DrawerField label="Class" value={selectedRefund.classTitle} />
            <DrawerField
              label="M-Pesa receipt"
              value={selectedRefund.mpesaReceipt}
              mono
              copyValue={selectedRefund.mpesaReceipt}
              highlight="accent"
            />
            <DrawerField label="Amount" value={formatKES(selectedRefund.amountKES)} />
            <DrawerField label="Commission" value={formatKES(selectedRefund.commissionKES)} />
            <DrawerField
              label="Reason"
              value={selectedRefund.refundReason || 'No reason provided'}
            />
            <DrawerField label="Submitted" value={formatDateShort(selectedRefund.createdAt)} />
          </DrawerSection>
        )}
      </RecordDrawer>
    </div>
  );
};
