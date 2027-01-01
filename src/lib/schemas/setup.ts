import { z } from 'zod';
import type { MeetingPlatform } from '../../types/eduquench';

const optionalHttpsUrl = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'Enter a valid http(s) URL.' }
  );

export const schoolSetupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, 'School name must be at least 3 characters.')
    .max(120, 'School name is too long.'),
  county: z.string().trim().min(2, 'Select or enter a county.').max(60),
  shortCode: z
    .string()
    .trim()
    .regex(/^\d{5,8}$/, 'Enter a valid 5–8 digit M-Pesa Paybill or Till number.'),
  shortCodeType: z.enum(['Paybill', 'Till']),
  brandLabel: z.string().trim().max(48, 'Display label must be 48 characters or fewer.').optional(),
  logoUrl: optionalHttpsUrl.optional(),
});

export type SchoolSetupInput = z.infer<typeof schoolSetupSchema>;

export const classSetupSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Class name is required (e.g. Grade 9 East).')
    .max(100, 'Class name is too long.'),
  subject: z
    .string()
    .trim()
    .min(2, 'Subject is required (e.g. Mathematics).')
    .max(60, 'Subject name is too long.'),
  academicLevel: z
    .string()
    .trim()
    .min(2, 'Academic level / grade is required.')
    .max(40, 'Academic level is too long.'),
  programName: z.string().trim().max(100, 'Programme name is too long.').optional(),
  periodName: z
    .string()
    .trim()
    .min(2, 'Academic period / term is required.')
    .max(40),
  type: z.enum(['one_off', 'weekly', 'multi_week', 'bootcamp']),
  teacherIds: z
    .array(z.string().min(1))
    .min(1, 'Assign at least one teacher to this class.'),
  meetingPlatform: z.enum([
    'google_meet',
    'microsoft_teams',
    'zoom',
    'custom_link',
  ]) satisfies z.ZodType<MeetingPlatform>,
  meetingUrl: optionalHttpsUrl.optional(),
  feeFullKES: z.coerce
    .number()
    .finite()
    .min(0, 'Fee cannot be negative.')
    .max(500000, 'Fee seems unusually high.'),
  feePerSessionKES: z.coerce
    .number()
    .finite()
    .min(0, 'Per-lesson fee cannot be negative.')
    .max(500000, 'Per-lesson fee seems unusually high.')
    .optional(),
  feeMonthlyKES: z.coerce
    .number()
    .finite()
    .min(0, 'Monthly fee cannot be negative.')
    .max(500000, 'Monthly fee seems unusually high.')
    .optional(),
  feeInstallmentKES: z.coerce
    .number()
    .finite()
    .min(0, 'Instalment fee cannot be negative.')
    .max(500000, 'Instalment fee seems unusually high.')
    .optional(),
  scheduleSummary: z.string().trim().max(100).optional(),
});

export type ClassSetupInput = z.infer<typeof classSetupSchema>;

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^\d{2}:\d{2}$/;

export const sessionScheduleSchema = z
  .object({
    date: z.string().regex(dateRegex, 'Choose a valid lesson date.'),
    startTime: z.string().regex(timeRegex, 'Choose a valid start time (EAT).'),
    endTime: z.string().regex(timeRegex, 'Choose a valid end time (EAT).'),
    title: z.string().trim().max(120, 'Title must be 120 characters or fewer.').optional(),
    topic: z.string().trim().max(240, 'Topic notes must be 240 characters or fewer.').optional(),
    meetingPlatform: z.enum(['google_meet', 'microsoft_teams', 'zoom', 'custom_link']),
    meetingUrl: optionalHttpsUrl.optional(),
    isRecurring: z.boolean().default(false),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).default([]),
    weeksCount: z.coerce.number().int().min(1).max(12).default(4),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: 'End time must be after start time.',
    path: ['endTime'],
  })
  .refine(
    (data) => !data.isRecurring || data.daysOfWeek.length > 0,
    {
      message: 'Pick at least one weekday for a recurring weekly schedule.',
      path: ['daysOfWeek'],
    }
  )
  .refine(
    (data) => data.meetingPlatform !== 'custom_link' || Boolean(data.meetingUrl?.trim()),
    {
      message: 'Paste a meeting URL when using a custom link.',
      path: ['meetingUrl'],
    }
  );

export type SessionScheduleInput = z.infer<typeof sessionScheduleSchema>;

export const sessionRescheduleSchema = z
  .object({
    date: z.string().regex(dateRegex, 'Choose a valid lesson date.'),
    startTime: z.string().regex(timeRegex, 'Choose a valid start time (EAT).'),
    endTime: z.string().regex(timeRegex, 'Choose a valid end time (EAT).'),
    title: z.string().trim().max(120).optional(),
    meetingPlatform: z.enum(['google_meet', 'microsoft_teams', 'zoom', 'custom_link']),
    meetingUrl: optionalHttpsUrl.optional(),
    reason: z.string().trim().max(200).optional(),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: 'End time must be after start time.',
    path: ['endTime'],
  });

export type SessionRescheduleInput = z.infer<typeof sessionRescheduleSchema>;
