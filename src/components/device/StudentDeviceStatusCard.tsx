import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Laptop,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import type { DeviceType } from '../../lib/device/deviceDetect';

interface StudentDeviceStatusCardProps {
  onOpenChangeModal?: () => void;
}

const DeviceTypeIcon: React.FC<{ type?: DeviceType; className?: string }> = ({
  type,
  className = 'h-3.5 w-3.5',
}) => {
  if (type === 'Tablet') return <Tablet className={className} strokeWidth={1.7} />;
  if (type === 'Desktop') return <Laptop className={className} strokeWidth={1.7} />;
  return <Smartphone className={className} strokeWidth={1.7} />;
};

export const StudentDeviceStatusCard: React.FC<StudentDeviceStatusCardProps> = ({
  onOpenChangeModal,
}) => {
  const {
    session,
    deviceStatus,
    ensureStudentDeviceRegistered,
    submitManualDeviceChangeRequest,
    simulateNewDevice,
  } = useEduquench();

  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const isChecking = deviceStatus.status === 'checking';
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
    const res = await submitManualDeviceChangeRequest(reason, deviceStatus.deviceName);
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

  // Never display student device binding UI to Teachers, School Admins, or flexible staff
  if (
    session?.activeRole !== 'student' ||
    deviceStatus.status === 'none' ||
    deviceStatus.status === 'flexible_allowed'
  ) {
    return null;
  }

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
                  : isChecking
                    ? 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                    : 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
            }`}
          >
            {isChecking ? (
              <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.8} />
            ) : isRejected ? (
              <ShieldAlert className="h-5 w-5" strokeWidth={1.8} />
            ) : isPending ? (
              <Clock className="h-5 w-5" strokeWidth={1.8} />
            ) : (
              <ShieldCheck className="h-5 w-5" strokeWidth={1.8} />
            )}
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p
                className={`text-[12.5px] font-semibold ${
                  isRejected
                    ? 'text-[var(--tone-danger)]'
                    : isPending
                      ? 'text-[var(--tone-warning)]'
                      : isChecking
                        ? 'text-[var(--tone-accent)]'
                        : 'text-[var(--tone-success)]'
                }`}
              >
                {isChecking
                  ? 'Detecting device…'
                  : isRejected
                    ? 'Device blocked · Rejected by teacher'
                    : isPending
                      ? 'New device detected · Waiting for teacher approval'
                      : 'Verified primary device'}
              </p>
              {deviceStatus.deviceType && !isChecking && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-2 py-0.5 text-[11px] font-medium text-[var(--tone-ink-muted)]">
                  <DeviceTypeIcon type={deviceStatus.deviceType} className="h-3 w-3" />
                  <span>{deviceStatus.deviceType}</span>
                </span>
              )}
            </div>
            <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-[var(--tone-ink)]">
              {isChecking
                ? 'Checking device registration against your account'
                : isBlocked
                  ? deviceStatus.deviceName || 'Unregistered device'
                  : deviceStatus.deviceName || 'Registered browser device'}
            </h2>
            <p className="text-[13px] text-[var(--tone-ink-muted)]">
              {isChecking ? (
                'Comparing this browser token against your active registered device.'
              ) : isBlocked ? (
                <>
                  {deviceStatus.message ||
                    'Joining lessons, submitting rotating codes, and answering pop-up checks are paused on this device until your teacher approves it.'}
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
              ) : deviceStatus.cookieSynced ? (
                'Protected with a random security token in an HttpOnly cookie and IndexedDB. Only one active device session is allowed at a time.'
              ) : (
                'Bound with a random security token in IndexedDB. Only one active device session is allowed at a time.'
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {isBlocked && onOpenChangeModal && (
            <button
              type="button"
              onClick={onOpenChangeModal}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white"
            >
              <Smartphone className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>Request change</span>
            </button>
          )}
          {isBlocked && (
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleRefresh()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-4 text-[12.5px] font-medium text-[var(--tone-ink)] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`}
                strokeWidth={1.8}
              />
              <span>Check status</span>
            </button>
          )}
          {!isBlocked && !isChecking && (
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
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Optional note for your teacher (e.g. primary phone battery died)..."
            className="h-11 flex-1 rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[13.5px]"
          />
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] shrink-0 rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white transition-transform active:scale-[0.98] disabled:opacity-50"
          >
            {submitting ? 'Sending…' : reason.trim() ? 'Send note' : 'Resend request'}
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
