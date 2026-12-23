import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Lock, PenLine, X } from 'lucide-react';
import { StatusBadge } from '../StatusBadge';
import {
  OVERRIDE_REASON_MAX,
  OVERRIDE_REASON_MIN,
  OVERRIDABLE_STATUS_VALUES,
  createOverrideSchema,
  type OverridableAttendanceStatus,
} from '../../lib/schemas/override';
import {
  formatStatusLabel,
  getAttendanceStatusDetails,
} from '../../lib/attendance/effectiveStatus';
import { formatDateShort, formatEAT } from '../../lib/verification';
import { iosSpringSheet } from '../../lib/motion';
import type { AttendanceOverride, AttendanceRecord } from '../../types/eduquench';

interface OverrideDialogProps {
  record: AttendanceRecord | null;
  overrides: AttendanceOverride[];
  sessionTitle?: string;
  onClose: () => void;
  onSubmit: (
    recordId: string,
    newStatus: OverridableAttendanceStatus,
    reason: string
  ) => Promise<{ ok: boolean; message: string }>;
}

export const OverrideDialog: React.FC<OverrideDialogProps> = ({
  record,
  overrides,
  sessionTitle,
  onClose,
  onSubmit,
}) => {
  const [newStatus, setNewStatus] = useState<OverridableAttendanceStatus>('excused');
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const details = record ? getAttendanceStatusDetails(record, overrides) : null;
  const recordHistory = record
    ? overrides
        .filter((o) => o.attendanceRecordId === record.id)
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    : [];

  useEffect(() => {
    if (!record) return;
    const defaultNext: OverridableAttendanceStatus =
      record.computedStatus === 'excused' ? 'verified_present' : 'excused';
    setNewStatus(defaultNext);
    setReason('');
    setErrorMsg('');
    setSubmitting(false);
  }, [record]);

  useEffect(() => {
    if (!record) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [record, submitting, onClose]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record) return;

    const validation = createOverrideSchema.safeParse({
      attendanceRecordId: record.id,
      newStatus,
      reason,
    });
    if (!validation.success) {
      setErrorMsg(validation.error.issues[0]?.message || 'Please check the form fields.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    try {
      const result = await onSubmit(
        record.id,
        validation.data.newStatus,
        validation.data.reason
      );
      if (!result.ok) {
        setErrorMsg(result.message);
        setSubmitting(false);
        return;
      }
      onClose();
    } catch {
      setErrorMsg('Unable to save override right now. Please try again.');
      setSubmitting(false);
    }
  };

  const trimmedLen = reason.trim().length;

  return (
    <AnimatePresence>
      {record && details && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          onClick={() => !submitting && onClose()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="override-dialog-title"
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={iosSpringSheet}
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => void handleSave(e)}
            className="tone-paper max-h-[90vh] w-full max-w-lg space-y-5 overflow-y-auto p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--tone-accent)]">
                  <PenLine className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Manual attendance override</span>
                </p>
                <h3
                  id="override-dialog-title"
                  className="mt-1 text-[20px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]"
                >
                  {record.studentName}
                </h3>
                <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
                  <span className="font-mono-code">{record.admissionNo}</span>
                  {sessionTitle ? ` · ${sessionTitle}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                aria-label="Close override dialog"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--tone-border)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-border-strong)] hover:text-[var(--tone-ink)]"
              >
                <X className="h-4 w-4" strokeWidth={1.8} />
              </button>
            </div>

            {/* Read-only original vs current effective summary */}
            <div className="grid gap-3 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/45 p-4 sm:grid-cols-2">
              <div>
                <p className="text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
                  Original computed (locked)
                </p>
                <div className="mt-1">
                  <StatusBadge status={details.originalStatus} compact />
                </div>
              </div>
              <div>
                <p className="text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
                  Current effective status
                </p>
                <div className="mt-1">
                  <StatusBadge status={details.effectiveStatus} compact />
                </div>
              </div>
            </div>

            <div>
              <label
                htmlFor="override-new-status"
                className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]"
              >
                New effective status
              </label>
              <select
                id="override-new-status"
                value={newStatus}
                onChange={(e) => setNewStatus(e.target.value as OverridableAttendanceStatus)}
                className="min-h-[44px] w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[14px] text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none"
              >
                {OVERRIDABLE_STATUS_VALUES.map((st) => (
                  <option key={st} value={st}>
                    {formatStatusLabel(st)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label
                  htmlFor="override-reason"
                  className="text-[13px] font-medium text-[var(--tone-ink)]"
                >
                  Required reason
                </label>
                <span
                  className={`tabular-nums text-[11.5px] ${
                    trimmedLen < OVERRIDE_REASON_MIN
                      ? 'text-[var(--tone-ink-subtle)]'
                      : 'text-[var(--tone-success)]'
                  }`}
                >
                  {trimmedLen}/{OVERRIDE_REASON_MAX} (min {OVERRIDE_REASON_MIN})
                </span>
              </div>
              <textarea
                id="override-reason"
                rows={3}
                maxLength={OVERRIDE_REASON_MAX}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="State factual evidence for this override (e.g., confirmed power outage or parent-reported clinic visit)."
                className="w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 p-3 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] focus:outline-none sm:text-[13.5px]"
              />
            </div>

            {errorMsg && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[var(--tone-danger)]/30 bg-[var(--tone-danger)]/5 px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--tone-danger)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
                <span>{errorMsg}</span>
              </p>
            )}

            <p className="flex items-start gap-2 text-[12px] leading-relaxed text-[var(--tone-ink-subtle)]">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--tone-accent)]" strokeWidth={1.7} />
              <span>
                The original computed result stays intact. This override is stored as a separate
                layer and permanently recorded in the hash-chained audit log visible to school
                admins.
              </span>
            </p>

            {recordHistory.length > 0 && (
              <div className="border-t border-[var(--tone-border)] pt-4">
                <p className="text-[12px] font-semibold text-[var(--tone-ink-muted)]">
                  Previous overrides ({recordHistory.length})
                </p>
                <ul className="mt-2 space-y-2">
                  {recordHistory.slice(0, 3).map((item) => (
                    <li
                      key={item.id}
                      className="rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/30 px-3 py-2 text-[12px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-[var(--tone-ink)]">
                          {formatStatusLabel(item.oldStatus)} → {formatStatusLabel(item.newStatus)}
                        </span>
                        <span className="tabular-nums text-[11px] text-[var(--tone-ink-subtle)]">
                          {formatDateShort(item.createdAt)} · {formatEAT(item.createdAt)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[var(--tone-ink-muted)]">{item.reason}</p>
                      <p className="mt-0.5 text-[11px] text-[var(--tone-ink-subtle)]">
                        {item.createdByName} · {item.createdByRole.replace('_', ' ')}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="min-h-[44px] rounded-full border border-[var(--tone-border)] px-5 text-[13px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-border-strong)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] rounded-full bg-[var(--tone-accent)] px-6 text-[13px] font-medium text-white disabled:opacity-60"
              >
                {submitting ? 'Recording…' : 'Save override'}
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
