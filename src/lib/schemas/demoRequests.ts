import { z } from 'zod';

export const INQUIRY_MODELS = [
  'Free pilot tier',
  'School term subscription',
  'Per-student fee',
  'Commission on class fees',
] as const;

export const DEMO_ROLES = [
  'Principal / Deputy',
  'Bursar / Accountant',
  'Teacher / HOD',
  'IT / School Admin',
] as const;

export const STUDENT_COUNT_BANDS = [
  'Under 50',
  '50–150',
  '150–400',
  '400+',
] as const;

export function normalizeDemoPhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s-]+/g, '');
  if (/^0[17]\d{8}$/.test(cleaned)) return `+254${cleaned.slice(1)}`;
  if (/^254[17]\d{8}$/.test(cleaned)) return `+${cleaned}`;
  return cleaned;
}

export const schoolDemoRequestSchema = z.object({
  schoolName: z
    .string()
    .trim()
    .min(2, 'Please enter your school or programme name.')
    .max(160, 'School name must be 160 characters or fewer.'),
  contactName: z
    .string()
    .trim()
    .min(2, 'Please enter the contact person’s name.')
    .max(120, 'Contact name must be 120 characters or fewer.'),
  role: z.string().trim().min(2).max(80).default('Principal / Deputy'),
  phone: z
    .string()
    .trim()
    .transform((v) => normalizeDemoPhone(v))
    .refine(
      (v) => /^\+254[17]\d{8}$/.test(v),
      'Please enter a valid Kenyan mobile number (e.g. +254712345678 or 0712345678).'
    ),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please enter a valid email address.')
    .max(180, 'Email address is too long.'),
  studentCount: z.string().trim().min(2).max(40).default('150–400'),
  model: z.enum(INQUIRY_MODELS).default('School term subscription'),
  notes: z.string().trim().max(1000, 'Notes must be 1,000 characters or fewer.').optional().default(''),
  /** Invisible honeypot field to filter automated bots */
  website: z.string().max(200).optional().default(''),
});

export type SchoolDemoRequestInput = z.infer<typeof schoolDemoRequestSchema>;

export const updateDemoRequestStatusSchema = z.object({
  status: z.enum(['new', 'contacted', 'scheduled', 'converted', 'archived']),
  adminNotes: z.string().trim().max(1000).optional(),
});
