import { z } from 'zod';
import { normalizeKenyanPhone } from './invitations';

export const KENYAN_CLASS_LEVELS = [
  'Grade 7',
  'Grade 8',
  'Grade 9 East',
  'Grade 9 West',
  'Form 1 East',
  'Form 1 West',
  'Form 2 East',
  'Form 2 West',
  'Form 3 East',
  'Form 3 West',
  'Form 4 East',
  'Form 4 West',
] as const;

export const enrollChildSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter the student's full name.")
    .max(100, 'Name is too long.'),
  admissionNo: z
    .string()
    .trim()
    .min(2, "Enter the student's admission number.")
    .max(40, 'Admission number is too long.')
    .regex(/^[A-Za-z0-9\-_/]+$/, 'Use letters, numbers, dashes, or slashes only.')
    .transform((v) => v.toUpperCase()),
  classLevel: z
    .string()
    .trim()
    .min(2, 'Select a class for this student.')
    .max(60),
  orgId: z.string().trim().min(1, 'Select a school first.').max(120),
});

export type EnrollChildInput = z.infer<typeof enrollChildSchema>;

export const parentCoursePaymentSchema = z.object({
  studentId: z.string().trim().min(1, 'Select a student.').max(120),
  classIds: z
    .array(z.string().trim().min(1).max(120))
    .min(1, 'Select at least one course or lesson to pay for.')
    .max(20),
  planType: z.enum(['full_course', 'per_session', 'monthly', 'installment']).default('full_course'),
  phone: z
    .string()
    .trim()
    .transform(normalizeKenyanPhone)
    .refine((val) => /^\+254[17]\d{8}$/.test(val), {
      message: 'Enter a valid Kenyan M-Pesa number (e.g. +254712345678 or 0712345678).',
    }),
});

export type ParentCoursePaymentInput = z.infer<typeof parentCoursePaymentSchema>;

export const studentCodeLoginSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .min(4, 'Enter the student invitation code username.')
    .max(40)
    .transform((v) => v.toUpperCase().replace(/\s+/g, '')),
  admissionNo: z
    .string()
    .trim()
    .min(2, 'Enter the student admission number password.')
    .max(60)
    .transform((v) => v.toUpperCase()),
});

export type StudentCodeLoginInput = z.infer<typeof studentCodeLoginSchema>;

/**
 * Generates a readable, collision-resistant Student Invitation Code (username)
 * like `EQ-9E4K7M` (omits ambiguous characters 0/O/1/I).
 */
export function generateStudentInviteCode(prefix = 'EQ'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const suffix = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return `${prefix.toUpperCase()}-${suffix}`;
}

export function buildStudentSyntheticEmail(inviteCode: string): string {
  const clean = inviteCode.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `${clean}@students.eduquench.local`;
}

/**
 * Matches courses offered by a school to the student's selected class level
 * (e.g. "Grade 9 East" matches courses where `academicLevel` or `title`/`cohort` aligns).
 */
export function doesClassMatchLevel(
  cls: { academicLevel?: string; title?: string; cohort?: string },
  classLevel: string
): boolean {
  const normLevel = classLevel.trim().toLowerCase();
  if (!normLevel) return true;
  const baseGrade = normLevel.replace(/\s+(east|west|north|south|stream\s+\w+)$/i, '').trim();
  const hay = `${cls.academicLevel || ''} ${cls.title || ''} ${cls.cohort || ''}`.toLowerCase();
  if (hay.includes(normLevel)) return true;
  if (baseGrade && hay.includes(baseGrade)) return true;
  return false;
}
