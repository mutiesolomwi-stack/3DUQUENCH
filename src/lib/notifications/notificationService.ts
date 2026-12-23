import { z } from 'zod';
import type { NotificationPreferences } from '../../types/eduquench';

export const announcementSchema = z.object({
  scope: z.enum(['institution', 'program', 'class', 'students', 'parents']),
  classId: z.string().optional(),
  programName: z.string().optional(),
  recipientIds: z.array(z.string()).optional(),
  title: z
    .string()
    .trim()
    .min(3, 'Enter a clear title (at least 3 characters).')
    .max(160, 'Title must be 160 characters or fewer.'),
  body: z
    .string()
    .trim()
    .min(5, 'Enter a message (at least 5 characters).')
    .max(2000, 'Message must be 2,000 characters or fewer.'),
  sendEmail: z.boolean().default(false),
  actionLabel: z.string().trim().max(40).optional(),
  actionTarget: z.enum(['dashboard', 'reports', 'chat', 'notifications']).optional(),
});

export type AnnouncementInput = z.infer<typeof announcementSchema>;

export const reminderScheduleSchema = z.object({
  offsets: z.array(z.number().int().min(5).max(1440)).min(1, 'Select at least one reminder time.'),
  includeEmail: z.boolean(),
});

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  inAppEnabled: true,
  emailEnabled: true,
  smsEnabled: false,
  whatsappEnabled: false,
  pushEnabled: true,
  classReminders: true,
  paymentUpdates: true,
  attendanceUpdates: true,
  generalAnnouncements: true,
};

export interface EmailSendResult {
  ok: boolean;
  status: 'sent' | 'failed' | 'not_configured';
  provider: string;
  providerMessageId?: string;
  message: string;
}

/**
 * Checks whether the server-side email route is reachable and configured with API keys.
 * Never exposes or inspects secrets on the client.
 */
export async function checkEmailProviderHealth(): Promise<{
  reachable: boolean;
  configured: boolean;
  provider: string;
}> {
  try {
    const res = await fetch('/api/notifications/health', { method: 'GET' });
    if (!res.ok) return { reachable: false, configured: false, provider: 'resend' };
    const data = (await res.json()) as { configured?: boolean; provider?: string };
    return {
      reachable: true,
      configured: Boolean(data.configured),
      provider: data.provider || 'resend',
    };
  } catch {
    return { reachable: false, configured: false, provider: 'resend' };
  }
}

/**
 * Sends a transactional email strictly via the backend `/api/notifications/email` proxy.
 * Honestly reports `not_configured` if the email endpoint or Resend credentials are absent.
 */
export async function sendEmailViaBackend(params: {
  to: string;
  recipientName?: string;
  subject: string;
  body: string;
  category: 'payments' | 'classes' | 'attendance' | 'general' | 'security';
  actionLabel?: string;
  actionUrl?: string;
}): Promise<EmailSendResult> {
  try {
    const res = await fetch('/api/notifications/email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        status: 'not_configured',
        provider: 'resend',
        message:
          'Email server endpoint (/api/notifications/email) is not active in this static preview. In-app notification was saved; configure RESEND_API_KEY on the Node/Vercel backend for email delivery.',
      };
    }

    const data = (await res.json()) as Partial<EmailSendResult>;
    if (data.status === 'not_configured') {
      return {
        ok: false,
        status: 'not_configured',
        provider: data.provider || 'resend',
        message:
          data.message ||
          'RESEND_API_KEY is not configured yet. Email was not sent.',
      };
    }

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        status: 'failed',
        provider: data.provider || 'resend',
        message: data.message || 'Email provider returned an error.',
      };
    }

    return {
      ok: true,
      status: 'sent',
      provider: data.provider || 'resend',
      providerMessageId: data.providerMessageId,
      message: data.message || 'Email handed off to provider.',
    };
  } catch {
    return {
      ok: false,
      status: 'not_configured',
      provider: 'resend',
      message:
        'Email server endpoint is unreachable right now. In-app notification was saved; email was not delivered.',
    };
  }
}

export function shouldDeliverInApp(
  category: 'payments' | 'classes' | 'attendance' | 'general' | 'security',
  critical: boolean,
  prefs?: Partial<NotificationPreferences>
): boolean {
  if (critical || category === 'security') return true;
  if (prefs?.inAppEnabled === false) return false;
  if (category === 'classes' && prefs?.classReminders === false) return false;
  if (category === 'payments' && prefs?.paymentUpdates === false) return false;
  if (category === 'attendance' && prefs?.attendanceUpdates === false) return false;
  if (category === 'general' && prefs?.generalAnnouncements === false) return false;
  return true;
}

export function buildNotificationIdempotencyKey(parts: (string | number)[]): string {
  return parts.map((p) => String(p).trim().toLowerCase()).join(':');
}
