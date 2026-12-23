import { z } from 'zod';

export const deviceTokenSchema = z
  .string()
  .trim()
  .min(32, 'Device security token must be at least 32 characters.')
  .max(256, 'Device security token exceeds maximum length.');

export const deviceChangeReasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Please provide a brief reason (at least 5 characters).')
    .max(300, 'Keep the reason under 300 characters.'),
  deviceName: z.string().trim().max(120).optional(),
});

export type DeviceChangeReasonInput = z.infer<typeof deviceChangeReasonSchema>;

export const reviewDeviceRequestSchema = z.object({
  requestId: z.string().min(1, 'Request ID is required.'),
  decision: z.enum(['approved', 'rejected']),
  note: z.string().trim().max(300).optional(),
});

export type ReviewDeviceRequestInput = z.infer<typeof reviewDeviceRequestSchema>;
