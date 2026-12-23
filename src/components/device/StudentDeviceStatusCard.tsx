import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';

export const StudentDeviceStatusCard: React.FC = () => {
  const {
    deviceStatus,
    ensureStudentDeviceRegistered,
    submitManualDeviceChangeRequest,
    simulateNewDevice,
  } = useEduquench();

  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const isPending = deviceStatus.status === 'pending_approval';
  const isRejected = deviceStatus.status === 'rejected';
  const isBlocked = isPending || isRejected;

  const handleRefresh = async () => {
    setChecking(true);
    setFeedback(null);
    await ensureStudentDeviceRegistered();
    setChecking(false);
  };

  const handleSendReason = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);
    const res = await submitManualDeviceChangeRequest(reason);
    setSubmitting(false);
    setFeedback({ ok: res.ok, msg: res.message });
    if (res.ok) setReason('');
  };

  const handleSimulateNewDevice = async () => {
    setChecking(true);
    setFeedback(null);
    const res = await simulateNewDevice();
    setChecking(false);
    setFeedback({ ok: res.ok, msg: res.message });
  };

  if (deviceStatus.status === 'none') return null;

  return (
    <section
      aria-label="Device binding status"
      className={`rounded-[20px] border p-5 sm:p-6 ${
        isRejected
          ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)]'
          : isPending
            ? 'border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)]'
            : 'border-[var(--tone-border)] bg-[var(--tone-paper)]'
      }`}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
              isRejected
                ? 'bg-[var(--tone-danger)]/12 text-[var(--tone-danger)]'
                : isPending
                  ? 'bg-[var(--tone-warning)]/14 text-[var(--tone-warning)]'
                  : 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
            }`}
          >
            {isRejected ? (
              <ShieldAlert className="h-5 w-5" strokeWidth={1.8} />
            ) : isPending ? (
              <Clock className="h-5 w-5" strokeWidth={1.8} />
            ) : (
              <ShieldCheck className="h-5 w-5" strokeWidth={1.8} />
            )}
          </div>

          <div className="space-y-1">
            <p
              className={`text-[12.5px] font-semibold ${
                isRejected
                  ? 'text-[var(--tone-danger)]'
                  : isPending
                    ? 'text-[var(--tone-warning)]'
                    : 'text-[var(--tone-success)]'
              }`}
            >
              {isRejected
                ? 'Device blocked · Rejected by teacher'
                : isPending
                  ? 'New device detected · Pending approval'
                  : 'Verified primary device'}
            </p>
            <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--tone-ink)]">
              {isBlocked
                ? deviceStatus.message || 'This is a new device. Waiting for teacher approval.'
                : deviceStatus.deviceName || 'Registered browser device'}
            </h2>
            <p className="text-[13px] text-[var(--tone-ink-muted)]">
              {isBlocked ? (
                <>
                  Joining lessons, submitting rotating codes, and answering pop-up checks are paused
                  on this device until your teacher approves it.
                  {deviceStatus.primaryDeviceName ? (
                    <>
                      {' '}
                      Your current primary device is{' '}
                      <span className="font-medium text-[var(--tone-ink)]">
                        {deviceStatus.primaryDeviceName}
                      </span>
                      .
                    </>
                  ) : null}
                </>
              ) : (
                'Bound with a random security token in IndexedDB. Only one active device session is allowed at a time.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {isBlocked && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleRefresh()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} strokeWidth={1.8} />
              <span>Check status</span>
            </button>
          )}
          {!isBlocked && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleSimulateNewDevice()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 px-3.5 text-[12.5px] font-medium text-[var(--tone-ink-muted)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-ink)] disabled:opacity-60"
            >
              <Smartphone className="h-3.5 w-3.5" strokeWidth={1.7} />
              <span>Test new device</span>
            </button>
          )}
        </div>
      </div>

      {/* Add optional explanation note while waiting for approval */}
      {isPending && (
        <form
          onSubmit={(e) => void handleSendReason(e)}
          className="mt-4 flex flex-col gap-2 border-t border-[var(--tone-warning-border)]/60 pt-4 sm:flex-row sm:items-center"
        >
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Add a brief reason for your teacher (e.g. primary phone battery died)..."
            className="h-11 flex-1 rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[13.5px]"
          />
          <button
            type="submit"
            disabled={submitting || reason.trim().length < 5}
            className="min-h-[44px] shrink-0 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white transition-transform active:scale-[0.98] disabled:opacity-50"
          >
            {submitting ? 'Sending…' : 'Send note to teacher'}
          </button>
        </form>
      )}

      {feedback && (
        <p
          className={`mt-3 flex items-center gap-1.5 text-[12.5px] font-medium ${
            feedback.ok ? 'text-[var(--tone-success)]' : 'text-[var(--tone-danger)]'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
          <span>{feedback.msg}</span>
        </p>
      )}
    </section>
  );
};
