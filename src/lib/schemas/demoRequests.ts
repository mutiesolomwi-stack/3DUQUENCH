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

export const DEMO_REPLY_CHANNELS = ['email', 'whatsapp', 'sms'] as const;
export type DemoReplyChannel = (typeof DEMO_REPLY_CHANNELS)[number];

export const replyDemoRequestSchema = z.object({
  demoRequestId: z.string().uuid('Invalid demo request ID.'),
  channel: z.enum(DEMO_REPLY_CHANNELS),
  subject: z.string().trim().max(180, 'Subject must be 180 characters or fewer.').optional(),
  body: z
    .string()
    .trim()
    .min(2, 'Please write a message before sending.')
    .max(4000, 'Message must be 4,000 characters or fewer.'),
  markContacted: z.boolean().optional().default(true),
  mode: z.enum(['send', 'log_manual']).optional().default('send'),
});

export type ReplyDemoRequestInput = z.infer<typeof replyDemoRequestSchema>;

export interface DemoReplyRecord {
  id: string;
  demoRequestId: string;
  channel: DemoReplyChannel;
  recipient: string;
  subject?: string;
  body: string;
  deliveryStatus: 'sent' | 'logged_manual' | 'failed';
  provider?: string;
  providerMessageId?: string;
  errorMessage?: string;
  sentByName?: string;
  createdAt: string;
}

export interface DemoReplyChannelStatus {
  email: boolean;
  whatsapp: boolean;
  sms: boolean;
}

export function buildDemoReplyTemplates(demo: {
  schoolName: string;
  contactName: string;
  model: string;
  studentCount: string;
}) {
  const firstName = demo.contactName.trim().split(/\s+/)[0] || demo.contactName;
  return [
    {
      id: 'walkthrough',
      label: 'Schedule walkthrough',
      subject: `Eduquench demo walkthrough — ${demo.schoolName}`,
      body: `Hello ${firstName},\n\nThank you for requesting an Eduquench demo for ${demo.schoolName} (${demo.studentCount} learners · ${demo.model}). We would love to walk your team through verified attendance and M-Pesa fee gating on Google Meet.\n\nCould you share your preferred day and time (EAT)?\n\nWarm regards,\nEduquench Team`,
    },
    {
      id: 'pricing',
      label: 'Pricing & Daraja',
      subject: `KES pricing & Safaricom Daraja onboarding — ${demo.schoolName}`,
      body: `Hello ${firstName},\n\nFollowing up on your inquiry for ${demo.schoolName}. For ${demo.studentCount} learners on the ${demo.model} model, we can tailor a term package in KES and assist with your Safaricom Daraja Paybill/Till onboarding.\n\nReply here with your Paybill/Till status and we will send the tailored quote.\n\nBest regards,\nEduquench Team`,
    },
    {
      id: 'checkin',
      label: 'Follow-up',
      subject: `Following up: ${demo.schoolName} demo request`,
      body: `Hello ${firstName},\n\nJust checking in on your Eduquench demo request for ${demo.schoolName}. Let us know if you have any questions or would like to book a 20-minute walkthrough this week.\n\nRegards,\nEduquench Team`,
    },
  ];
}

export interface ExternalAppLink {
  id: string;
  label: string;
  hint: string;
  href: string;
  externalTab: boolean;
}

function normalizeKenyaDigits(recipient: string): string {
  const digits = recipient.replace(/\D/g, '');
  if (digits.startsWith('0')) return `254${digits.slice(1)}`;
  if (digits.startsWith('254')) return digits;
  return digits;
}

export function buildEmailAppLinks(
  recipient: string,
  subject: string,
  body: string
): ExternalAppLink[] {
  const cleanEmail = recipient.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return [];

  const to = encodeURIComponent(cleanEmail);
  const su = encodeURIComponent(subject.trim());
  const text = encodeURIComponent(body.trim());

  return [
    {
      id: 'gmail',
      label: 'Gmail',
      hint: 'Opens Gmail compose in a new tab',
      href: `https://mail.google.com/mail/?view=cm&fs=1&to=${to}&su=${su}&body=${text}`,
      externalTab: true,
    },
    {
      id: 'outlook',
      label: 'Outlook',
      hint: 'Opens Outlook.com compose',
      href: `https://outlook.live.com/mail/0/deeplink/compose?to=${to}&subject=${su}&body=${text}`,
      externalTab: true,
    },
    {
      id: 'office365',
      label: 'Outlook 365',
      hint: 'Opens Microsoft 365 work mail',
      href: `https://outlook.office.com/mail/0/deeplink/compose?to=${to}&subject=${su}&body=${text}`,
      externalTab: true,
    },
    {
      id: 'yahoo',
      label: 'Yahoo Mail',
      hint: 'Opens Yahoo Mail compose',
      href: `https://compose.mail.yahoo.com/?to=${to}&subject=${su}&body=${text}`,
      externalTab: true,
    },
    {
      id: 'default',
      label: 'Other mail app',
      hint: 'Uses your device default email app',
      href: `mailto:${to}?subject=${su}&body=${text}`,
      externalTab: false,
    },
  ];
}

export function buildWhatsAppAppLinks(
  recipient: string,
  body: string
): ExternalAppLink[] {
  const digits = normalizeKenyaDigits(recipient);
  if (!digits || digits.length < 9) return [];

  const text = encodeURIComponent(body.trim());
  const textQuery = text ? `&text=${text}` : '';
  const waTextQuery = text ? `?text=${text}` : '';

  return [
    {
      id: 'whatsapp_app',
      label: 'WhatsApp app',
      hint: 'Opens desktop or mobile WhatsApp',
      href: `whatsapp://send?phone=${digits}${textQuery}`,
      externalTab: false,
    },
    {
      id: 'whatsapp_web',
      label: 'WhatsApp Web',
      hint: 'Opens WhatsApp in your browser',
      href: `https://web.whatsapp.com/send?phone=${digits}${textQuery}`,
      externalTab: true,
    },
    {
      id: 'wa_me',
      label: 'wa.me link',
      hint: 'Universal WhatsApp redirect link',
      href: `https://wa.me/${digits}${waTextQuery}`,
      externalTab: true,
    },
  ];
}

export function buildSafeChannelHref(
  channel: DemoReplyChannel,
  recipient: string,
  subject: string,
  body: string
): string {
  if (channel === 'email') {
    const cleanEmail = recipient.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) return '#';
    const su = encodeURIComponent(subject.trim());
    const text = encodeURIComponent(body.trim());
    return `mailto:${encodeURIComponent(cleanEmail)}?subject=${su}&body=${text}`;
  }

  const normalizedDigits = normalizeKenyaDigits(recipient);
  if (!normalizedDigits || normalizedDigits.length < 9) return '#';

  const text = encodeURIComponent(body.trim());
  if (channel === 'whatsapp') {
    return `https://wa.me/${normalizedDigits}${text ? `?text=${text}` : ''}`;
  }

  // SMS
  return `sms:+${normalizedDigits}${text ? `?body=${text}` : ''}`;
}
