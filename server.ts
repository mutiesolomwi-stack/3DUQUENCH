import express from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  buildAttendanceCsvFilename,
  buildClassAttendanceCsv,
  buildStudentAttendanceCsv,
  formatEatDateLabel,
  formatEatTimeLabel,
} from './src/lib/reports/attendanceCsv';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const emailPayloadSchema = z.object({
  to: z.string().trim().email('Valid recipient email address required.'),
  recipientName: z.string().trim().max(120).optional(),
  subject: z.string().trim().min(2).max(180),
  body: z.string().trim().min(2).max(4000),
  category: z.enum(['payments', 'classes', 'attendance', 'general', 'security']).default('general'),
  actionLabel: z.string().trim().max(60).optional(),
  actionUrl: z.string().trim().url().optional(),
});

const DEVICE_COOKIE_NAME = 'eq_device_token';

const deviceCookiePayloadSchema = z.object({
  token: z
    .string()
    .trim()
    .min(32, 'Device token must be at least 32 characters.')
    .max(256, 'Device token exceeds maximum length.')
    .regex(/^[A-Za-z0-9_-]+$/, 'Device token contains invalid characters.'),
});

function readCookieValue(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

function hashTokenPrefix(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex').slice(0, 12);
}

function buildHttpOnlyDeviceCookie(token: string, isSecure: boolean): string {
  const oneYearSeconds = 60 * 60 * 24 * 365;
  if (isSecure) {
    return `${DEVICE_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${oneYearSeconds}`;
  }
  return `${DEVICE_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${oneYearSeconds}`;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildBrandedEmailHtml(params: {
  recipientName?: string;
  subject: string;
  body: string;
  actionLabel?: string;
  actionUrl?: string;
}): string {
  const safeName = params.recipientName ? escapeHtml(params.recipientName) : 'Eduquench Member';
  const safeSubject = escapeHtml(params.subject);
  const safeBody = escapeHtml(params.body).replace(/\n/g, '<br />');
  const safeActionLabel = params.actionLabel ? escapeHtml(params.actionLabel) : '';
  const safeActionUrl =
    params.actionUrl && /^https?:\/\//i.test(params.actionUrl)
      ? escapeHtml(params.actionUrl)
      : '';

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${safeSubject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#E8F6FF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#ffffff;border:1px solid #d7e3f4;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="background:#0B3D91;padding:20px 24px;color:#ffffff;">
                <div style="font-size:18px;font-weight:700;letter-spacing:-0.02em;">Eduquench</div>
                <div style="font-size:12px;opacity:0.85;margin-top:2px;">Verified attendance &amp; class access · Kenya</div>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <p style="margin:0 0 12px;font-size:14px;color:#475569;">Hello ${safeName},</p>
                <h1 style="margin:0 0 12px;font-size:19px;line-height:1.3;color:#0f172a;">${safeSubject}</h1>
                <p style="margin:0 0 20px;font-size:14.5px;line-height:1.6;color:#334155;">${safeBody}</p>
                ${
                  safeActionUrl && safeActionLabel
                    ? `<a href="${safeActionUrl}" style="display:inline-block;background:#0B3D91;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:999px;">${safeActionLabel}</a>`
                    : ''
                }
              </td>
            </tr>
            <tr>
              <td style="padding:14px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11.5px;color:#64748b;">
                Sent by Eduquench in East Africa Time (Africa/Nairobi). Manage your preferences inside the Notifications centre.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/notifications/health', (_req, res) => {
    const configured = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
    res.json({ ok: true, provider: 'resend', configured });
  });

  // Device Binding HttpOnly Cookie endpoints (never exposes raw token back to client JS)
  app.get('/api/device/cookie', (req, res) => {
    const raw = readCookieValue(req.headers.cookie, DEVICE_COOKIE_NAME);
    if (!raw || raw.length < 32) {
      res.json({ ok: true, hasCookie: false });
      return;
    }
    res.json({
      ok: true,
      hasCookie: true,
      tokenHashPrefix: hashTokenPrefix(raw),
    });
  });

  app.post('/api/device/cookie', (req, res) => {
    const parsed = deviceCookiePayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        hasCookie: false,
        message: parsed.error.issues[0]?.message || 'Invalid device token.',
      });
      return;
    }

    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '').toLowerCase();
    const isSecure = req.secure || proto === 'https';
    res.setHeader('Set-Cookie', buildHttpOnlyDeviceCookie(parsed.data.token, isSecure));
    res.json({
      ok: true,
      hasCookie: true,
      tokenHashPrefix: hashTokenPrefix(parsed.data.token),
    });
  });

  app.post('/api/notifications/email', async (req, res) => {
    const parsed = emailPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        status: 'failed',
        provider: 'resend',
        message: parsed.error.issues[0]?.message || 'Invalid email payload.',
      });
      return;
    }

    const apiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.EMAIL_FROM;

    if (!apiKey || !fromEmail) {
      res.status(503).json({
        ok: false,
        status: 'not_configured',
        provider: 'resend',
        message:
          'Email provider credentials (RESEND_API_KEY and EMAIL_FROM) are not configured on the server yet. Email was not sent.',
      });
      return;
    }

    const html = buildBrandedEmailHtml(parsed.data);

    // Retry once on transient 5xx / network failure
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [parsed.data.to],
            subject: parsed.data.subject,
            html,
            text: parsed.data.body,
          }),
        });

        const payload = (await response.json().catch(() => ({}))) as { id?: string; message?: string };
        if (response.ok) {
          res.json({
            ok: true,
            status: 'sent',
            provider: 'resend',
            providerMessageId: payload.id,
            message: 'Email accepted by Resend for delivery.',
          });
          return;
        }

        if (response.status < 500 || attempt === 2) {
          res.status(502).json({
            ok: false,
            status: 'failed',
            provider: 'resend',
            message: payload.message || `Resend returned status ${response.status}.`,
          });
          return;
        }
      } catch (err) {
        if (attempt === 2) {
          res.status(502).json({
            ok: false,
            status: 'failed',
            provider: 'resend',
            message: err instanceof Error ? err.message : 'Network error calling Resend.',
          });
          return;
        }
      }
    }
  });

  const serverBootTime = new Date().toISOString();
  const serverBootVersion = `eduquench-dev-${serverBootTime.replace(/[:.]/g, '-')}`;

  // ---------------------------------------------------------------------
  // Server-Side Attendance CSV Exports (strictly RLS-enforced via Bearer JWT)
  // ---------------------------------------------------------------------
  const classExportQuerySchema = z.object({
    classId: z.string().uuid('Valid classId UUID is required.'),
    sessionId: z.string().uuid('Valid sessionId UUID is required.').optional(),
  });

  function formatStatusHuman(status: unknown): string {
    const raw = String(status || 'absent').replace(/_/g, ' ').trim();
    return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : 'Absent';
  }

  async function createAuthenticatedSupabase(req: express.Request, res: express.Response) {
    const supabaseUrl =
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey =
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseAnonKey) {
      res.status(503).json({
        ok: false,
        message: 'Supabase environment variables are not configured on the server.',
      });
      return null;
    }

    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match?.[1]) {
      res.status(401).json({ ok: false, message: 'Authentication required to export CSV.' });
      return null;
    }

    const token = match[1].trim();
    const client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      res.status(401).json({ ok: false, message: 'Session expired. Please sign in again.' });
      return null;
    }

    return { client, user: data.user };
  }

  app.get('/api/auth/me/roles', async (req, res) => {
    try {
      const ctx = await createAuthenticatedSupabase(req, res);
      if (!ctx) return;
      const { client, user } = ctx;

      const { data, error } = await client
        .from('memberships')
        .select('org_id, role')
        .eq('user_id', user.id);

      if (error) {
        res.status(502).json({ ok: false, message: error.message });
        return;
      }

      const memberships = ((data as Array<{ org_id: string; role: string }>) || []).map((m) => ({
        orgId: String(m.org_id),
        role: String(m.role),
      }));

      const priority = [
        'system_admin',
        'school_admin',
        'teacher',
        'assistant',
        'parent',
        'student',
      ];
      const primary =
        priority
          .map((role) => memberships.find((m) => m.role === role))
          .find(Boolean) || memberships[0] || null;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        userId: user.id,
        email: user.email ?? null,
        memberships,
        primaryRole: primary?.role ?? null,
        primaryOrgId: primary?.orgId ?? null,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to verify roles.',
      });
    }
  });

  app.get('/api/exports/student-attendance', async (req, res) => {
    try {
      const ctx = await createAuthenticatedSupabase(req, res);
      if (!ctx) return;
      const { client, user } = ctx;

      const { data: records, error } = await client
        .from('attendance_records')
        .select(
          'id, class_id, session_id, status, override_status, minutes_present, checks_passed, checks_sent, joined_at, classes(title), sessions(title, starts_at)'
        )
        .eq('student_id', user.id)
        .order('joined_at', { ascending: false });

      if (error) {
        res.status(502).json({ ok: false, message: error.message });
        return;
      }

      const rows = (records as Array<Record<string, unknown>>) || [];
      if (rows.length === 0) {
        res.status(404).json({
          ok: false,
          empty: true,
          message: 'No records to export.',
        });
        return;
      }

      const csv = buildStudentAttendanceCsv(
        rows.map((r) => {
          const cls = r.classes as { title?: string } | null;
          const ses = r.sessions as { title?: string; starts_at?: string } | null;
          const effectiveStatus = r.override_status || r.status;
          const dateIso = String(r.joined_at || ses?.starts_at || '');
          const passed = Number(r.checks_passed || 0);
          const sent = Number(r.checks_sent || 0);
          return {
            date: formatEatDateLabel(dateIso),
            classTitle: String(cls?.title || r.class_id || 'Class'),
            sessionTitle: String(ses?.title || r.session_id || 'Session'),
            status: formatStatusHuman(effectiveStatus),
            timePresent: `${Number(r.minutes_present || 0)} min`,
            checksPassed: sent > 0 ? `${passed} / ${sent}` : `${passed}`,
          };
        })
      );

      const filename = buildAttendanceCsvFilename('My-Attendance');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(csv);
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to generate student attendance CSV.',
      });
    }
  });

  app.get('/api/exports/class-attendance', async (req, res) => {
    try {
      const parsed = classExportQuerySchema.safeParse({
        classId: req.query.classId,
        sessionId: req.query.sessionId || undefined,
      });
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          message: parsed.error.issues[0]?.message || 'Invalid class export parameters.',
        });
        return;
      }

      const ctx = await createAuthenticatedSupabase(req, res);
      if (!ctx) return;
      const { client } = ctx;

      const { data: cls, error: clsError } = await client
        .from('classes')
        .select('id, title')
        .eq('id', parsed.data.classId)
        .maybeSingle();

      if (clsError) {
        res.status(502).json({ ok: false, message: clsError.message });
        return;
      }
      if (!cls) {
        res.status(403).json({
          ok: false,
          message: 'Class not found or you are not authorized to export it.',
        });
        return;
      }

      let query = client
        .from('attendance_records')
        .select(
          'id, student_name, admission_no, status, override_status, joined_at, checks_passed, checks_sent'
        )
        .eq('class_id', parsed.data.classId)
        .order('student_name', { ascending: true });

      if (parsed.data.sessionId) {
        query = query.eq('session_id', parsed.data.sessionId);
      }

      const { data: records, error } = await query;
      if (error) {
        res.status(502).json({ ok: false, message: error.message });
        return;
      }

      const rows = (records as Array<Record<string, unknown>>) || [];
      if (rows.length === 0) {
        res.status(404).json({
          ok: false,
          empty: true,
          message: 'No records to export.',
        });
        return;
      }

      const csv = buildClassAttendanceCsv(
        rows.map((r) => {
          const hasOverride = Boolean(r.override_status);
          const effectiveStatus = r.override_status || r.status;
          const passed = Number(r.checks_passed || 0);
          const sent = Number(r.checks_sent || 0);
          return {
            studentName: String(r.student_name || 'Student'),
            admissionNo: String(r.admission_no || '—'),
            status: formatStatusHuman(effectiveStatus),
            joinTime: formatEatTimeLabel(r.joined_at ? String(r.joined_at) : null),
            checksPassed: sent > 0 ? `${passed} / ${sent}` : `${passed}`,
            override: hasOverride ? 'Yes' : 'No',
          };
        })
      );

      const filename = buildAttendanceCsvFilename(String(cls.title || 'Class'));
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.send(csv);
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to generate class attendance CSV.',
      });
    }
  });

  app.get('/api/version', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    if (process.env.NODE_ENV === 'production') {
      try {
        const fs = await import('fs/promises');
        const versionPath = path.resolve(__dirname, 'dist', 'version.json');
        const raw = await fs.readFile(versionPath, 'utf-8');
        res.type('application/json').send(raw);
        return;
      } catch {
        // Fallback if version.json is missing
      }
    }
    res.json({ appVersion: '1.0.0', version: serverBootVersion, builtAt: serverBootTime });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Service-Worker-Allowed', '/');
          } else if (filePath.endsWith('index.html') || filePath.endsWith('version.json')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
          } else if (filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json');
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Eduquench server listening on http://localhost:${port}`);
  });
}

void createApp();
