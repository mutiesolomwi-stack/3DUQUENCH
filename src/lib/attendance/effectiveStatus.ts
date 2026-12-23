import type {
  AttendanceOverride,
  AttendanceRecord,
  AttendanceStatus,
} from '../../types/eduquench';

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  verified_present: 'Verified present',
  late: 'Late',
  left_early: 'Left early',
  partial: 'Partial',
  pending_review: 'Pending review',
  excused: 'Excused',
  absent: 'Absent',
  overridden: 'Overridden',
};

/**
 * Returns the latest append-only override row for a given attendance record, if any.
 */
export function getLatestOverride(
  recordId: string,
  overrides: AttendanceOverride[] = []
): AttendanceOverride | null {
  const matches = overrides.filter((o) => o.attendanceRecordId === recordId);
  if (matches.length === 0) return null;
  return matches.reduce((latest, current) =>
    current.createdAt >= latest.createdAt ? current : latest
  );
}

/**
 * Canonical helper: computes the effective attendance status without ever mutating
 * the original computedStatus stored on the attendance record.
 *
 * Resolution order:
 *  1. Latest row in the append-only `overrides` layer for this record.
 *  2. Legacy `record.overrideStatus` fallback (for records created before the layer).
 *  3. Original `record.computedStatus`.
 */
export function getEffectiveAttendanceStatus(
  record: AttendanceRecord,
  overrides: AttendanceOverride[] = []
): AttendanceStatus {
  const latest = getLatestOverride(record.id, overrides);
  if (latest) return latest.newStatus;
  if (record.overrideStatus && record.overrideStatus !== 'overridden') {
    return record.overrideStatus;
  }
  return record.computedStatus;
}

/**
 * Returns true if the record has any teacher/admin override layered on top of
 * its original computed status.
 */
export function isRecordOverridden(
  record: AttendanceRecord,
  overrides: AttendanceOverride[] = []
): boolean {
  return Boolean(getLatestOverride(record.id, overrides) || record.overrideStatus);
}

/**
 * Returns the effective status metadata for display (label, original status, reason, author).
 */
export function getAttendanceStatusDetails(
  record: AttendanceRecord,
  overrides: AttendanceOverride[] = []
) {
  const latest = getLatestOverride(record.id, overrides);
  const effectiveStatus = getEffectiveAttendanceStatus(record, overrides);
  const overridden = Boolean(latest || record.overrideStatus);
  const overrideCount = overrides.filter((o) => o.attendanceRecordId === record.id).length;

  return {
    effectiveStatus,
    originalStatus: record.computedStatus,
    isOverridden: overridden,
    overrideCount,
    latestReason: latest?.reason ?? record.overrideReason ?? null,
    latestByName: latest?.createdByName ?? record.overrideBy ?? null,
    latestByRole: latest?.createdByRole ?? null,
    latestAt: latest?.createdAt ?? record.overrideAt ?? null,
  };
}

/**
 * Determines whether a status counts as attended/excused in attendance percentages.
 */
export function isCountedAsPresent(status: AttendanceStatus): boolean {
  return status === 'verified_present' || status === 'excused' || status === 'overridden';
}

export function formatStatusLabel(status: AttendanceStatus | string): string {
  return ATTENDANCE_STATUS_LABELS[status as AttendanceStatus] ?? status.replace(/_/g, ' ');
}

export function formatStatusTransition(oldValue?: string, newValue?: string): string | null {
  if (!oldValue && !newValue) return null;
  if (oldValue && newValue) {
    return `${formatStatusLabel(oldValue)} → ${formatStatusLabel(newValue)}`;
  }
  return formatStatusLabel(newValue ?? oldValue ?? '');
}
