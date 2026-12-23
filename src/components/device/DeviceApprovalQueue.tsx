import React, { useMemo, useState } from 'react';
import { Check, CheckCircle2, Smartphone, X, XCircle } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { formatEAT } from '../../lib/verification';

interface DeviceApprovalQueueProps {
  orgId?: string;
  readOnly?: boolean;
}

export const DeviceApprovalQueue: React.FC<DeviceApprovalQueueProps> = ({
  orgId,
  readOnly = false,
}) => {
  const { state, session, reviewDeviceChangeRequest } = useEduquench();
  const targetOrgId = orgId || session?.activeOrgId || 'org-1';

  const [tab, setTab] = useState<'pending' | 'resolved'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const orgRequests = useMemo(
    () =>
      (state.deviceChangeRequests || [])
        .filter((r) => r.orgId === targetOrgId)
        .sort((a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()),
    [state.deviceChangeRequests, targetOrgId]
  );

  const pendingRequests = orgRequests.filter((r) => r.status === 'pending');
  const resolvedRequests = orgRequests.filter((r) => r.status !== 'pending');
  const visible = tab === 'pending' ? pendingRequests : resolvedRequests;

  const handleDecision = async (requestId: string, decision: 'approved' | 'rejected') => {
    setBusyId(requestId);
    setFeedback(null);
    const res = await reviewDeviceChangeRequest(requestId, decision, notes[requestId]);
    setBusyId(null);
    setFeedback({ ok: res.ok, msg: res.message });
    if (res.ok) {
      window.setTimeout(() => setFeedback(null), 4000);
    }
  };

  return (
    <section className="tone-paper overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--tone-border)] px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <Smartphone className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
          <div>
            <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              Device change requests ({pendingRequests.length})
            </h3>
            <p className="text-[12px] text-[var(--tone-ink-subtle)]">
              Approve or reject new student devices before attendance actions unlock.
            </p>
          </div>
        </div>

        <div className="flex gap-1.5">
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`min-h-[32px] rounded-full px-3 text-[12px] font-medium transition-colors ${
              tab === 'pending'
                ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                : 'border border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
            }`}
          >
            Pending ({pendingRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('resolved')}
            className={`min-h-[32px] rounded-full px-3 text-[12px] font-medium transition-colors ${
              tab === 'resolved'
                ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                : 'border border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
            }`}
          >
            History ({resolvedRequests.length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`border-b border-[var(--tone-border)] px-5 py-3 text-[13px] font-medium sm:px-6 ${
            feedback.ok
              ? 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
              : 'bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="divide-y divide-[var(--tone-border)]">
        {visible.length === 0 ? (
          <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)] sm:px-6">
            {tab === 'pending'
              ? 'No new student devices awaiting approval.'
              : 'No reviewed device change requests yet.'}
          </p>
        ) : (
          visible.map((req) => (
            <div key={req.id} className="space-y-3 p-5 sm:px-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[15px] font-semibold text-[var(--tone-ink)]">
                      {req.studentName}
                    </p>
                    {req.admissionNo && (
                      <span className="font-mono-code text-[11.5px] text-[var(--tone-ink-subtle)]">
                        {req.admissionNo}
                      </span>
                    )}
                    {req.status !== 'pending' && (
                      <span
                        className={`inline-flex items-center gap-1 text-[12px] font-medium capitalize ${
                          req.status === 'approved'
                            ? 'text-[var(--tone-success)]'
                            : 'text-[var(--tone-danger)]'
                        }`}
                      >
                        {req.status === 'approved' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" strokeWidth={1.8} />
                        )}
                        <span>{req.status}</span>
                      </span>
                    )}
                  </div>

                  <p className="text-[13px] font-medium text-[var(--tone-accent)]">
                    New device: {req.deviceName}
                    {req.previousDeviceName ? (
                      <span className="font-normal text-[var(--tone-ink-subtle)]">
                        {' '}
                        (replacing {req.previousDeviceName})
                      </span>
                    ) : null}
                  </p>
                  <p className="text-[13px] text-[var(--tone-ink-muted)]">{req.reason}</p>
                  <p className="truncate text-[11.5px] text-[var(--tone-ink-subtle)]" title={req.userAgent}>
                    {req.userAgent.slice(0, 88)}
                    {req.userAgent.length > 88 ? '…' : ''}
                  </p>
                </div>

                <span className="tabular-nums shrink-0 text-[12px] text-[var(--tone-ink-subtle)]">
                  {formatEAT(req.requestedAt)}
                </span>
              </div>

              {req.status === 'pending' && !readOnly && (
                <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={notes[req.id] || ''}
                    onChange={(e) =>
                      setNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                    }
                    placeholder="Optional note for student..."
                    className="h-10 flex-1 rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[13px]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleDecision(req.id, 'approved')}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] disabled:opacity-60 sm:flex-none"
                    >
                      <Check className="h-4 w-4" strokeWidth={2} />
                      <span>{busyId === req.id ? 'Saving…' : 'Approve'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleDecision(req.id, 'rejected')}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full border border-[var(--tone-border-strong)] px-4 text-[13px] font-medium text-[var(--tone-ink-muted)] hover:border-[var(--tone-danger)] hover:text-[var(--tone-danger)] disabled:opacity-60 sm:flex-none"
                    >
                      <X className="h-4 w-4" strokeWidth={2} />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              )}

              {req.status !== 'pending' && req.reviewedBy && (
                <p className="text-[12px] text-[var(--tone-ink-subtle)]">
                  Reviewed by {req.reviewedBy}
                  {req.reviewedAt ? ` · ${formatEAT(req.reviewedAt)}` : ''}
                  {req.reviewNote ? ` · “${req.reviewNote}”` : ''}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
};
