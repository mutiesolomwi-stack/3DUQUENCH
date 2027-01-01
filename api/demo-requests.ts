import { createClient } from '@supabase/supabase-js';
import { schoolDemoRequestSchema } from '../src/lib/schemas/demoRequests';

interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function getHeader(req: ApiRequest, key: string): string {
  const val = req.headers[key.toLowerCase()];
  if (Array.isArray(val)) return val[0] || '';
  return val || '';
}

function getClientKey(req: ApiRequest): string {
  const forwarded = getHeader(req, 'x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxRequests = 5;
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) return false;
  bucket.count += 1;
  return true;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildDemoAlertEmailHtml(params: {
  adminName: string;
  schoolName: string;
  contactName: string;
  role: string;
  phone: string;
  email: string;
  studentCount: string;
  model: string;
  notes?: string;
  appUrl?: string;
}): string {
  const safeUrl =
    params.appUrl && /^https?:\/\//i.test(params.appUrl) ? escapeHtml(params.appUrl) : '';
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>New school demo request</title>
  </head>
  <body style="margin:0;padding:0;background-color:#E8F6FF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #d7e3f4;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#0B3D91;padding:20px 24px;color:#ffffff;">
                <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;">Eduquench · System Admin</div>
                <div style="font-size:12px;opacity:0.85;margin-top:2px;">New school demo &amp; pricing booking</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <p style="margin:0 0 12px;font-size:14px;color:#475569;">Hello ${escapeHtml(params.adminName)},</p>
                <h1 style="margin:0 0 14px;font-size:19px;line-height:1.3;color:#0f172a;">${escapeHtml(params.schoolName)} requested a walkthrough</h1>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13.5px;color:#334155;border-collapse:collapse;margin-bottom:18px;">
                  <tr><td style="padding:6px 0;color:#64748b;width:140px;">Contact</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(params.contactName)} (${escapeHtml(params.role)})</td></tr>
                  <tr><td style="padding:6px 0;color:#64748b;">Phone</td><td style="padding:6px 0;">${escapeHtml(params.phone)}</td></tr>
                  <tr><td style="padding:6px 0;color:#64748b;">Email</td><td style="padding:6px 0;">${escapeHtml(params.email)}</td></tr>
                  <tr><td style="padding:6px 0;color:#64748b;">Learners</td><td style="padding:6px 0;">${escapeHtml(params.studentCount)}</td></tr>
                  <tr><td style="padding:6px 0;color:#64748b;">Billing model</td><td style="padding:6px 0;">${escapeHtml(params.model)}</td></tr>
                  ${
                    params.notes
                      ? `<tr><td style="padding:6px 0;color:#64748b;vertical-align:top;">Notes</td><td style="padding:6px 0;">${escapeHtml(params.notes)}</td></tr>`
                      : ''
                  }
                </table>
                ${
                  safeUrl
                    ? `<a href="${safeUrl}" style="display:inline-block;background:#0B3D91;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:999px;">Review in System Admin</a>`
                    : ''
                }
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, message: 'Method not allowed.' });
    return;
  }

  try {
    const clientKey = getClientKey(req);
    if (!checkRateLimit(clientKey)) {
      res.status(429).json({
        ok: false,
        message: 'Too many demo requests submitted recently. Please wait a few minutes and try again.',
      });
      return;
    }

    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const parsed = schoolDemoRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Please check your booking details.',
      });
      return;
    }

    const data = parsed.data;
    // Honeypot check: silently ignore automated bot submissions
    if (data.website && data.website.trim().length > 0) {
      res.status(200).json({
        ok: true,
        id: `ignored-${Date.now()}`,
        createdAt: new Date().toISOString(),
        notifiedCount: 0,
        emailSent: false,
        message: 'Demo request received.',
      });
      return;
    }

    const url =
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      '';
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

    if (!url || !serviceKey) {
      res.status(503).json({
        ok: false,
        code: 'service_role_missing',
        message: 'Server booking persistence requires SUPABASE_SERVICE_ROLE_KEY.',
      });
      return;
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: inserted, error: insertErr } = await admin
      .from('demo_requests')
      .insert({
        school_name: data.schoolName,
        contact_name: data.contactName,
        contact_role: data.role,
        phone: data.phone,
        email: data.email,
        student_count: data.studentCount,
        billing_model: data.model,
        notes: data.notes || null,
        status: 'new',
      })
      .select('id, created_at')
      .single();

    if (insertErr) {
      res.status(502).json({
        ok: false,
        code: insertErr.code || 'db_error',
        message: insertErr.message,
      });
      return;
    }

    const demoId = String(inserted.id);
    const createdAt = String(inserted.created_at || new Date().toISOString());

    // Find all platform System Admins
    const { data: sysAdminMems } = await admin
      .from('memberships')
      .select('user_id, org_id')
      .eq('role', 'system_admin');

    const { data: fallbackOrg } = await admin
      .from('organizations')
      .select('id')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    const uniqueAdmins = new Map<string, string>();
    for (const mem of (sysAdminMems || []) as Array<{ user_id?: string; org_id?: string }>) {
      const uid = String(mem.user_id || '');
      const oid = String(mem.org_id || fallbackOrg?.id || '');
      if (uid && oid && !uniqueAdmins.has(uid)) {
        uniqueAdmins.set(uid, oid);
      }
    }

    let notifiedCount = 0;
    const notesSuffix = data.notes ? ` Notes: ${data.notes.slice(0, 240)}` : '';
    const notificationRows = Array.from(uniqueAdmins.entries()).map(([userId, orgId]) => ({
      org_id: orgId,
      user_id: userId,
      title: 'New school demo request',
      body: `${data.schoolName} — ${data.contactName} (${data.role}) requested a walkthrough (${data.studentCount} learners · ${data.model}). Phone: ${data.phone} · Email: ${data.email}.${notesSuffix}`,
      channel: 'in_app',
      category: 'general',
      event_type: 'demo.requested',
      action_label: 'Review demo',
      action_target: 'dashboard',
      critical: true,
      is_read: false,
      idempotency_key: `demo_request:${demoId}:${userId}`,
    }));

    if (notificationRows.length > 0) {
      const { error: notifErr } = await admin
        .from('notifications')
        .upsert(notificationRows, { onConflict: 'idempotency_key', ignoreDuplicates: true });
      if (!notifErr) {
        notifiedCount = notificationRows.length;
      }
    }

    // Best-effort email alert to System Admins when Resend is configured
    let emailSent = false;
    const resendKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.EMAIL_FROM;
    if (resendKey && fromEmail && uniqueAdmins.size > 0) {
      const { data: adminProfiles } = await admin
        .from('profiles')
        .select('id, full_name, email')
        .in('id', Array.from(uniqueAdmins.keys()));

      const emailTargets = ((adminProfiles || []) as Array<{ full_name?: string; email?: string }>).filter(
        (p) => p.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)
      );

      for (const target of emailTargets) {
        try {
          const emailRes = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${resendKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              from: fromEmail,
              to: [target.email],
              subject: `New school demo request: ${data.schoolName}`,
              html: buildDemoAlertEmailHtml({
                adminName: target.full_name || 'System Admin',
                schoolName: data.schoolName,
                contactName: data.contactName,
                role: data.role,
                phone: data.phone,
                email: data.email,
                studentCount: data.studentCount,
                model: data.model,
                notes: data.notes,
                appUrl: process.env.APP_URL,
              }),
              text: `${data.schoolName} — ${data.contactName} (${data.role}) requested a school demo (${data.studentCount} learners · ${data.model}). Phone: ${data.phone}, Email: ${data.email}.${notesSuffix}`,
            }),
          });
          if (emailRes.ok) emailSent = true;
        } catch {
          // Non-fatal: in-app notification is already stored
        }
      }
    }

    res.status(201).json({
      ok: true,
      id: demoId,
      createdAt,
      notifiedCount,
      emailSent,
      message: 'Your demo request has been received and our System Admin team has been notified.',
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to submit demo request.',
    });
  }
}
