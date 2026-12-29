import { z } from 'zod';
import { normalizeKenyanPhone } from './invitations';
import type { UserRole } from '../../types/eduquench';

export type SelfSignUpRole = 'student' | 'teacher' | 'school_admin' | 'parent';

export const SELF_SIGNUP_ROLES: SelfSignUpRole[] = [
  'student',
  'teacher',
  'school_admin',
  'parent',
];

const kenyanPhoneSchema = z
  .string()
  .trim()
  .transform(normalizeKenyanPhone)
  .refine((val) => /^\+254[17]\d{8}$/.test(val), {
    message: 'Enter a valid Kenyan mobile number (e.g. +254712345678 or 0712345678).',
  });

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Enter a valid email address.');

const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password is too long.');

const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter your full name.')
  .max(100, 'Full name is too long.');

const studentSignUpSchema = z
  .object({
    role: z.literal('student'),
    fullName: fullNameSchema,
    phone: kenyanPhoneSchema,
    email: emailSchema,
    password: passwordSchema,
    admissionNo: z
      .string()
      .trim()
      .min(2, 'Enter your admission number.')
      .max(40, 'Admission number is too long.')
      .transform((v) => v.toUpperCase()),
    schoolCode: z.string().trim().min(2, 'Enter your school or class invite code.').max(60),
    isMinor: z.boolean().default(true),
    guardianName: z.string().trim().max(100).optional(),
    guardianPhone: z.string().trim().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.isMinor) {
      if (!val.guardianName || val.guardianName.trim().length < 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['guardianName'],
          message: 'Enter a parent or guardian name for learners under 18.',
        });
      }
      const normPhone = normalizeKenyanPhone(val.guardianPhone || '');
      if (!/^\+254[17]\d{8}$/.test(normPhone)) {
        ctx.addIssue({
          code: 'custom',
          path: ['guardianPhone'],
          message: 'Enter a valid Kenyan guardian phone number.',
        });
      }
    }
  });

const teacherSignUpSchema = z.object({
  role: z.literal('teacher'),
  fullName: fullNameSchema,
  phone: kenyanPhoneSchema,
  email: emailSchema,
  password: passwordSchema,
  schoolCode: z.string().trim().min(2, 'Enter your school name or code.').max(120),
});

const schoolAdminSignUpSchema = z.object({
  role: z.literal('school_admin'),
  fullName: fullNameSchema,
  phone: kenyanPhoneSchema,
  email: emailSchema,
  password: passwordSchema,
  schoolName: z.string().trim().min(3, 'Enter your school name.').max(120),
  county: z.string().trim().min(2, 'Enter the county (e.g. Nairobi).').max(60).optional(),
});

const parentSignUpSchema = z
  .object({
    role: z.literal('parent'),
    fullName: fullNameSchema,
    phone: kenyanPhoneSchema,
    email: emailSchema,
    password: passwordSchema,
    schoolOrgId: z.string().trim().max(120).optional(),
    schoolName: z.string().trim().max(120).optional(),
    county: z.string().trim().max(60).optional(),
    schoolCode: z.string().trim().max(60).optional(),
    childName: z.string().trim().max(100).optional(),
    childAdmissionNo: z
      .string()
      .trim()
      .max(40)
      .transform((v) => (v ? v.toUpperCase() : undefined))
      .optional(),
  })
  .superRefine((val, ctx) => {
    const hasOrgId = Boolean(val.schoolOrgId && val.schoolOrgId.trim().length > 0);
    const hasManualName = Boolean(val.schoolName && val.schoolName.trim().length >= 2);
    const hasSchoolCode = Boolean(val.schoolCode && val.schoolCode.trim().length >= 2);
    if (!hasOrgId && !hasManualName && !hasSchoolCode) {
      ctx.addIssue({
        code: 'custom',
        path: ['schoolName'],
        message: 'Select a registered school or enter your school name.',
      });
    }
  });

export const roleSignUpSchema = z.discriminatedUnion('role', [
  studentSignUpSchema,
  teacherSignUpSchema,
  schoolAdminSignUpSchema,
  parentSignUpSchema,
]);

export type RoleSignUpInput = z.infer<typeof roleSignUpSchema>;

export function isKenyanPhoneIdentifier(raw: string): boolean {
  const norm = normalizeKenyanPhone(raw.trim());
  return /^\+254[17]\d{8}$/.test(norm);
}

export const signInCredentialsSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Enter your email address or Kenyan phone number.')
    .refine(
      (val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) || isKenyanPhoneIdentifier(val),
      { message: 'Enter a valid email address or +254 / 07XX phone number.' }
    ),
  password: z.string().min(1, 'Enter your password.'),
});

export const otpRequestSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Enter your email address or Kenyan phone number.')
    .refine(
      (val) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) || isKenyanPhoneIdentifier(val),
      { message: 'Enter a valid email address or +254 / 07XX phone number.' }
    ),
});

export const otpVerifySchema = z.object({
  identifier: z.string().trim().min(3),
  token: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
});

export interface SelfSignUpRoleOption {
  role: SelfSignUpRole;
  title: string;
  subtitle: string;
}

export const SELF_SIGNUP_ROLE_OPTIONS: SelfSignUpRoleOption[] = [
  { role: 'student', title: 'Student', subtitle: 'Join classes & track attendance' },
  { role: 'teacher', title: 'Teacher', subtitle: 'Manage classes & approvals' },
  { role: 'school_admin', title: 'School Admin', subtitle: 'Register & manage one school' },
  { role: 'parent', title: 'Parent / Guardian', subtitle: 'View child attendance & fees' },
];

export function isRoleAllowedForSelfSignUp(role: UserRole): role is SelfSignUpRole {
  return SELF_SIGNUP_ROLES.includes(role as SelfSignUpRole);
}

/**
 * Validated transient onboarding payload stored inside Supabase Auth user_metadata
 * ONLY so users with email confirmation enabled can finish creating their
 * `profiles` and `memberships` rows on their first confirmed sign-in.
 *
 * Security rule: NEVER trust this payload for authorization — permissions are
 * always read exclusively from `public.memberships`, and `complete_role_signup`
 * permanently rejects `system_admin`.
 */
export const pendingSignUpSchema = z.object({
  role: z.enum(['student', 'teacher', 'school_admin', 'parent']),
  full_name: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(6).max(30),
  school_org_id: z.string().trim().max(120).nullable().optional(),
  school_name: z.string().trim().max(120).nullable().optional(),
  county: z.string().trim().max(60).nullable().optional(),
  admission_no: z.string().trim().max(40).nullable().optional(),
  is_minor: z.boolean().optional().default(false),
  guardian_name: z.string().trim().max(100).nullable().optional(),
  guardian_phone: z.string().trim().max(30).nullable().optional(),
});

export type PendingSignUpPayload = z.infer<typeof pendingSignUpSchema>;

export function isEmailNotConfirmedError(message: string): boolean {
  const lower = (message || '').toLowerCase();
  return lower.includes('email not confirmed') || lower.includes('not confirmed');
}

export function mapSupabaseAuthError(
  rawMessage: string,
  context: 'signin' | 'signup' | 'otp' | 'reset' = 'signin'
): string {
  const msg = (rawMessage || '').trim();
  const lower = msg.toLowerCase();

  if (lower.includes('email not confirmed')) {
    return 'Please confirm your email address before signing in. Check your inbox (and spam folder) or resend the confirmation email below.';
  }
  if (lower.includes('invalid login credentials') || lower.includes('invalid email or password')) {
    return context === 'signin'
      ? 'Incorrect email/phone or password. Check your details, or confirm your email if you just signed up.'
      : msg;
  }
  if (
    lower.includes('user already registered') ||
    lower.includes('already been registered') ||
    lower.includes('already exists')
  ) {
    return 'An account with this email already exists. Switch to Sign in instead.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return 'Choose a stronger password (at least 8 characters).';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts right now. Please wait a minute and try again.';
  }
  if (lower.includes('signup is disabled') || lower.includes('signups not allowed')) {
    return 'New account sign-ups are currently disabled in Supabase Auth settings.';
  }
  if (lower.includes('phone provider') || lower.includes('sms provider') || lower.includes('unsupported phone')) {
    return 'Phone login/SMS OTP is not enabled on this Supabase project yet. Sign in with your email and password instead.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Unable to reach the authentication server. Check your internet connection and try again.';
  }
  if (lower.includes('invalid') && lower.includes('token')) {
    return 'That verification code is invalid or expired. Request a new 6-digit code.';
  }

  return msg || 'Authentication failed. Please check your details and try again.';
}

