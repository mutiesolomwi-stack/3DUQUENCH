import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Clock,
  Laptop,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Tablet,
  X,
} from 'lucide-react';
import type { DeviceBindingStatus } from '../../store/useEduquenchStore';
import {
  detectCurrentDeviceAsync,
  type DetectedDeviceInfo,
  type DeviceType,
} from '../../lib/device/deviceDetect';
import { iosSpringSheet } from '../../lib/motion';

interface RequestDeviceChangeModalProps {
  open: boolean;
  onClose: () => void;
  deviceStatus: DeviceBindingStatus;
  primaryDeviceFallback?: string;
  onSubmit: (reason: string, deviceName: string) => Promise<{ ok: boolean; message: string }>;
  onCheckStatus: () => Promise<unknown>;
}

const DeviceTypeIcon: React.FC<{ type?: DeviceType; className?: string }> = ({
  type,
  className = 'h-4 w-4',
}) => {
  if (type === 'Tablet') return <Tablet className={className} strokeWidth={1.75} />;
  if (type === 'Desktop') return <Laptop className={className} strokeWidth={1.75} />;
  return <Smartphone className={className} strokeWidth={1.75} />;
};

export const RequestDeviceChangeModal: React.FC<RequestDeviceChangeModalProps> = ({
  open,
  onClose,
  deviceStatus,
  primaryDeviceFallback,
  onSubmit,
  onCheckStatus,
}) => {
  const [detecting, setDetecting] = useState(false);
  const [detected, setDetected] = useState<DetectedDeviceInfo | null>(null);
  const [deviceName, setDeviceName] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [requestSent, setRequestSent] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setErrorMsg(null);
    setDetecting(true);
    setRequestSent(Boolean(deviceStatus.reasonSubmitted));

    void detectCurrentDeviceAsync()
      .then((info) => {
        if (!active) return;
        setDetected(info);
        setDeviceName(deviceStatus.deviceName || info.displayName);
      })
      .finally(() => {
        if (active) setDetecting(false);
      });

    return () => {
      active = false;
    };
  }, [open, deviceStatus.deviceName, deviceStatus.reasonSubmitted]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const status = deviceStatus.status;
  const isRejected = status === 'rejected';
  const isApproved = status === 'matched' || status === 'registered';
  const isPending = status === 'pending_approval';
  const showWaitingState = requestSent && isPending;

  const effectiveType: DeviceType =
    deviceStatus.deviceType || detected?.deviceType || 'Mobile';
  const effectiveBrowser = deviceStatus.browserName || detected?.browserName;
  const effectivePrimary =
    deviceStatus.primaryDeviceName || primaryDeviceFallback || 'Not registered yet';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    const label = deviceName.trim() || detected?.displayName || 'Detected device';
    const res = await onSubmit(reason.trim(), label);
    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.message);
      return;
    }
    setRequestSent(true);
    setReason('');
  };

  const handleRefresh = async () => {
    setChecking(true);
    setErrorMsg(null);
    await onCheckStatus();
    setChecking(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="device-change-modal-title"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={iosSpringSheet}
            onClick={(e) => e.stopPropagation()}
            className="tone-paper relative w-full max-w-md overflow-hidden rounded-[22px] p-6"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full text-[var(--tone-ink-muted)] hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]"
            >
              <X className="h-4 w-4" strokeWidth={1.9} />
            </button>

            <div className="pr-8">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                    isRejected
                      ? 'bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                      : isPending
                        ? 'bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]'
                        : isApproved && requestSent
                          ? 'bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                          : 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                  }`}
                >
                  {isRejected ? (
                    <ShieldAlert className="h-4 w-4" strokeWidth={1.85} />
                  ) : isPending ? (
                    <Clock className="h-4 w-4" strokeWidth={1.85} />
                  ) : isApproved && requestSent ? (
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.85} />
                  ) : (
                    <DeviceTypeIcon type={effectiveType} />
                  )}
                </span>
                <h3
                  id="device-change-modal-title"
                  className="text-[18px] font-semibold tracking-[-0.01em] text-[var(--tone-ink)]"
                >
                  Request device change
                </h3>
              </div>

              <p className="mt-2 text-[13px] leading-relaxed text-[var(--tone-ink-muted)]">
                Students are limited to one active registered device. A teacher must approve a new
                device before you can join lessons or submit attendance codes.
              </p>
            </div>

            {/* Detecting state */}
            {detecting ? (
              <div className="mt-5 flex items-center gap-3 rounded-[14px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/50 px-4 py-4 text-[13px] text-[var(--tone-ink-muted)]">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--tone-accent)]" />
                <span>Detecting your current device…</span>
              </div>
            ) : isRejected ? (
              /* Rejected state */
              <div className="mt-5 space-y-4">
                <div className="rounded-[14px] border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] p-4 text-[13px] text-[var(--tone-danger)]">
                  <p className="font-semibold">Device request declined</p>
                  <p className="mt-1 leading-relaxed opacity-90">
                    {deviceStatus.message ||
                      'Your teacher declined this device. Please sign in from your registered primary device.'}
                  </p>
                </div>
                <div className="rounded-[14px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-4 py-3 text-[12.5px] text-[var(--tone-ink-muted)]">
                  <p>
                    Primary registered device:{' '}
                    <span className="font-semibold text-[var(--tone-ink)]">{effectivePrimary}</span>
                  </p>
                  <p className="mt-1">
                    Current blocked device:{' '}
                    <span className="font-medium text-[var(--tone-ink)]">
                      {deviceName || detected?.displayName}
                    </span>
                  </p>
                </div>
                <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => void handleRefresh()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--tone-border-strong)] px-4 text-[13px] font-medium text-[var(--tone-ink)] disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                    <span>Check status</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : isApproved && requestSent ? (
              /* Approved state */
              <div className="mt-5 space-y-4">
                <div className="rounded-[14px] border border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] p-4 text-[13px] text-[var(--tone-success)]">
                  <p className="font-semibold">Device approved &amp; active</p>
                  <p className="mt-1 leading-relaxed opacity-90">
                    <span className="font-semibold">{deviceStatus.deviceName || deviceName}</span>{' '}
                    is now your verified primary device. You can join live classes and submit codes.
                  </p>
                </div>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] rounded-full bg-[var(--tone-accent)] px-6 text-[13px] font-medium text-white"
                  >
                    Continue to classes
                  </button>
                </div>
              </div>
            ) : showWaitingState ? (
              /* Request sent / Waiting for teacher approval state */
              <div className="mt-5 space-y-4">
                <div className="rounded-[14px] border border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] p-4 text-[13px] text-[var(--tone-warning)]">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <Clock className="h-4 w-4 shrink-0" strokeWidth={1.85} />
                    <span>Waiting for teacher approval</span>
                  </p>
                  <p className="mt-1 leading-relaxed opacity-90">
                    Your request for{' '}
                    <span className="font-semibold">{deviceName || detected?.displayName}</span> has
                    been sent. Joining classes and submitting codes remain paused until approved.
                  </p>
                </div>
                <div className="rounded-[14px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-4 py-3 text-[12.5px] text-[var(--tone-ink-muted)]">
                  <div className="flex items-center justify-between gap-2">
                    <span>Detected device</span>
                    <span className="font-medium text-[var(--tone-ink)]">
                      {deviceName || detected?.displayName}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <span>Current primary</span>
                    <span className="font-medium text-[var(--tone-ink)]">{effectivePrimary}</span>
                  </div>
                </div>
                <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setRequestSent(false)}
                    className="min-h-[44px] rounded-full border border-[var(--tone-border)] px-4 text-[13px] font-medium text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]"
                  >
                    Update note
                  </button>
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => void handleRefresh()}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[var(--tone-border-strong)] px-4 text-[13px] font-medium text-[var(--tone-ink)] disabled:opacity-60"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
                    <span>Check status</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] rounded-full bg-[var(--tone-accent)] px-5 text-[13px] font-medium text-white"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              /* Request form — pre-filled automatically */
              <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
                {isPending && (
                  <div className="rounded-[12px] border border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--tone-warning)]">
                    New device detected — sensitive actions are blocked until your teacher approves
                    this request.
                  </div>
                )}

                <div className="rounded-[14px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/45 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--tone-ink-subtle)]">
                      Detected device
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-2.5 py-0.5 text-[11.5px] font-medium text-[var(--tone-ink)]">
                      <DeviceTypeIcon type={effectiveType} className="h-3 w-3 text-[var(--tone-accent)]" />
                      <span>
                        {effectiveType}
                        {effectiveBrowser ? ` · ${effectiveBrowser}` : ''}
                      </span>
                    </span>
                  </div>
                  <input
                    id="detected-device-name"
                    type="text"
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    aria-label="Detected device name"
                    className="mt-2 h-11 w-full rounded-[10px] border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-base font-medium text-[var(--tone-ink)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                  />
                  <p className="mt-1.5 text-[11.5px] text-[var(--tone-ink-muted)]">
                    Current primary device:{' '}
                    <span className="font-medium text-[var(--tone-ink)]">{effectivePrimary}</span>
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="device-change-reason"
                    className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink)]"
                  >
                    Reason <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                  </label>
                  <textarea
                    id="device-change-reason"
                    rows={2}
                    maxLength={300}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Primary phone battery died or using parent's phone today"
                    className="w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/30 p-3 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                  />
                </div>

                {errorMsg && (
                  <p className="text-[12.5px] font-medium text-[var(--tone-danger)]">{errorMsg}</p>
                )}

                <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[44px] rounded-full border border-[var(--tone-border)] px-5 text-[13px] font-medium text-[var(--tone-ink)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-6 text-[13px] font-medium text-white transition-transform active:scale-[0.98] disabled:opacity-60"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Sending…</span>
                      </>
                    ) : (
                      <span>Send request</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
