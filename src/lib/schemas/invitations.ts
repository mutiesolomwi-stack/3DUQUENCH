import { z } from 'zod';

/**
 * Normalizes Kenyan phone numbers to E.164 format (+254XXXXXXXXX).
 * Accepts +2547..., +2541..., 2547..., 2541..., 07..., or 01....
 */
export function normalizeKenyanPhone(raw: string): string {
  const cleaned = raw.replace(/[\s\-()]+/g, '');
  if (/^\+254[17]\d{8}$/.test(cleaned)) return cleaned;
  if (/^254[17]\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0[17]\d{8}$/.test(cleaned)) return `+254${cleaned.slice(1)}`;
  return cleaned;
}

export const invitationCreateSchema = z.object({
  expiryDays: z.coerce
    .number()
    .int('Expiry must be a whole number of days.')
    .min(1, 'Link must stay valid for at least 1 day.')
    .max(90, 'Expiry cannot exceed 90 days.')
    .default(7),
  maxUses: z
    .union([
      z.literal(''),
      z.null(),
      z.undefined(),
      z.coerce
        .number()
        .int('Max uses must be a whole number.')
        .min(1, 'Max uses must be at least 1.')
        .max(5000, 'Max uses cannot exceed 5,000.'),
    ])
    .transform((val) => (val === '' || val === null || val === undefined ? undefined : val)),
  label: z.string().trim().max(80, 'Label must be 80 characters or fewer.').optional(),
});

export type InvitationCreateInput = z.infer<typeof invitationCreateSchema>;

export const invitationRequestSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter your full name.')
    .max(100, 'Name is too long.'),
  phone: z
    .string()
    .trim()
    .transform(normalizeKenyanPhone)
    .refine((val) => /^\+254[17]\d{8}$/.test(val), {
      message: 'Enter a valid Kenyan mobile number (e.g. +254712345678 or 0712345678).',
    }),
  email: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!val) return true;
        return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
      },
      { message: 'Enter a valid email address or leave this field blank.' }
    )
    .optional(),
  admissionNo: z
    .string()
    .trim()
    .min(2, 'Enter your school admission number.')
    .max(40, 'Admission number is too long.')
    .transform((val) => val.toUpperCase()),
});

export type InvitationRequestInput = z.infer<typeof invitationRequestSchema>;

export const enrollmentDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reason: z.string().trim().max(240, 'Reason must be 240 characters or fewer.').optional(),
});

export type EnrollmentDecisionInput = z.infer<typeof enrollmentDecisionSchema>;
