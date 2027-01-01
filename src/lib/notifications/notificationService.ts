import { z } from 'zod';
import {
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  Megaphone,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../supabase';
import { formatDateShort, formatEAT } from '../verification';
import type { NotificationItem, NotificationPreferences } from '../../types/eduquench';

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

// ---------------------------------------------------------------------------
// MVP Notification Display Metadata, Sorting & Time Formatting
// ---------------------------------------------------------------------------

export type NotificationKind =
  | 'payment_confirmed'
  | 'device_approved'
  | 'device_rejected'
  | 'class_starting_soon'
  | 'attendance_updated'
  | 'invitation_or_approval'
  | 'demo_request'
  | 'general';

export type NotificationVisualTone = 'accent' | 'success' | 'warning' | 'danger' | 'neutral';

export interface NotificationMeta {
  kind: NotificationKind;
  label: string;
  icon: LucideIcon;
  tone: NotificationVisualTone;
}

export function getNotificationMeta(item: Pick<NotificationItem, 'category' | 'eventType' | 'title' | 'body' | 'critical'>): NotificationMeta {
  const event = (item.eventType || '').toLowerCase();
  const text = `${item.title} ${item.body}`.toLowerCase();

  // 0. School demo booking request (System Admin alert)
  if (event.startsWith('demo.') || text.includes('demo request')) {
    return {
      kind: 'demo_request',
      label: 'Demo request',
      icon: CalendarClock,
      tone: 'accent',
    };
  }

  // 1. Payment confirmed / updated
  if (event.startsWith('payment.') || item.category === 'payments') {
    return {
      kind: 'payment_confirmed',
      label: 'Payment',
      icon: CreditCard,
      tone: event.includes('fail') || item.critical ? 'warning' : 'success',
    };
  }

  // 2. Device change request approved / rejected
  if (
    event.startsWith('device.') ||
    (item.category === 'security' && text.includes('device'))
  ) {
    if (event.includes('reject') || event.includes('declin') || text.includes('rejected') || text.includes('declined')) {
      return {
        kind: 'device_rejected',
        label: 'Device',
        icon: ShieldAlert,
        tone: 'danger',
      };
    }
    if (event.includes('approv') || text.includes('approved')) {
      return {
        kind: 'device_approved',
        label: 'Device',
        icon: ShieldCheck,
        tone: 'success',
      };
    }
    return {
      kind: 'invitation_or_approval',
      label: 'Approval',
      icon: UserPlus,
      tone: 'warning',
    };
  }

  // 3. New invitation or approval needed
  if (
    event.startsWith('invitation.') ||
    event.startsWith('approval.') ||
    text.includes('invitation') ||
    text.includes('approval needed') ||
    text.includes('awaiting your review') ||
    text.includes('requested a device')
  ) {
    return {
      kind: 'invitation_or_approval',
      label: event.startsWith('invitation.') || text.includes('invitation') ? 'Invitation' : 'Approval',
      icon: UserPlus,
      tone: 'warning',
    };
  }

  // 4. Class starting soon / reminder
  if (event.startsWith('class.') || item.category === 'classes') {
    return {
      kind: 'class_starting_soon',
      label: 'Class',
      icon: CalendarClock,
      tone: event.includes('cancel') ? 'danger' : 'accent',
    };
  }

  // 5. Attendance marked / updated
  if (event.startsWith('attendance.') || item.category === 'attendance') {
    return {
      kind: 'attendance_updated',
      label: 'Attendance',
      icon: ClipboardCheck,
      tone: 'accent',
    };
  }

  if (item.category === 'security' || item.critical) {
    return {
      kind: 'invitation_or_approval',
      label: 'Security',
      icon: ShieldAlert,
      tone: 'warning',
    };
  }

  return {
    kind: 'general',
    label: 'Announcement',
    icon: Megaphone,
    tone: 'neutral',
  };
}

/** Deterministic most-recent-first ordering for dropdown and full inbox. */
export function sortNotificationsByRecent(items: NotificationItem[]): NotificationItem[] {
  return [...items].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/** Concise relative timestamp for fresh alerts, falling back to EAT date/time. */
export function formatNotificationTime(iso: string): string {
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec >= 0 && diffSec < 60) return 'Just now';
  if (diffSec >= 60 && diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec >= 3600 && diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${formatDateShort(iso)} · ${formatEAT(iso)}`;
}

// ---------------------------------------------------------------------------
// Supabase RLS-Scoped Notification Queries & Mutations
// ---------------------------------------------------------------------------

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function fetchMyNotifications(
  userId: string,
  limit = 100
): Promise<{ ok: boolean; notifications: NotificationItem[]; error?: string }> {
  if (!supabase || !isSupabaseConfigured() || !isUuid(userId)) {
    return { ok: false, notifications: [], error: 'Supabase session not active.' };
  }

  const { data, error } = await supabase
    .from('notifications')
    .select(
      'id, org_id, user_id, title, body, channel, category, event_type, action_label, action_target, class_id, session_id, payment_id, critical, is_read, read_at, created_at'
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    return { ok: false, notifications: [], error: error.message };
  }

  const notifications: NotificationItem[] = ((data as Array<Record<string, unknown>>) || []).map(
    (row) => ({
      id: String(row.id),
      orgId: row.org_id ? String(row.org_id) : undefined,
      userId: String(row.user_id || userId),
      title: String(row.title || 'Update'),
      body: String(row.body || ''),
      channel: (row.channel as NotificationItem['channel']) || 'in_app',
      category: (row.category as NotificationItem['category']) || 'general',
      eventType: row.event_type ? String(row.event_type) : undefined,
      actionLabel: row.action_label ? String(row.action_label) : undefined,
      actionTarget: (row.action_target as NotificationItem['actionTarget']) || undefined,
      classId: row.class_id ? String(row.class_id) : undefined,
      sessionId: row.session_id ? String(row.session_id) : undefined,
      paymentId: row.payment_id ? String(row.payment_id) : undefined,
      critical: Boolean(row.critical),
      read: Boolean(row.is_read ?? row.read),
      readAt: row.read_at ? String(row.read_at) : undefined,
      createdAt: String(row.created_at || new Date().toISOString()),
    })
  );

  return { ok: true, notifications: sortNotificationsByRecent(notifications) };
}

/**
 * Marks a single notification read via the `mark_notification_read` RPC,
 * falling back cleanly to an RLS-guarded update on `is_read` / `read_at`.
 */
export async function markNotificationReadRemote(
  notificationId: string,
  userId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || !isSupabaseConfigured() || !isUuid(notificationId) || !isUuid(userId)) {
    return { ok: true };
  }

  const rpcRes = await supabase.rpc('mark_notification_read', {
    p_notification_id: notificationId,
  });
  if (!rpcRes.error) return { ok: true };

  // Fallback for projects that applied 20261223 before 20261227_notifications_centre_rls.sql
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('user_id', userId);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

/**
 * Marks all unread notifications owned by the current user as read.
 */
export async function markAllNotificationsReadRemote(
  userId: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase || !isSupabaseConfigured() || !isUuid(userId)) {
    return { ok: true };
  }

  const rpcRes = await supabase.rpc('mark_all_notifications_read');
  if (!rpcRes.error) return { ok: true };

  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
