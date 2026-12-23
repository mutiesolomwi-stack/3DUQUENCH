import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { formatStatusTransition } from '../../lib/attendance/effectiveStatus';
import { formatDateShort, formatEAT } from '../../lib/verification';
import type { AuditLogEntry } from '../../types/eduquench';

type AuditFilterKey = 'all' | 'overrides' | 'access' | 'payments' | 'governance';

const AUDIT_FILTERS: { key: AuditFilterKey; label: string }[] = [
  { key: 'all', label: 'All entries' },
  { key: 'overrides', label: 'Overrides' },
  { key: 'access', label: 'Access & devices' },
  { key: 'payments', label: 'Payments' },
  { key: 'governance', label: 'Schools & certs' },
];

function matchesFilter(entry: AuditLogEntry, filter: AuditFilterKey): boolean {
  if (filter === 'all') return true;
  if (filter === 'overrides') return entry.action.startsWith('attendance.');
  if (filter === 'access') {
    return (
      entry.action.startsWith('device.') ||
      entry.action.startsWith('invitation.') ||
      entry.action.startsWith('enrollment.') ||
      entry.action.startsWith('review.') ||
      entry.action.startsWith('auth.')
    );
  }
  if (filter === 'payments') {
    return entry.action.startsWith('payment.') || entry.action.startsWith('refund.');
  }
  return (
    entry.action.startsWith('school.') ||
    entry.action.startsWith('class.') ||
    entry.action.startsWith('session.') ||
    entry.action.startsWith('certificate.') ||
    entry.action.startsWith('exemption.') ||
    entry.action.startsWith('report.')
  );
}

interface AuditLogViewerProps {
  entries: AuditLogEntry[];
  onVerifyChain: () => Promise<{ valid: boolean; checked: number; brokenAtSeq?: number }>;
  title?: string;
  subtitle?: string;
}

export const AuditLogViewer: React.FC<AuditLogViewerProps> = ({
  entries,
  onVerifyChain,
  title = 'Immutable audit log',
  subtitle = 'Append-only hash chain. No role — including system admins — can edit or delete entries.',
}) => {
  const [filter, setFilter] = useState<AuditFilterKey>('all');
  const [query, setQuery] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [chainResult, setChainResult] = useState<{
    valid: boolean;
    checked: number;
    brokenAtSeq?: number;
  } | null>(null);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...entries]
      .reverse()
      .filter((row) => matchesFilter(row, filter))
      .filter((row) => {
        if (!q) return true;
        return (
          row.action.toLowerCase().includes(q) ||
          row.target.toLowerCase().includes(q) ||
          row.actorName.toLowerCase().includes(q) ||
          (row.reason || '').toLowerCase().includes(q) ||
          row.hash.toLowerCase().includes(q)
        );
      });
  }, [entries, filter, query]);

  const handleVerify = async () => {
    setVerifying(true);
    try {
      const res = await onVerifyChain();
      setChainResult(res);
    } finally {
      setVerifying(false);
    }
  };

  return (
    <section className="tone-paper overflow-hidden">
      <div className="flex flex-col gap-4 border-b border-[var(--tone-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div>
          <h2 className="flex items-center gap-2 text-[17px] font-semibold text-[var(--tone-ink)]">
            <Lock className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
            <span>{title}</span>
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {chainResult && (
            <span
              className={`inline-flex items-center gap-1.5 text-[12.5px] font-medium ${
                chainResult.valid ? 'text-[var(--tone-success)]' : 'text-[var(--tone-danger)]'
              }`}
            >
              {chainResult.valid ? (
                <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.8} />
              ) : (
                <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.8} />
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
            disabled={verifying}
            onClick={() => void handleVerify()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--tone-border-strong)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)] disabled:opacity-60"
          >
            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>{verifying ? 'Verifying…' : 'Verify chain'}</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 border-b border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/25 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5 sm:pb-0">
          {AUDIT_FILTERS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                filter === tab.key
                  ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                  : 'border border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-border-strong)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <label className="relative flex w-full items-center sm:w-64">
          <Search
            className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--tone-ink-subtle)]"
            strokeWidth={1.8}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by student, actor, action..."
            aria-label="Filter audit log entries"
            className="h-9 w-full rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] pl-8 pr-3 text-[12.5px] text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] focus:outline-none"
          />
        </label>
      </div>

      {/* Read-only table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-[13px]">
          <thead className="border-b border-[var(--tone-border)] text-[12px] font-medium text-[var(--tone-ink-subtle)]">
            <tr>
              <th className="px-5 py-3 sm:px-6">#</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Target &amp; reason</th>
              <th className="px-4 py-3">Change</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Hash chain</th>
              <th className="px-5 py-3 text-right sm:px-6">Time (EAT)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--tone-border)]">
            {filteredEntries.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-6 py-8 text-center text-[13px] text-[var(--tone-ink-subtle)]"
                >
                  No audit log entries match the current filter.
                </td>
              </tr>
            ) : (
              filteredEntries.map((row) => {
                const transition = formatStatusTransition(row.oldValue, row.newValue);
                return (
                  <tr key={row.id} className="hover:bg-[var(--tone-paper-muted)]/35">
                    <td className="tabular-nums px-5 py-3 text-[var(--tone-ink-subtle)] sm:px-6">
                      {row.seq}
                    </td>
                    <td className="font-mono-code whitespace-nowrap px-4 py-3 text-[12px] text-[var(--tone-accent)]">
                      {row.action}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-[var(--tone-ink)]">{row.target}</span>
                      {row.reason && (
                        <span className="mt-0.5 block max-w-xs text-[12px] text-[var(--tone-ink-subtle)]">
                          {row.reason}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[12px] text-[var(--tone-ink-muted)]">
                      {transition ? (
                        <span className="capitalize">{transition}</span>
                      ) : (
                        <span className="text-[var(--tone-ink-subtle)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="block text-[var(--tone-ink)]">{row.actorName}</span>
                      <span className="block text-[11.5px] capitalize text-[var(--tone-ink-subtle)]">
                        {row.actorRole.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="font-mono-code px-4 py-3 text-[11px] text-[var(--tone-ink-subtle)]">
                      <span className="block">{row.hash.slice(0, 12)}…</span>
                      <span className="block text-[10.5px] opacity-75">
                        prev {row.prevHash.slice(0, 8)}…
                      </span>
                    </td>
                    <td className="tabular-nums whitespace-nowrap px-5 py-3 text-right text-[12px] text-[var(--tone-ink-subtle)] sm:px-6">
                      {formatDateShort(row.timestamp)} · {formatEAT(row.timestamp)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
