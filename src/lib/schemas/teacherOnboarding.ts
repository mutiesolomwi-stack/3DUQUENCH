import { z } from 'zod';
import { normalizeKenyanPhone } from './invitations';

export const createTeacherSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter the teacher’s full name.')
    .max(100, 'Name is too long.'),
  phone: z
    .string()
    .trim()
    .transform(normalizeKenyanPhone)
    .refine((val) => /^\+254[17]\d{8}$/.test(val), {
      message: 'Enter a valid Kenyan phone number (e.g. +254712345678 or 0712345678).',
    }),
  email: z
    .string()
    .trim()
    .email('Enter a valid email address.')
    .max(120)
    .optional()
    .or(z.literal('')),
  subject: z.string().trim().max(80).optional().or(z.literal('')),
  passcode: z
    .string()
    .trim()
    .min(4, 'Passcode must be at least 4 characters.')
    .max(40, 'Passcode is too long.')
    .optional()
    .or(z.literal('')),
});

export type CreateTeacherInput = z.infer<typeof createTeacherSchema>;

export const teacherCodeLoginSchema = z.object({
  teacherCode: z
    .string()
    .trim()
    .min(4, 'Enter your unique teacher code (e.g. TCH-7K4M9Q).')
    .max(40)
    .transform((v) => v.toUpperCase().replace(/\s+/g, '')),
  passcode: z
    .string()
    .trim()
    .min(4, 'Enter your staff passcode or registered phone number.')
    .max(60),
});

export type TeacherCodeLoginInput = z.infer<typeof teacherCodeLoginSchema>;

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Generates an unambiguous unique teacher login code like `TCH-7K4M9Q`. */
export function generateTeacherLoginCode(): string {
  let suffix = '';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < 6; i += 1) {
      suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
  } else {
    for (let i = 0; i < 6; i += 1) {
      suffix += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
  }
  return `TCH-${suffix}`;
}

export const KENYAN_CLASS_STREAMS = [
  'East',
  'West',
  'North',
  'South',
  'Central',
  'Blue',
  'Red',
  'Green',
  'Alpha',
  'Beta',
] as const;

export const KENYAN_GRADE_OPTIONS = [
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Form 1',
  'Form 2',
  'Form 3',
  'Form 4',
] as const;
