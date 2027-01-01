import { createClient } from '@supabase/supabase-js';
import { replyDemoRequestSchema } from '../../src/lib/schemas/demoRequests';

interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

function getHeader(req: ApiRequest, key: string): string {
  const val = req.headers[key.toLowerCase()];
  if (Array.isArray(val)) return val[0] || '';
  return val || '';
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildReplyEmailHtml(params: {
  recipientName: string;
  subject: string;
  body: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(params.subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#E8F6FF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #d7e3f4;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#0B3D91;padding:20px 24px;color:#ffffff;">
                <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;">Eduquench</div>
                <div style="font-size:12px;opacity:0.85;margin-top:2px;">School demo &amp; onboarding team</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <p style="margin:0 0 12px;font-size:14px;color:#475569;">Hello ${escapeHtml(params.recipientName)},</p>
                <p style="margin:0 0 18px;font-size:14.5px;line-height:1.65;color:#1e293b;">${escapeHtml(params.body).replace(/\n/g, '<br />')}</p>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b;">
                Reply directly to this email if you would like to schedule or reschedule your walkthrough.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function getChannelConfigStatus() {
  return {
    email: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
    sms: Boolean(process.env.AFRICASTALKING_API_KEY && process.env.AFRICASTALKING_USERNAME),
    whatsapp: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
  };
}

function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) return `254${digits.slice(1)}`;
  return digits;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ ok: false, message: 'Method not allowed.' });
    return;
  }

  try {
    const url =
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      '';
    const anonKey =
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      '';
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

    if (!url || !anonKey || !serviceKey) {
      if (req.method === 'GET') {
        res.status(200).json({ ok: true, channels: getChannelConfigStatus() });
        return;
      }
      res.status(503).json({
        ok: false,
        code: 'service_role_missing',
        message: 'Server replies require SUPABASE_SERVICE_ROLE_KEY.',
      });
      return;
    }

    const authHeader = getHeader(req, 'authorization');
    const token = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    if (!token) {
      res.status(401).json({ ok: false, message: 'Authentication required. Please sign in again.' });
      return;
    }

    const userClient = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser(token);
    if (userErr || !userData.user) {
      res.status(401).json({ ok: false, message: 'Session expired. Please sign in again.' });
      return;
    }
    const caller = userData.user;

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: sysMem, error: memErr } = await admin
      .from('memberships')
      .select('role')
      .eq('user_id', caller.id)
      .eq('role', 'system_admin')
      .limit(1);

    if (memErr) {
      res.status(502).json({ ok: false, message: memErr.message });
      return;
    }
    if (!Array.isArray(sysMem) || sysMem.length === 0) {
      res.status(403).json({
        ok: false,
        message: 'Only System Admins can reply to school demo requests.',
      });
      return;
    }

    const channels = getChannelConfigStatus();
    if (req.method === 'GET') {
      res.status(200).json({ ok: true, channels });
      return;
    }

    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const parsed = replyDemoRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Invalid reply payload.',
      });
      return;
    }

    const input = parsed.data;

    const { data: demoRow, error: demoErr } = await admin
      .from('demo_requests')
      .select('id, school_name, contact_name, email, phone, status')
      .eq('id', input.demoRequestId)
      .maybeSingle();

    if (demoErr || !demoRow) {
      res.status(404).json({ ok: false, message: 'Demo request not found.' });
      return;
    }

    const { data: callerProfile } = await admin
      .from('profiles')
      .select('full_name, email')
      .eq('id', caller.id)
      .maybeSingle();
    const sentByName = String(callerProfile?.full_name || caller.email || 'System Admin');

    const recipient =
      input.channel === 'email' ? String(demoRow.email || '') : String(demoRow.phone || '');
    const subject =
      input.channel === 'email'
        ? (input.subject?.trim() || `Eduquench demo walkthrough — ${String(demoRow.school_name || 'Your school')}`)
        : null;

    let deliveryStatus: 'sent' | 'logged_manual' | 'failed' = 'logged_manual';
    let provider = 'manual_app';
    let providerMessageId: string | undefined;
    let errorMessage: string | undefined;

    if (input.mode === 'send') {
      if (!channels[input.channel]) {
        const missingHint =
          input.channel === 'email'
            ? 'Email sending is not configured (RESEND_API_KEY / EMAIL_FROM).'
            : input.channel === 'sms'
              ? "SMS sending is not configured (AFRICASTALKING_USERNAME / AFRICASTALKING_API_KEY)."
              : 'WhatsApp API sending is not configured (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID).';
        res.status(503).json({
          ok: false,
          code: 'provider_not_configured',
          channel: input.channel,
          message: `${missingHint} You can open your ${input.channel} app directly to send the message and log it here.`,
        });
        return;
      }

      if (input.channel === 'email') {
        provider = 'resend';
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM,
            to: [recipient],
            ...(callerProfile?.email ? { reply_to: callerProfile.email } : {}),
            subject: subject || 'Eduquench demo walkthrough',
            html: buildReplyEmailHtml({
              recipientName: String(demoRow.contact_name || 'School leader'),
              subject: subject || 'Eduquench demo walkthrough',
              body: input.body,
            }),
            text: input.body,
          }),
        });
        const payload = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
        if (response.ok) {
          deliveryStatus = 'sent';
          providerMessageId = payload.id;
        } else {
          deliveryStatus = 'failed';
          errorMessage = payload.message || `Email provider returned status ${response.status}.`;
        }
      } else if (input.channel === 'sms') {
        provider = 'africastalking';
        const username = process.env.AFRICASTALKING_USERNAME || '';
        const endpoint =
          username.toLowerCase() === 'sandbox'
            ? 'https://api.sandbox.africastalking.com/version1/messaging'
            : 'https://api.africastalking.com/version1/messaging';
        const form = new URLSearchParams({
          username,
          to: recipient,
          message: input.body,
        });
        if (process.env.AFRICASTALKING_SENDER_ID) {
          form.set('from', process.env.AFRICASTALKING_SENDER_ID);
        }
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            apiKey: process.env.AFRICASTALKING_API_KEY || '',
            Accept: 'application/json',
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: form.toString(),
        });
        const payload = (await response.json().catch(() => ({}))) as {
          SMSMessageData?: {
            Recipients?: Array<{ messageId?: string; status?: string; statusCode?: number }>;
            Message?: string;
          };
        };
        const rec = payload.SMSMessageData?.Recipients?.[0];
        if (response.ok && rec && (rec.status === 'Success' || rec.statusCode === 101)) {
          deliveryStatus = 'sent';
          providerMessageId = rec.messageId;
        } else {
          deliveryStatus = 'failed';
          errorMessage = rec?.status || payload.SMSMessageData?.Message || `SMS provider returned status ${response.status}.`;
        }
      } else {
        provider = 'whatsapp_cloud';
        const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
        const toDigits = normalizePhoneDigits(recipient);
        const response = await fetch(
          `https://graph.facebook.com/v20.0/${encodeURIComponent(phoneNumberId)}/messages`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              messaging_product: 'whatsapp',
              to: toDigits,
              type: 'text',
              text: { body: input.body },
            }),
          }
        );
        const payload = (await response.json().catch(() => ({}))) as {
          messages?: Array<{ id?: string }>;
          error?: { message?: string };
        };
        if (response.ok && payload.messages?.[0]?.id) {
          deliveryStatus = 'sent';
          providerMessageId = payload.messages[0].id;
        } else {
          deliveryStatus = 'failed';
          errorMessage =
            payload.error?.message || `WhatsApp API returned status ${response.status}.`;
        }
      }
    }

    const { data: replyRow } = await admin
      .from('demo_request_replies')
      .insert({
        demo_request_id: input.demoRequestId,
        channel: input.channel,
        recipient,
        subject,
        body: input.body,
        delivery_status: deliveryStatus,
        provider,
        provider_message_id: providerMessageId ?? null,
        error_message: errorMessage ?? null,
        sent_by: caller.id,
        sent_by_name: sentByName,
      })
      .select(
        'id, demo_request_id, channel, recipient, subject, body, delivery_status, provider, provider_message_id, error_message, sent_by_name, created_at'
      )
      .maybeSingle();

    const nowIso = new Date().toISOString();
    let updatedStatus = String(demoRow.status || 'new');
    if (
      deliveryStatus !== 'failed' &&
      input.markContacted &&
      updatedStatus === 'new'
    ) {
      await admin
        .from('demo_requests')
        .update({
          status: 'contacted',
          reviewed_by: caller.id,
          reviewed_at: nowIso,
        })
        .eq('id', input.demoRequestId);
      updatedStatus = 'contacted';
    }

    if (deliveryStatus === 'failed') {
      res.status(502).json({
        ok: false,
        code: 'delivery_failed',
        message: errorMessage || `Failed to send ${input.channel} reply.`,
        reply: replyRow,
      });
      return;
    }

    res.status(200).json({
      ok: true,
      deliveryStatus,
      provider,
      updatedStatus,
      reply: replyRow || {
        id: `reply-${Date.now()}`,
        demo_request_id: input.demoRequestId,
        channel: input.channel,
        recipient,
        subject,
        body: input.body,
        delivery_status: deliveryStatus,
        provider,
        provider_message_id: providerMessageId,
        sent_by_name: sentByName,
        created_at: nowIso,
      },
      message:
        deliveryStatus === 'sent'
          ? `Reply sent via ${input.channel === 'sms' ? 'SMS' : input.channel === 'whatsapp' ? 'WhatsApp' : 'email'} to ${recipient}.`
          : `Reply logged as sent via ${input.channel === 'sms' ? 'SMS' : input.channel === 'whatsapp' ? 'WhatsApp' : 'email'}.`,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to send reply.',
    });
  }
}
