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

const parentSignUpSchema = z.object({
  role: z.literal('parent'),
  fullName: fullNameSchema,
  phone: kenyanPhoneSchema,
  email: emailSchema,
  password: passwordSchema,
  childName: z.string().trim().min(2, "Enter your child's full name.").max(100),
  childAdmissionNo: z
    .string()
    .trim()
    .min(2, "Enter your child's admission number.")
    .max(40)
    .transform((v) => v.toUpperCase()),
  schoolCode: z.string().trim().max(60).optional(),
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
