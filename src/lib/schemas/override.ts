import { z } from 'zod';

export const OVERRIDABLE_STATUS_VALUES = [
  'verified_present',
  'late',
  'left_early',
  'partial',
  'pending_review',
  'excused',
  'absent',
] as const;

export const OVERRIDE_REASON_MIN = 10;
export const OVERRIDE_REASON_MAX = 500;

export const createOverrideSchema = z.object({
  attendanceRecordId: z.string().trim().min(1, 'Select an attendance record to override.'),
  newStatus: z.enum(OVERRIDABLE_STATUS_VALUES, {
    message: 'Select a valid attendance status.',
  }),
  reason: z
    .string()
    .trim()
    .min(
      OVERRIDE_REASON_MIN,
      `Provide a factual reason of at least ${OVERRIDE_REASON_MIN} characters.`
    )
    .max(
      OVERRIDE_REASON_MAX,
      `Reason must be ${OVERRIDE_REASON_MAX} characters or fewer.`
    ),
});

export type CreateOverrideInput = z.infer<typeof createOverrideSchema>;
export type OverridableAttendanceStatus = (typeof OVERRIDABLE_STATUS_VALUES)[number];
