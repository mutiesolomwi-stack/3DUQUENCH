import { z } from 'zod';
import { normalizeKenyanPhone } from './invitations';

export const KENYAN_CLASS_LEVELS = [
  'Grade 6',
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 9 East',
  'Grade 9 West',
  'Grade 10',
  'Grade 11',
  'Grade 12',
  'Form 1 East',
  'Form 1 West',
  'Form 2 East',
  'Form 2 West',
  'Form 3 East',
  'Form 3 West',
  'Form 4',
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

const STREAM_SUFFIX_RE =
  /\s+(?:stream\s+[a-z0-9]+|east|west|north|south|central|upper|lower|red|blue|green|yellow|white|alpha|beta|gamma|[a-f])$/i;

/**
 * Strips a trailing stream label (e.g. "Grade 9 East" -> "Grade 9", "Form 2 West" -> "Form 2")
 * so all lessons for a student's class/grade match regardless of stream.
 */
export function getBaseClassLevel(classLevel?: string): string {
  const trimmed = (classLevel || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(STREAM_SUFFIX_RE, '').trim();
}

/**
 * Matches courses offered by a school to the student's class/grade level regardless of stream
 * (e.g. "Grade 9 East" matches "Grade 9", "Grade 9 East", "Grade 9 West", "Grade 9 Stream B").
 */
export function doesClassMatchLevel(
  cls: { academicLevel?: string; title?: string; cohort?: string; programName?: string },
  classLevel: string
): boolean {
  const normLevel = classLevel.trim().toLowerCase();
  if (!normLevel) return true;
  const baseGrade = getBaseClassLevel(classLevel).toLowerCase();
  const hay = `${cls.academicLevel || ''} ${cls.title || ''} ${cls.cohort || ''} ${cls.programName || ''}`.toLowerCase();
  if (hay.includes(normLevel)) return true;
  if (baseGrade) {
    // Word-boundary check so "Form 1" doesn't accidentally match "Form 10" or "Grade 1" match "Grade 10"
    const escaped = baseGrade.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i');
    if (re.test(hay)) return true;
  }
  return false;
}

const STREAM_TOKEN_START_RE =
  /^(?:stream\s+[a-z0-9]+|east|west|north|south|central|upper|lower|red|blue|green|yellow|white|alpha|beta|gamma)(?:\b|$)/i;

const EXPLICIT_CLASS_TOKEN_RE =
  /\b(?:grade|form|class|year)\s*\d+(?:\s+(?:stream\s+[a-z0-9]+|east|west|north|south|central|upper|lower|red|blue|green|yellow|white|alpha|beta|gamma))?\b/gi;

function normalizeClassLabel(value?: string): string {
  return (value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-–—_]+/g, ' ');
}

function extractExplicitClassTokens(value?: string): string[] {
  const normalized = normalizeClassLabel(value);
  if (!normalized) return [];
  const matches = normalized.match(EXPLICIT_CLASS_TOKEN_RE);
  return matches ? matches.map((m) => normalizeClassLabel(m)) : [];
}

function hasExactPhrase(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`, 'i').test(haystack);
}

/**
 * Strictly matches a class/lesson to a student's registered class level/stream.
 * - "Grade 10" matches ONLY "Grade 10" (never "Grade 11", "Grade 10 East", or "Form 4").
 * - "Grade 9 East" matches ONLY "Grade 9 East" (never "Grade 9 West", "Grade 9", or "Form 4").
 * - Rejects lessons whose title explicitly names a different grade/class even if academicLevel is wrong.
 * - Never inspects `programName` so curriculum ranges cannot leak across classes.
 */
export function isStrictClassLevelMatch(
  cls: { academicLevel?: string; title?: string; cohort?: string },
  classLevel?: string
): boolean {
  const target = normalizeClassLabel(classLevel);
  if (!target) return false;

  // Hard guard: if the lesson title explicitly names a class/grade/stream,
  // every explicit class token must match the student's registered class.
  const titleTokens = extractExplicitClassTokens(cls.title);
  if (titleTokens.length > 0 && !titleTokens.every((tok) => tok === target)) {
    return false;
  }

  const academic = normalizeClassLabel(cls.academicLevel);
  if (academic) {
    return academic === target;
  }

  const cohort = normalizeClassLabel(cls.cohort);
  if (cohort) {
    return cohort === target;
  }

  // Fallback only for legacy rows that have neither academicLevel nor cohort set
  const title = normalizeClassLabel(cls.title);
  if (!title) return false;
  if (title === target) return true;
  if (!hasExactPhrase(title, target)) return false;

  const targetBase = normalizeClassLabel(getBaseClassLevel(target));
  if (targetBase === target) {
    const idx = title.indexOf(target);
    const afterTarget = title.slice(idx + target.length).trim();
    if (STREAM_TOKEN_START_RE.test(afterTarget)) return false;
  }

  return true;
}

