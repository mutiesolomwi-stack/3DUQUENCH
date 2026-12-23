import { z } from 'zod';

export const submitCodeSchema = z.object({
  sessionId: z.string().min(1, 'Missing session identifier.'),
  code: z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, ''))
    .refine((v) => /^\d{6}$/.test(v), {
      message: 'Enter the 6-digit numeric code displayed by your teacher.',
    }),
  deviceId: z.string().min(1, 'Device verification token missing.'),
});

export type SubmitCodeInput = z.infer<typeof submitCodeSchema>;

export const createChallengeSchema = z
  .object({
    sessionId: z.string().min(1),
    type: z.enum(['tap', 'question', 'optional_selfie']),
    prompt: z
      .string()
      .trim()
      .min(5, 'Enter a short prompt for students.')
      .max(220, 'Prompt must be 220 characters or fewer.'),
    correctAnswer: z.string().trim().max(60, 'Answer must be 60 characters or fewer.').optional(),
    durationSeconds: z.coerce
      .number()
      .int()
      .min(45, 'Give students at least 45 seconds.')
      .max(120, 'Duration cannot exceed 120 seconds.')
      .default(60),
  })
  .refine(
    (data) => data.type !== 'question' || Boolean(data.correctAnswer && data.correctAnswer.trim().length > 0),
    {
      message: 'Provide the expected short answer for a question check.',
      path: ['correctAnswer'],
    }
  );

export type CreateChallengeInput = z.infer<typeof createChallengeSchema>;

export const answerChallengeSchema = z.object({
  challengeId: z.string().min(1),
  answerText: z.string().trim().max(120).optional(),
  selfieConsent: z.boolean().optional(),
});

export type AnswerChallengeInput = z.infer<typeof answerChallengeSchema>;
