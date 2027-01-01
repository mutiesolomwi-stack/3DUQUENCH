import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CreditCard,
  Mail,
  MessageCircle,
  MessageSquare,
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { AuditLogViewer } from '../attendance/AuditLogViewer';
import { DemoReplyComposer } from '../admin/DemoReplyComposer';
import { SummaryStatCard } from '../dashboard/SummaryStatCard';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { DrawerField, DrawerSection, RecordDrawer } from '../ui/RecordDrawer';
import { StatusText, type SemanticTone } from '../ui/StatusText';
import { formatDateShort, formatKES } from '../../lib/verification';
import { KENYAN_COUNTIES } from '../../lib/constants/kenyanCounties';
import type { DemoReplyChannel } from '../../lib/schemas/demoRequests';
import type {
  DemoRequestStatus,
  Organization,
  PaymentRecord,
  SchoolDemoRequest,
} from '../../types/eduquench';

function getDemoStatusMeta(status: DemoRequestStatus): { tone: SemanticTone; label: string } {
  switch (status) {
    case 'new':
      return { tone: 'warning', label: 'New request' };
    case 'contacted':
      return { tone: 'accent', label: 'Contacted' };
    case 'scheduled':
      return { tone: 'success', label: 'Scheduled' };
    case 'converted':
      return { tone: 'success', label: 'Converted' };
    case 'archived':
      return { tone: 'neutral', label: 'Archived' };
  }
}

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
  const {
    state,
    currentUser,
    approveOrganization,
    approveRefundStage,
    updateDemoRequestStatus,
    verifyAuditChain,
  } = useEduquench();
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'suspended'>('all');
  const [demoFilter, setDemoFilter] = useState<'all' | DemoRequestStatus>('all');
  const [countyFilter, setCountyFilter] = useState<string>('all');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [orgDrawerTab, setOrgDrawerTab] = useState<string>('overview');
  const [selectedRefundId, setSelectedRefundId] = useState<string | null>(null);
  const [selectedDemoId, setSelectedDemoId] = useState<string | null>(null);
  const [demoDrawerTab, setDemoDrawerTab] = useState<string>('reply');
  const [demoReplyChannel, setDemoReplyChannel] = useState<DemoReplyChannel>('whatsapp');
  const [demoNotesDraft, setDemoNotesDraft] = useState('');
  const [busyDemoId, setBusyDemoId] = useState<string | null>(null);
  const [decliningOrgId, setDecliningOrgId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [busyOrgId, setBusyOrgId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const demoRequests = useMemo(() => state.demoRequests || [], [state.demoRequests]);
  const demoCounts = useMemo(
    () => ({
      all: demoRequests.length,
      new: demoRequests.filter((d) => d.status === 'new').length,
      contacted: demoRequests.filter((d) => d.status === 'contacted').length,
      scheduled: demoRequests.filter((d) => d.status === 'scheduled').length,
      converted: demoRequests.filter((d) => d.status === 'converted').length,
      archived: demoRequests.filter((d) => d.status === 'archived').length,
    }),
    [demoRequests]
  );
  const visibleDemoRequests = useMemo(
    () =>
      demoRequests.filter((d) => demoFilter === 'all' || d.status === demoFilter),
    [demoFilter, demoRequests]
  );
  const selectedDemo = useMemo(
    () => demoRequests.find((d) => d.id === selectedDemoId) || null,
    [demoRequests, selectedDemoId]
  );

  const handleUpdateDemo = async (
    demoId: string,
    status: DemoRequestStatus,
    notesOverride?: string
  ) => {
    setBusyDemoId(demoId);
    setFeedback(null);
    const res = await updateDemoRequestStatus(demoId, status, notesOverride ?? demoNotesDraft);
    setBusyDemoId(null);
    setFeedback({ ok: res.ok, text: res.message });
  };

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

  const demoColumns: DataTableColumn<SchoolDemoRequest>[] = [
    {
      id: 'school',
      header: 'School & contact',
      cell: (d) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[11.5px] font-semibold text-[var(--tone-accent)]">
            {getInitials(d.schoolName)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--tone-ink)]">{d.schoolName}</p>
            <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
              {d.contactName} · {d.role}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'contact',
      header: 'Contact details',
      cell: (d) => (
        <div className="min-w-0">
          <p className="truncate font-mono-code text-[12px] text-[var(--tone-ink)]">{d.phone}</p>
          <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">{d.email}</p>
        </div>
      ),
    },
    {
      id: 'plan',
      header: 'Size & model',
      cell: (d) => (
        <div className="min-w-0">
          <p className="truncate text-[13px] text-[var(--tone-ink)]">{d.studentCount} learners</p>
          <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">{d.model}</p>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (d) => {
        const meta = getDemoStatusMeta(d.status);
        return <StatusText tone={meta.tone} label={meta.label} compact />;
      },
    },
    {
      id: 'submitted',
      header: 'Requested',
      align: 'right',
      cell: (d) => (
        <span className="whitespace-nowrap text-[12.5px] text-[var(--tone-ink-subtle)]">
          {formatDateShort(d.createdAt)}
        </span>
      ),
    },
    {
      id: 'reply',
      header: 'Reply',
      align: 'right',
      cell: (d) => (
        <div
          className="inline-flex items-center justify-end gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          {(
            [
              ['whatsapp', 'Reply on WhatsApp', MessageCircle],
              ['sms', 'Reply by SMS', MessageSquare],
              ['email', 'Reply by Email', Mail],
            ] as const
          ).map(([ch, title, Icon]) => (
            <button
              key={ch}
              type="button"
              title={title}
              aria-label={`${title} to ${d.contactName}`}
              onClick={() => {
                setSelectedDemoId(d.id);
                setDemoNotesDraft(d.adminNotes || '');
                setDemoReplyChannel(ch);
                setDemoDrawerTab('reply');
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)] transition-colors hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)]"
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          ))}
        </div>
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
          value={counts.pending + teacherApprovedRefunds.length + demoCounts.new}
          hint={`${counts.pending} schools · ${demoCounts.new} demos · ${teacherApprovedRefunds.length} refunds`}
          icon={ShieldCheck}
          tone={
            counts.pending + teacherApprovedRefunds.length + demoCounts.new > 0
              ? 'warning'
              : 'success'
          }
        />
      </div>

      {demoCounts.new > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] px-4 py-3">
          <div className="flex items-center gap-2.5 text-[13px] text-[var(--tone-ink)]">
            <CalendarClock className="h-4 w-4 shrink-0 text-[var(--tone-accent)]" />
            <span>
              <strong>
                {demoCounts.new} new school demo {demoCounts.new === 1 ? 'request' : 'requests'}
              </strong>{' '}
              waiting for follow-up.
            </span>
          </div>
          <a
            href="#school-demo-requests"
            className="text-[12.5px] font-semibold text-[var(--tone-accent)] hover:underline"
          >
            Review requests
          </a>
        </div>
      )}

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

      {/* School Demo Requests Queue */}
      <div id="school-demo-requests" className="scroll-mt-24">
        <DataTable
          title={`School demo requests (${demoCounts.all})`}
          subtitle="Incoming walkthrough and pricing bookings initiated from the landing page."
          data={visibleDemoRequests}
          columns={demoColumns}
          getRowId={(d) => d.id}
          activeRowId={selectedDemoId}
          onRowClick={(d) => {
            setSelectedDemoId(d.id);
            setDemoNotesDraft(d.adminNotes || '');
            setDemoDrawerTab('reply');
          }}
          searchPlaceholder="Search school, contact, phone, or email…"
          searchFilter={(d, q) =>
            d.schoolName.toLowerCase().includes(q) ||
            d.contactName.toLowerCase().includes(q) ||
            d.email.toLowerCase().includes(q) ||
            d.phone.toLowerCase().includes(q) ||
            d.model.toLowerCase().includes(q)
          }
          filterSlot={
            <div className="flex items-center gap-0.5 overflow-x-auto rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 p-0.5">
              {(['all', 'new', 'contacted', 'scheduled', 'converted', 'archived'] as const).map(
                (tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setDemoFilter(tab)}
                    className={`h-8 whitespace-nowrap rounded-md px-2.5 text-[12px] font-medium capitalize transition-colors ${
                      demoFilter === tab
                        ? 'bg-[var(--tone-paper-solid)] text-[var(--tone-ink)] shadow-sm'
                        : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                    }`}
                  >
                    {tab} ({demoCounts[tab]})
                  </button>
                )
              )}
            </div>
          }
          exportCsv={{
            filename: 'eduquench-demo-requests.csv',
            headers: [
              'School',
              'Contact',
              'Role',
              'Phone',
              'Email',
              'Learners',
              'Billing Model',
              'Status',
              'Notes',
              'Submitted',
            ],
            buildRows: (rows) =>
              rows.map((d) => [
                d.schoolName,
                d.contactName,
                d.role,
                d.phone,
                d.email,
                d.studentCount,
                d.model,
                d.status,
                d.notes || '',
                d.createdAt,
              ]),
          }}
          itemLabel="demo requests"
          emptyTitle="No school demo requests yet"
          emptyDescription="When a school submits the Book a school demo form, it appears here immediately and triggers a bell notification."
        />
      </div>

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

      {/* Slide-over School Demo Request Drawer */}
      <RecordDrawer
        open={Boolean(selectedDemo)}
        onClose={() => {
          setSelectedDemoId(null);
          setDemoNotesDraft('');
        }}
        title={selectedDemo?.schoolName || ''}
        subtitle={
          selectedDemo
            ? `${selectedDemo.contactName} · ${selectedDemo.role}`
            : undefined
        }
        avatarText={selectedDemo ? getInitials(selectedDemo.schoolName) : undefined}
        status={
          selectedDemo ? (
            <StatusText
              tone={getDemoStatusMeta(selectedDemo.status).tone}
              label={getDemoStatusMeta(selectedDemo.status).label}
              compact
            />
          ) : undefined
        }
        tabs={[
          { id: 'reply', label: 'Reply' },
          { id: 'details', label: 'Details' },
          { id: 'notes', label: 'Follow-up' },
        ]}
        activeTab={demoDrawerTab}
        onTabChange={setDemoDrawerTab}
        footerLeft={
          selectedDemo && (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[var(--tone-ink-subtle)]">
              <CalendarClock className="h-3.5 w-3.5" />
              <span>{formatDateShort(selectedDemo.createdAt)}</span>
            </span>
          )
        }
        footerRight={
          selectedDemo && (
            <div className="flex flex-wrap items-center gap-2">
              {selectedDemo.status !== 'archived' && (
                <button
                  type="button"
                  disabled={busyDemoId === selectedDemo.id}
                  onClick={() => void handleUpdateDemo(selectedDemo.id, 'archived')}
                  className="h-9 rounded-lg border border-[var(--tone-border-strong)] bg-[var(--tone-paper-solid)] px-3 text-[12.5px] font-medium text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)] disabled:opacity-60"
                >
                  Archive
                </button>
              )}
              {selectedDemo.status === 'new' && (
                <button
                  type="button"
                  disabled={busyDemoId === selectedDemo.id}
                  onClick={() => void handleUpdateDemo(selectedDemo.id, 'contacted')}
                  className="h-9 rounded-lg border border-[var(--tone-border-strong)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)] disabled:opacity-60"
                >
                  Mark contacted
                </button>
              )}
              {(selectedDemo.status === 'new' || selectedDemo.status === 'contacted') && (
                <button
                  type="button"
                  disabled={busyDemoId === selectedDemo.id}
                  onClick={() => void handleUpdateDemo(selectedDemo.id, 'scheduled')}
                  className="h-9 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                >
                  Mark scheduled
                </button>
              )}
              {selectedDemo.status === 'scheduled' && (
                <button
                  type="button"
                  disabled={busyDemoId === selectedDemo.id}
                  onClick={() => void handleUpdateDemo(selectedDemo.id, 'converted')}
                  className="h-9 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                >
                  Mark converted
                </button>
              )}
            </div>
          )
        }
      >
        {selectedDemo && demoDrawerTab === 'reply' && (
          <DemoReplyComposer
            demo={selectedDemo}
            adminName={currentUser?.fullName || 'System Admin'}
            initialChannel={demoReplyChannel}
            onStatusChanged={(demoId, nextStatus) => {
              void updateDemoRequestStatus(demoId, nextStatus);
            }}
          />
        )}

        {selectedDemo && demoDrawerTab === 'details' && (
          <DrawerSection title="Booking details" subtitle="Submitted from the Eduquench landing page">
            <DrawerField label="School / programme" value={selectedDemo.schoolName} />
            <DrawerField label="Contact person" value={selectedDemo.contactName} />
            <DrawerField label="Role" value={selectedDemo.role} />
            <DrawerField
              label="Phone"
              value={selectedDemo.phone}
              mono
              copyValue={selectedDemo.phone}
              highlight="accent"
            />
            <DrawerField
              label="Email"
              value={selectedDemo.email}
              copyValue={selectedDemo.email}
            />
            <DrawerField label="Approx. learners" value={selectedDemo.studentCount} />
            <DrawerField label="Preferred model" value={selectedDemo.model} />
            <DrawerField
              label="School notes"
              value={selectedDemo.notes || 'No notes provided'}
            />
            <DrawerField
              label="Reference ID"
              value={selectedDemo.id.slice(0, 8).toUpperCase()}
              mono
              copyValue={selectedDemo.id}
            />
          </DrawerSection>
        )}

        {selectedDemo && demoDrawerTab === 'notes' && (
          <DrawerSection title="Internal follow-up" subtitle="Visible only to System Admins">
            <div className="space-y-2.5 p-3">
              <label className="block">
                <span className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                  Admin notes
                </span>
                <textarea
                  rows={4}
                  value={demoNotesDraft}
                  onChange={(e) => setDemoNotesDraft(e.target.value)}
                  placeholder="Record call date, Google Meet link, or Daraja onboarding notes…"
                  className="w-full rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3 py-2 text-[13px] text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none"
                />
              </label>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={busyDemoId === selectedDemo.id}
                  onClick={() => void handleUpdateDemo(selectedDemo.id, selectedDemo.status)}
                  className="h-8 rounded-lg border border-[var(--tone-border-strong)] bg-[var(--tone-paper-solid)] px-3 text-[12px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)] disabled:opacity-60"
                >
                  Save notes
                </button>
              </div>
            </div>
          </DrawerSection>
        )}
      </RecordDrawer>
    </div>
  );
};
