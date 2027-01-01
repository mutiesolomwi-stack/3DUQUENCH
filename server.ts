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
import {
  buildStudentSyntheticEmail,
  enrollChildSchema,
  generateStudentInviteCode,
  parentCoursePaymentSchema,
  studentCodeLoginSchema,
} from './src/lib/schemas/parentEnrollment';
import {
  createTeacherSchema,
  generateTeacherLoginCode,
  teacherCodeLoginSchema,
} from './src/lib/schemas/teacherOnboarding';
import { normalizeKenyanPhone } from './src/lib/schemas/invitations';
import {
  replyDemoRequestSchema,
  schoolDemoRequestSchema,
} from './src/lib/schemas/demoRequests';

const teacherLoginAttempts = new Map<string, { count: number; resetAt: number }>();
const demoRequestAttempts = new Map<string, { count: number; resetAt: number }>();

function buildTeacherSyntheticEmail(teacherCode: string): string {
  const clean = teacherCode.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `${clean}@teachers.eduquench.local`;
}

function deriveTeacherAuthPassword(passcode: string): string {
  const normalized = passcode.trim().toUpperCase().replace(/\s+/g, '');
  const pepper =
    process.env.TEACHER_AUTH_PEPPER ||
    process.env.STUDENT_AUTH_PEPPER ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    '';
  if (pepper) {
    return `EQT-${crypto.createHmac('sha256', pepper).update(normalized).digest('hex').slice(0, 28)}`;
  }
  return `EQT-PIN-${normalized}-KE`;
}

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

  // ---------------------------------------------------------------------
  // Parent-First Student Provisioning, Course Payment & Student Code Login
  // ---------------------------------------------------------------------
  const studentLoginAttempts = new Map<string, { count: number; resetAt: number }>();

  function getServerSupabaseConfig() {
    const url =
      process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey =
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    return { url, anonKey, serviceKey };
  }

  function deriveStudentAuthPassword(admissionNo: string): string {
    const normalized = admissionNo.trim().toUpperCase();
    const pepper = process.env.STUDENT_AUTH_PEPPER || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
    if (pepper) {
      return `EQ-${crypto.createHmac('sha256', pepper).update(normalized).digest('hex').slice(0, 28)}`;
    }
    return `EQ-ADM-${normalized}-KE`;
  }

  function createServiceRoleSupabase() {
    const { url, serviceKey } = getServerSupabaseConfig();
    if (!url || !serviceKey) return null;
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  app.post('/api/parent/enroll-student', async (req, res) => {
    try {
      const parsed = enrollChildSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          message: parsed.error.issues[0]?.message || 'Invalid student enrollment details.',
        });
        return;
      }

      const admin = createServiceRoleSupabase();
      if (!admin) {
        res.status(503).json({
          ok: false,
          code: 'service_role_missing',
          message:
            'Server-side student account provisioning requires SUPABASE_SERVICE_ROLE_KEY in server environment variables.',
        });
        return;
      }

      const ctx = await createAuthenticatedSupabase(req, res);
      if (!ctx) return;
      const { user } = ctx;

      // Verify caller holds parent/admin role in target org
      const { data: memberships, error: memErr } = await admin
        .from('memberships')
        .select('org_id, role')
        .eq('user_id', user.id);
      if (memErr) {
        res.status(502).json({ ok: false, message: memErr.message });
        return;
      }
      const allowed = (memberships || []).some(
        (m: { org_id: string; role: string }) =>
          (m.role === 'parent' && m.org_id === parsed.data.orgId) ||
          (m.role === 'school_admin' && m.org_id === parsed.data.orgId) ||
          m.role === 'system_admin'
      );
      if (!allowed) {
        res.status(403).json({
          ok: false,
          message: 'Only a verified parent or school admin for this school can enroll students.',
        });
        return;
      }

      // Generate unique student invitation code (username)
      let inviteCode = generateStudentInviteCode('EQ');
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const { data: existing } = await admin
          .from('profiles')
          .select('id')
          .eq('student_invite_code', inviteCode)
          .maybeSingle();
        if (!existing) break;
        inviteCode = generateStudentInviteCode('EQ');
      }

      const syntheticEmail = buildStudentSyntheticEmail(inviteCode);
      const authPassword = deriveStudentAuthPassword(parsed.data.admissionNo);

      // 1. Create Supabase Auth user FIRST (never create DB rows if Auth fails)
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email: syntheticEmail,
        password: authPassword,
        email_confirm: true,
        user_metadata: {
          full_name: parsed.data.fullName,
          admission_no: parsed.data.admissionNo,
          student_invite_code: inviteCode,
          class_level: parsed.data.classLevel,
        },
      });
      if (createErr || !created.user) {
        res.status(502).json({
          ok: false,
          message: createErr?.message || 'Unable to create student Auth account.',
        });
        return;
      }

      const studentId = created.user.id;
      const nowIso = new Date().toISOString();

      // Fetch parent contact info for guardian record
      const { data: parentProfile } = await admin
        .from('profiles')
        .select('full_name, phone')
        .eq('id', user.id)
        .maybeSingle();

      // 2. Upsert student profile
      const { error: profErr } = await admin.from('profiles').upsert(
        {
          id: studentId,
          full_name: parsed.data.fullName,
          email: syntheticEmail,
          phone: parentProfile?.phone || null,
          admission_no: parsed.data.admissionNo,
          student_invite_code: inviteCode,
          class_level: parsed.data.classLevel,
          created_by_parent_id: user.id,
          is_minor: true,
          guardian_name: parentProfile?.full_name || null,
          guardian_phone: parentProfile?.phone || null,
          guardian_consent_at: nowIso,
          approved: true,
        },
        { onConflict: 'id' }
      );
      if (profErr) {
        await admin.auth.admin.deleteUser(studentId).catch(() => {});
        res.status(502).json({ ok: false, message: profErr.message });
        return;
      }

      // 3. Assign authoritative student membership
      const { error: memberErr } = await admin.from('memberships').upsert(
        {
          org_id: parsed.data.orgId,
          user_id: studentId,
          role: 'student',
        },
        { onConflict: 'org_id,user_id,role' }
      );
      if (memberErr) {
        await admin.auth.admin.deleteUser(studentId).catch(() => {});
        res.status(502).json({ ok: false, message: memberErr.message });
        return;
      }

      // 4. Link parent <-> student authoritatively
      const { error: linkErr } = await admin.from('guardian_student_links').upsert(
        {
          org_id: parsed.data.orgId,
          parent_id: user.id,
          student_id: studentId,
          relationship: 'parent',
          consent_verified_at: nowIso,
        },
        { onConflict: 'parent_id,student_id' }
      );
      if (linkErr) {
        await admin.auth.admin.deleteUser(studentId).catch(() => {});
        res.status(502).json({ ok: false, message: linkErr.message });
        return;
      }

      // 5. Return ONLY courses/lessons strictly matching this student's registered class/stream
      let schoolClasses: Array<Record<string, unknown>> = [];
      {
        const withAcademic = await admin
          .from('classes')
          .select('id, title, academic_level, cohort, period_name, schedule_summary, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes')
          .eq('org_id', parsed.data.orgId);
        if (withAcademic.error && /academic_level|column/i.test(withAcademic.error.message || '')) {
          const fallback = await admin
            .from('classes')
            .select('id, title, cohort, period_name, schedule_summary, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes')
            .eq('org_id', parsed.data.orgId);
          schoolClasses = (fallback.data || []) as Array<Record<string, unknown>>;
        } else {
          schoolClasses = (withAcademic.data || []) as Array<Record<string, unknown>>;
        }
      }

      const normLabel = (v: unknown) => String(v || '').trim().toLowerCase().replace(/[\s\-–—_]+/g, ' ');
      const targetLevel = normLabel(parsed.data.classLevel);
      const streamStartRe =
        /^(?:stream\s+[a-z0-9]+|east|west|north|south|central|upper|lower|red|blue|green|yellow|white|alpha|beta|gamma)(?:\b|$)/i;
      const explicitClassTokenRe =
        /\b(?:grade|form|class|year)\s*\d+(?:\s+(?:stream\s+[a-z0-9]+|east|west|north|south|central|upper|lower|red|blue|green|yellow|white|alpha|beta|gamma))?\b/gi;
      const baseLevel = targetLevel
        .replace(/\s+(?:stream\s+[a-z0-9]+|east|west|north|south|central|upper|lower|red|blue|green|yellow|white|alpha|beta|gamma|[a-f])$/i, '')
        .trim();
      const targetRe = targetLevel
        ? new RegExp(`(?:^|[^a-z0-9])${targetLevel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`, 'i')
        : null;

      const matchingClasses = schoolClasses.filter((c: Record<string, unknown>) => {
        if (!targetLevel) return false;
        const titleNorm = normLabel(c.title);
        const titleTokens = titleNorm.match(explicitClassTokenRe);
        if (titleTokens && titleTokens.length > 0 && !titleTokens.every((t) => normLabel(t) === targetLevel)) {
          return false;
        }
        const academic = normLabel(c.academic_level);
        if (academic) return academic === targetLevel;
        const cohort = normLabel(c.cohort);
        if (cohort) return cohort === targetLevel;
        if (!titleNorm || !targetRe || !targetRe.test(titleNorm)) return false;
        if (baseLevel === targetLevel) {
          const afterTarget = titleNorm.slice(titleNorm.indexOf(targetLevel) + targetLevel.length).trim();
          if (streamStartRe.test(afterTarget)) return false;
        }
        return true;
      });

      // Seed unpaid enrollment rows for strictly matched class lessons only
      for (const cls of matchingClasses) {
        await admin.from('enrollments').upsert(
          {
            org_id: parsed.data.orgId,
            class_id: String(cls.id),
            student_id: studentId,
            class_level: parsed.data.classLevel,
            enrolled_by_parent_id: user.id,
            status: 'approved',
            entitlement_status: 'unpaid',
          },
          { onConflict: 'class_id,student_id' }
        );
      }

      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        ok: true,
        student: {
          id: studentId,
          fullName: parsed.data.fullName,
          admissionNo: parsed.data.admissionNo,
          classLevel: parsed.data.classLevel,
          orgId: parsed.data.orgId,
          inviteCode,
        },
        availableClassIds: matchingClasses.map((c: Record<string, unknown>) => String(c.id)),
        message: 'Student account created. Share the invitation code username and admission number password.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to enroll student.';
      res.status(500).json({
        ok: false,
        message: /student_invite_code|guardian_student_links|created_by_parent_id|class_level|schema cache/i.test(msg)
          ? 'Database migration required: run supabase/migrations/20261229_parent_student_enrollment_flow.sql in your Supabase SQL Editor, then try again.'
          : msg,
      });
    }
  });

  app.post('/api/parent/pay-courses', async (req, res) => {
    try {
      const parsed = parentCoursePaymentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          message: parsed.error.issues[0]?.message || 'Invalid course payment details.',
        });
        return;
      }

      const admin = createServiceRoleSupabase();
      if (!admin) {
        res.status(503).json({
          ok: false,
          code: 'service_role_missing',
          message: 'Server payment processing requires SUPABASE_SERVICE_ROLE_KEY.',
        });
        return;
      }

      const ctx = await createAuthenticatedSupabase(req, res);
      if (!ctx) return;
      const { user } = ctx;

      // Verify caller is linked parent via guardian_student_links OR profiles.created_by_parent_id
      const { data: link, error: linkErr } = await admin
        .from('guardian_student_links')
        .select('org_id, student_id')
        .eq('parent_id', user.id)
        .eq('student_id', parsed.data.studentId)
        .maybeSingle();

      if (linkErr && !/does not exist|schema cache/i.test(linkErr.message || '')) {
        res.status(502).json({ ok: false, message: linkErr.message });
        return;
      }

      let orgId = link?.org_id ? String(link.org_id) : '';
      const [{ data: callerProfile }, { data: studentProfile }] = await Promise.all([
        admin.from('profiles').select('id, full_name').eq('id', user.id).maybeSingle(),
        admin
          .from('profiles')
          .select('id, full_name, admission_no, class_level, created_by_parent_id')
          .eq('id', parsed.data.studentId)
          .maybeSingle(),
      ]);

      if (!link) {
        if (studentProfile?.created_by_parent_id === user.id) {
          const { data: stuMem } = await admin
            .from('memberships')
            .select('org_id')
            .eq('user_id', parsed.data.studentId)
            .limit(1)
            .maybeSingle();
          orgId = stuMem?.org_id ? String(stuMem.org_id) : '';
        }
        if (!orgId) {
          res.status(403).json({
            ok: false,
            message: 'You are not linked as the parent/guardian for this student.',
          });
          return;
        }
      }

      // Fetch authoritative prices server-side (never trust client-submitted totals)
      const { data: classes, error: clsErr } = await admin
        .from('classes')
        .select('id, org_id, title, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes')
        .eq('org_id', orgId)
        .in('id', parsed.data.classIds);

      if (clsErr || !classes || classes.length === 0) {
        res.status(400).json({
          ok: false,
          message: clsErr ? clsErr.message : 'No valid school courses matched your selection.',
        });
        return;
      }

      const { data: org } = await admin
        .from('organizations')
        .select('commission_pct')
        .eq('id', orgId)
        .maybeSingle();
      const commissionPct = Number(org?.commission_pct ?? 4.5);
      const payerName = String(callerProfile?.full_name || user.email || 'Parent');
      const studentName = String(studentProfile?.full_name || 'Student');
      const admissionNo = String(studentProfile?.admission_no || '');
      const classLevel = studentProfile?.class_level ? String(studentProfile.class_level) : null;

      const priceForPlan = (cls: Record<string, unknown>) => {
        if (parsed.data.planType === 'per_session') return Number(cls.fee_per_session_kes || 0);
        if (parsed.data.planType === 'monthly') return Number(cls.fee_monthly_kes || 0);
        if (parsed.data.planType === 'installment') return Number(cls.fee_installment_kes || 0);
        return Number(cls.fee_full_kes || 0);
      };

      const totalAmount = classes.reduce((sum, c) => sum + priceForPlan(c), 0);
      const baseReceipt = `UB${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const nowIso = new Date().toISOString();
      const results: Array<Record<string, unknown>> = [];

      const { error: intentErr } = await admin.from('payment_intents').insert({
        org_id: orgId,
        payer_id: user.id,
        student_id: parsed.data.studentId,
        class_ids: classes.map((c) => String(c.id)),
        plan_type: parsed.data.planType,
        amount_kes: totalAmount,
        payer_phone: parsed.data.phone,
        mpesa_receipt: baseReceipt,
        status: 'confirmed',
        confirmed_at: nowIso,
      });
      if (intentErr && intentErr.code !== 'PGRST205') {
        console.warn('[pay-courses] payment_intents warning:', intentErr.message);
      }

      for (let i = 0; i < classes.length; i += 1) {
        const cls = classes[i];
        const classTitle = String(cls.title || 'Class');
        const amt = priceForPlan(cls);
        const receipt = classes.length === 1 ? baseReceipt : `${baseReceipt}-${i + 1}`;
        const accessCode = `EQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const accessHash = crypto
          .createHash('sha256')
          .update(`${receipt}:${cls.id}`)
          .digest('hex')
          .slice(0, 12);
        const accessLink = `https://eduquench.app/join/${accessHash}`;
        const commission = Math.round(amt * (commissionPct / 100));
        const share = amt - commission;
        const isPartial = amt < Number(cls.fee_full_kes || 0) && parsed.data.planType !== 'per_session';
        const expiresAt = isPartial
          ? new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString()
          : null;

        const basePayInsert = {
          org_id: orgId,
          class_id: cls.id,
          payer_id: user.id,
          payer_phone: parsed.data.phone,
          student_id: parsed.data.studentId,
          paid_for_other: true,
          plan_type: parsed.data.planType,
          amount_kes: amt,
          commission_kes: commission,
          school_share_kes: share,
          mpesa_receipt: receipt,
          status: 'confirmed',
          access_code: accessCode,
          expires_at: expiresAt,
        };
        let payInsert = await admin
          .from('payments')
          .insert({
            ...basePayInsert,
            class_title: classTitle,
            payer_name: payerName,
            student_name: studentName,
            access_link: accessLink,
          })
          .select('id')
          .single();
        if (
          payInsert.error &&
          (payInsert.error.code === '42703' || /class_title|payer_name|student_name|access_link/i.test(payInsert.error.message || ''))
        ) {
          payInsert = await admin.from('payments').insert(basePayInsert).select('id').single();
        }
        if (payInsert.error || !payInsert.data?.id) {
          res.status(502).json({
            ok: false,
            message: `Payment could not be saved: ${payInsert.error?.message || 'Database error'}`,
          });
          return;
        }

        const baseEnrUpsert = {
          org_id: orgId,
          class_id: cls.id,
          student_id: parsed.data.studentId,
          status: 'approved',
          entitlement_status: isPartial ? 'partial' : 'paid',
          entitlement_expires_at: expiresAt,
        };
        let enrUpsert = await admin
          .from('enrollments')
          .upsert(
            {
              ...baseEnrUpsert,
              student_name: studentName,
              admission_no: admissionNo,
              class_level: classLevel,
              enrolled_by_parent_id: user.id,
              access_code: accessCode,
            },
            { onConflict: 'class_id,student_id' }
          )
          .select('id')
          .single();
        if (
          enrUpsert.error &&
          (enrUpsert.error.code === '42703' || /student_name|admission_no|class_level|enrolled_by_parent_id|access_code/i.test(enrUpsert.error.message || ''))
        ) {
          enrUpsert = await admin
            .from('enrollments')
            .upsert(baseEnrUpsert, { onConflict: 'class_id,student_id' })
            .select('id')
            .single();
        }
        if (enrUpsert.error || !enrUpsert.data?.id) {
          res.status(502).json({
            ok: false,
            message: `Payment recorded (${receipt}), but unlocking lesson failed: ${enrUpsert.error?.message || 'Database error'}`,
          });
          return;
        }

        const { error: entErr } = await admin.from('entitlements').upsert(
          {
            org_id: orgId,
            student_id: parsed.data.studentId,
            class_id: cls.id,
            payment_id: payInsert.data.id,
            status: isPartial ? 'partial' : 'active',
            expires_at: expiresAt,
          },
          { onConflict: 'student_id,class_id' }
        );
        if (entErr && entErr.code !== 'PGRST205') {
          console.warn('[pay-courses] entitlements warning:', entErr.message);
        }

        results.push({
          id: String(payInsert.data.id),
          enrollmentId: String(enrUpsert.data.id),
          orgId,
          classId: String(cls.id),
          classTitle,
          studentId: parsed.data.studentId,
          studentName,
          admissionNo,
          payerName,
          payerPhone: parsed.data.phone,
          paidForOther: true,
          planType: parsed.data.planType,
          receipt,
          accessCode,
          accessLink,
          amountKES: amt,
          commissionKES: commission,
          schoolShareKES: share,
          isPartial,
          expiresAt,
          createdAt: nowIso,
        });
      }

      const { error: ntfErr } = await admin.from('notifications').insert([
        {
          org_id: orgId,
          user_id: parsed.data.studentId,
          title: 'Lessons unlocked!',
          body: `${payerName} paid M-Pesa receipt ${baseReceipt}. ${classes.length} lesson(s) are now unlocked for you.`,
          channel: 'in_app',
          category: 'payments',
          critical: true,
          is_read: false,
        },
        {
          org_id: orgId,
          user_id: user.id,
          title: 'Payment confirmed',
          body: `Receipt ${baseReceipt} · ${studentName} now has access to ${classes.length} lesson(s).`,
          channel: 'in_app',
          category: 'payments',
          critical: false,
          is_read: false,
        },
      ]);
      if (ntfErr && ntfErr.code !== 'PGRST205') {
        console.warn('[pay-courses] notifications warning:', ntfErr.message);
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        totalAmountKES: totalAmount,
        receipt: baseReceipt,
        items: results,
        message: `M-Pesa payment confirmed (${baseReceipt}). Unlocked ${classes.length} lesson(s) for ${studentName}.`,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to process course payment.',
      });
    }
  });

  app.post('/api/payments/pay-course', async (req, res) => {
    try {
      const schema = z.object({
        classId: z.string().trim().min(1).max(120),
        studentId: z.string().trim().max(120).optional(),
        planType: z.enum(['full_course', 'per_session', 'monthly', 'installment']).default('full_course'),
        phone: z
          .string()
          .trim()
          .transform((raw) => {
            const digits = raw.replace(/[^\d+]/g, '');
            if (digits.startsWith('+254')) return digits;
            if (digits.startsWith('254')) return `+${digits}`;
            if (digits.startsWith('0')) return `+254${digits.slice(1)}`;
            if (digits.startsWith('7') || digits.startsWith('1')) return `+254${digits}`;
            return digits;
          })
          .refine((val) => /^\+254[17]\d{8}$/.test(val), {
            message: 'Enter a valid Kenyan M-Pesa number (e.g. +254712345678).',
          }),
        beneficiaryName: z.string().trim().max(120).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          message: parsed.error.issues[0]?.message || 'Invalid payment details.',
        });
        return;
      }
      const admin = createServiceRoleSupabase();
      if (!admin) {
        res.status(503).json({
          ok: false,
          code: 'service_role_missing',
          message: 'Server payment processing requires SUPABASE_SERVICE_ROLE_KEY.',
        });
        return;
      }
      const ctx = await createAuthenticatedSupabase(req, res);
      if (!ctx) return;
      const { user } = ctx;
      const targetStudentId = parsed.data.studentId || user.id;
      const isSelfPayment = targetStudentId === user.id;

      const { data: cls, error: clsErr } = await admin
        .from('classes')
        .select('id, org_id, title, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes')
        .eq('id', parsed.data.classId)
        .maybeSingle();
      if (clsErr || !cls) {
        res.status(404).json({ ok: false, message: clsErr?.message || 'Class not found.' });
        return;
      }

      const orgId = String(cls.org_id);
      const [{ data: callerProfile }, { data: studentProfile }] = await Promise.all([
        admin.from('profiles').select('id, full_name').eq('id', user.id).maybeSingle(),
        admin
          .from('profiles')
          .select('id, full_name, admission_no, class_level, created_by_parent_id')
          .eq('id', targetStudentId)
          .maybeSingle(),
      ]);

      if (!isSelfPayment) {
        const { data: memberships } = await admin
          .from('memberships')
          .select('org_id, role')
          .eq('user_id', user.id);
        const isOrgAdmin = (memberships || []).some(
          (m) =>
            m.role === 'system_admin' ||
            (String(m.org_id) === orgId && m.role === 'school_admin')
        );
        if (!isOrgAdmin) {
          const { data: link } = await admin
            .from('guardian_student_links')
            .select('parent_id')
            .eq('parent_id', user.id)
            .eq('student_id', targetStudentId)
            .maybeSingle();
          if (!link && studentProfile?.created_by_parent_id !== user.id) {
            res.status(403).json({ ok: false, message: 'You are not authorized to pay for this student.' });
            return;
          }
        }
      }

      const { data: existingEnr } = await admin
        .from('enrollments')
        .select('status')
        .eq('class_id', cls.id)
        .eq('student_id', targetStudentId)
        .maybeSingle();
      if (existingEnr && existingEnr.status !== 'approved') {
        res.status(409).json({
          ok: false,
          message:
            existingEnr.status === 'pending'
              ? 'Enrollment is awaiting teacher approval before payment.'
              : 'Enrollment request was rejected. Contact your teacher.',
        });
        return;
      }

      const { data: org } = await admin
        .from('organizations')
        .select('commission_pct')
        .eq('id', orgId)
        .maybeSingle();
      const commissionPct = Number(org?.commission_pct ?? 4.5);
      const amountKES =
        parsed.data.planType === 'per_session'
          ? Number(cls.fee_per_session_kes || 0)
          : parsed.data.planType === 'monthly'
            ? Number(cls.fee_monthly_kes || 0)
            : parsed.data.planType === 'installment'
              ? Number(cls.fee_installment_kes || 0)
              : Number(cls.fee_full_kes || 0);
      const commissionKES = Math.round(amountKES * (commissionPct / 100));
      const schoolShareKES = amountKES - commissionKES;
      const isPartial = amountKES < Number(cls.fee_full_kes || 0) && parsed.data.planType !== 'per_session';
      const expiresAt = isPartial
        ? new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString()
        : null;
      const receipt = `UB${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const accessCode = `EQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const accessHash = crypto.createHash('sha256').update(`${receipt}:${cls.id}`).digest('hex').slice(0, 12);
      const accessLink = `https://eduquench.app/join/${accessHash}`;
      const nowIso = new Date().toISOString();
      const payerName = String(callerProfile?.full_name || user.email || (isSelfPayment ? 'Student' : 'Parent'));
      const studentName = String(parsed.data.beneficiaryName?.trim() || studentProfile?.full_name || 'Student');
      const admissionNo = String(studentProfile?.admission_no || '');
      const classLevel = studentProfile?.class_level ? String(studentProfile.class_level) : null;
      const classTitle = String(cls.title || 'Class');
      const paidForOther = !isSelfPayment || Boolean(parsed.data.beneficiaryName?.trim());

      const basePayInsert = {
        org_id: orgId,
        class_id: cls.id,
        payer_id: user.id,
        payer_phone: parsed.data.phone,
        student_id: targetStudentId,
        paid_for_other: paidForOther,
        plan_type: parsed.data.planType,
        amount_kes: amountKES,
        commission_kes: commissionKES,
        school_share_kes: schoolShareKES,
        mpesa_receipt: receipt,
        status: 'confirmed',
        access_code: accessCode,
        expires_at: expiresAt,
      };
      let payInsert = await admin
        .from('payments')
        .insert({
          ...basePayInsert,
          class_title: classTitle,
          payer_name: payerName,
          student_name: studentName,
          access_link: accessLink,
        })
        .select('id')
        .single();
      if (
        payInsert.error &&
        (payInsert.error.code === '42703' || /class_title|payer_name|student_name|access_link/i.test(payInsert.error.message || ''))
      ) {
        payInsert = await admin.from('payments').insert(basePayInsert).select('id').single();
      }
      if (payInsert.error || !payInsert.data?.id) {
        res.status(502).json({
          ok: false,
          message: `Payment could not be saved: ${payInsert.error?.message || 'Database error'}`,
        });
        return;
      }

      const baseEnrUpsert = {
        org_id: orgId,
        class_id: cls.id,
        student_id: targetStudentId,
        status: 'approved',
        entitlement_status: isPartial ? 'partial' : 'paid',
        entitlement_expires_at: expiresAt,
      };
      let enrUpsert = await admin
        .from('enrollments')
        .upsert(
          {
            ...baseEnrUpsert,
            student_name: studentName,
            admission_no: admissionNo,
            class_level: classLevel,
            ...(isSelfPayment ? {} : { enrolled_by_parent_id: user.id }),
            access_code: accessCode,
          },
          { onConflict: 'class_id,student_id' }
        )
        .select('id')
        .single();
      if (
        enrUpsert.error &&
        (enrUpsert.error.code === '42703' || /student_name|admission_no|class_level|enrolled_by_parent_id|access_code/i.test(enrUpsert.error.message || ''))
      ) {
        enrUpsert = await admin
          .from('enrollments')
          .upsert(baseEnrUpsert, { onConflict: 'class_id,student_id' })
          .select('id')
          .single();
      }
      if (enrUpsert.error || !enrUpsert.data?.id) {
        res.status(502).json({
          ok: false,
          message: `Payment recorded (${receipt}), but unlocking lesson failed: ${enrUpsert.error?.message || 'Database error'}`,
        });
        return;
      }

      const { error: entErr } = await admin.from('entitlements').upsert(
        {
          org_id: orgId,
          student_id: targetStudentId,
          class_id: cls.id,
          payment_id: payInsert.data.id,
          status: isPartial ? 'partial' : 'active',
          expires_at: expiresAt,
        },
        { onConflict: 'student_id,class_id' }
      );
      if (entErr && entErr.code !== 'PGRST205') {
        console.warn('[pay-course] entitlements warning:', entErr.message);
      }

      const { data: guardianLinks } = await admin
        .from('guardian_student_links')
        .select('parent_id')
        .eq('student_id', targetStudentId);
      const recipientParents = new Set<string>(
        (guardianLinks || []).map((g) => String(g.parent_id)).filter(Boolean)
      );
      if (studentProfile?.created_by_parent_id) {
        recipientParents.add(String(studentProfile.created_by_parent_id));
      }
      const notifications: Array<Record<string, unknown>> = [
        {
          org_id: orgId,
          user_id: targetStudentId,
          title: 'Lesson unlocked!',
          body: `Receipt ${receipt} · ${classTitle} is now unlocked. Access code: ${accessCode}.`,
          channel: 'in_app',
          category: 'payments',
          critical: true,
          is_read: false,
        },
      ];
      for (const parentId of recipientParents) {
        notifications.push({
          org_id: orgId,
          user_id: parentId,
          title: 'Lesson paid',
          body: `${payerName} paid M-Pesa receipt ${receipt} for ${studentName} (${classTitle}). Lesson is now unlocked.`,
          channel: 'in_app',
          category: 'payments',
          critical: true,
          is_read: false,
        });
      }
      const { error: ntfErr } = await admin.from('notifications').insert(notifications);
      if (ntfErr && ntfErr.code !== 'PGRST205') {
        console.warn('[pay-course] notifications warning:', ntfErr.message);
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        receipt,
        accessCode,
        payment: {
          id: String(payInsert.data.id),
          enrollmentId: String(enrUpsert.data.id),
          orgId,
          classId: String(cls.id),
          classTitle,
          studentId: targetStudentId,
          studentName,
          admissionNo,
          payerName,
          payerPhone: parsed.data.phone,
          paidForOther,
          planType: parsed.data.planType,
          receipt,
          accessCode,
          accessLink,
          amountKES,
          commissionKES,
          schoolShareKES,
          isPartial,
          expiresAt,
          createdAt: nowIso,
        },
        message: `M-Pesa payment confirmed (${receipt}). ${classTitle} is unlocked!`,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to process course payment.',
      });
    }
  });

  app.post('/api/auth/student-login', async (req, res) => {
    try {
      const parsed = studentCodeLoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          message: parsed.error.issues[0]?.message || 'Enter your invitation code and admission number.',
        });
        return;
      }

      const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
      const rateKey = `${clientIp}:${parsed.data.inviteCode}`;
      const now = Date.now();
      const bucket = studentLoginAttempts.get(rateKey);
      if (bucket && bucket.resetAt > now && bucket.count >= 8) {
        res.status(429).json({
          ok: false,
          message: 'Too many sign-in attempts. Please wait a minute and try again.',
        });
        return;
      }
      if (!bucket || bucket.resetAt <= now) {
        studentLoginAttempts.set(rateKey, { count: 1, resetAt: now + 60_000 });
      } else {
        bucket.count += 1;
      }

      const { url, anonKey } = getServerSupabaseConfig();
      if (!url || !anonKey) {
        res.status(503).json({
          ok: false,
          code: 'supabase_unconfigured',
          message: 'Supabase Auth environment variables are not configured on the server.',
        });
        return;
      }

      const anonClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const syntheticEmail = buildStudentSyntheticEmail(parsed.data.inviteCode);
      const derivedPassword = deriveStudentAuthPassword(parsed.data.admissionNo);

      const { data, error } = await anonClient.auth.signInWithPassword({
        email: syntheticEmail,
        password: derivedPassword,
      });

      if (error || !data.session || !data.user) {
        res.status(401).json({
          ok: false,
          message: 'Invalid invitation code or admission number. Check the login details from your parent.',
        });
        return;
      }

      studentLoginAttempts.delete(rateKey);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        user: {
          id: data.user.id,
          email: data.user.email,
        },
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Student sign-in failed.',
      });
    }
  });

  app.post('/api/admin/create-teacher', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = createTeacherSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          message: parsed.error.issues[0]?.message || 'Invalid teacher details.',
        });
        return;
      }

      const { url, anonKey, serviceKey } = getServerSupabaseConfig();
      if (!url || !serviceKey || !anonKey) {
        res.status(503).json({
          ok: false,
          code: 'service_role_missing',
          message: 'Server teacher creation requires SUPABASE_SERVICE_ROLE_KEY.',
        });
        return;
      }

      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ ok: false, message: 'Missing authentication token. Sign in again.' });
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

      const { data: memberships, error: memErr } = await admin
        .from('memberships')
        .select('org_id, role')
        .eq('user_id', caller.id)
        .in('role', ['school_admin', 'system_admin']);

      if (memErr) {
        res.status(502).json({ ok: false, message: memErr.message });
        return;
      }
      const requestedOrgId =
        typeof req.body?.orgId === 'string' && /^[0-9a-f-]{36}$/i.test(req.body.orgId)
          ? req.body.orgId
          : undefined;
      const isSystemAdmin = (memberships || []).some((m) => m.role === 'system_admin');
      const matchedMembership = requestedOrgId
        ? (memberships || []).find((m) => String(m.org_id) === requestedOrgId)
        : undefined;
      const adminMembership = matchedMembership || (memberships || [])[0];
      if (!adminMembership) {
        res.status(403).json({
          ok: false,
          message: 'Only an approved School Admin or System Admin can create teacher accounts.',
        });
        return;
      }

      const orgId =
        isSystemAdmin && requestedOrgId ? requestedOrgId : String(adminMembership.org_id);
      if (!isSystemAdmin && adminMembership.role === 'school_admin') {
        const { data: orgRow } = await admin
          .from('organizations')
          .select('status')
          .eq('id', orgId)
          .maybeSingle();
        if (orgRow && orgRow.status !== 'approved') {
          res.status(403).json({
            ok: false,
            message: 'Your school account must be approved before creating teacher accounts.',
          });
          return;
        }
      }

      const effectivePasscode =
        parsed.data.passcode?.trim() || parsed.data.phone.replace(/\D/g, '').slice(-6);
      const derivedPassword = deriveTeacherAuthPassword(effectivePasscode);

      let teacherCode = generateTeacherLoginCode();
      let createdUserId = '';
      let syntheticEmail = buildTeacherSyntheticEmail(teacherCode);

      let lastCreateErrMessage = '';
      for (let attempt = 0; attempt < 5; attempt += 1) {
        syntheticEmail = buildTeacherSyntheticEmail(teacherCode);
        const { data: created, error: createErr } = await admin.auth.admin.createUser({
          email: syntheticEmail,
          password: derivedPassword,
          email_confirm: true,
          user_metadata: {
            full_name: parsed.data.fullName,
            phone: parsed.data.phone,
            teacher_login_code: teacherCode,
            teacher_subject: parsed.data.subject || undefined,
            role_hint: 'teacher',
          },
        });
        if (!createErr && created.user) {
          createdUserId = created.user.id;
          break;
        }
        lastCreateErrMessage = createErr?.message || '';
        const isDuplicate = /already|exists|registered|duplicate/i.test(lastCreateErrMessage);
        if (!isDuplicate) {
          break;
        }
        teacherCode = generateTeacherLoginCode();
      }

      if (!createdUserId) {
        res.status(502).json({
          ok: false,
          message: lastCreateErrMessage
            ? `Could not create teacher login: ${lastCreateErrMessage}`
            : 'Could not generate a unique teacher login account. Please try again.',
        });
        return;
      }

      const contactEmail = parsed.data.email?.trim().toLowerCase() || syntheticEmail;
      const { error: profErr } = await admin.from('profiles').upsert(
        {
          id: createdUserId,
          full_name: parsed.data.fullName,
          email: contactEmail,
          phone: parsed.data.phone,
          teacher_login_code: teacherCode,
          teacher_subject: parsed.data.subject?.trim() || null,
          created_by_admin_id: caller.id,
          is_minor: false,
          approved: true,
        },
        { onConflict: 'id' }
      );
      if (profErr) {
        await admin.auth.admin.deleteUser(createdUserId);
        res.status(502).json({ ok: false, message: profErr.message });
        return;
      }

      const { error: roleErr } = await admin.from('memberships').upsert(
        {
          user_id: createdUserId,
          org_id: orgId,
          role: 'teacher',
        },
        { onConflict: 'user_id,org_id,role' }
      );
      if (roleErr) {
        await admin.auth.admin.deleteUser(createdUserId);
        res.status(502).json({ ok: false, message: roleErr.message });
        return;
      }

      res.json({
        ok: true,
        teacher: {
          id: createdUserId,
          orgId,
          fullName: parsed.data.fullName,
          email: contactEmail,
          phone: parsed.data.phone,
          subject: parsed.data.subject?.trim() || '',
          teacherLoginCode: teacherCode,
          passcode: effectivePasscode,
        },
        message: `Teacher ${parsed.data.fullName} created with login code ${teacherCode}.`,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Unable to create teacher account.',
      });
    }
  });

  app.post('/api/admin/update-teacher', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const schema = z.object({
        teacherId: z.string().uuid('Invalid teacher ID.'),
        orgId: z.string().uuid('Invalid organization ID.'),
        fullName: z.string().trim().min(2, 'Enter the teacher’s full name.').max(100),
        phone: z
          .string()
          .trim()
          .transform(normalizeKenyanPhone)
          .refine((val) => /^\+254[17]\d{8}$/.test(val), {
            message: 'Enter a valid Kenyan phone number (e.g. +254712345678 or 0712345678).',
          }),
        email: z.string().trim().email('Enter a valid email address.').max(120).optional().or(z.literal('')),
        subject: z.string().trim().max(80).optional().or(z.literal('')),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, message: parsed.error.issues[0]?.message || 'Invalid teacher details.' });
        return;
      }
      const { url, anonKey, serviceKey } = getServerSupabaseConfig();
      if (!url || !anonKey || !serviceKey) {
        res.status(503).json({ ok: false, code: 'service_role_missing', message: 'Server teacher updates require SUPABASE_SERVICE_ROLE_KEY.' });
        return;
      }
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ ok: false, message: 'Missing authentication token.' });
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
      const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data: callerMem } = await admin
        .from('memberships')
        .select('org_id, role')
        .eq('user_id', userData.user.id)
        .in('role', ['school_admin', 'system_admin']);
      const allowed = (callerMem || []).some(
        (m) => m.role === 'system_admin' || (m.role === 'school_admin' && String(m.org_id) === parsed.data.orgId)
      );
      if (!allowed) {
        res.status(403).json({ ok: false, message: 'Only a School Admin for this school can edit teachers.' });
        return;
      }
      const { data: targetMem } = await admin
        .from('memberships')
        .select('user_id')
        .eq('user_id', parsed.data.teacherId)
        .eq('org_id', parsed.data.orgId)
        .eq('role', 'teacher')
        .maybeSingle();
      if (!targetMem) {
        res.status(404).json({ ok: false, message: 'Teacher not found in this school.' });
        return;
      }
      const basePatch: Record<string, unknown> = {
        full_name: parsed.data.fullName,
        phone: parsed.data.phone,
      };
      if (parsed.data.email !== undefined) basePatch.email = parsed.data.email || null;
      let { error: updErr } = await admin
        .from('profiles')
        .update({ ...basePatch, teacher_subject: parsed.data.subject || null })
        .eq('id', parsed.data.teacherId);
      if (updErr && (updErr.code === '42703' || /teacher_subject/i.test(updErr.message || ''))) {
        const retry = await admin.from('profiles').update(basePatch).eq('id', parsed.data.teacherId);
        updErr = retry.error;
      }
      if (updErr) {
        res.status(502).json({ ok: false, message: updErr.message });
        return;
      }
      res.json({
        ok: true,
        teacher: {
          id: parsed.data.teacherId,
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          email: parsed.data.email || '',
          subject: parsed.data.subject || '',
        },
        message: `Updated teacher “${parsed.data.fullName}”.`,
      });
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to update teacher.' });
    }
  });

  app.post('/api/admin/delete-teacher', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const schema = z.object({
        teacherId: z.string().uuid('Invalid teacher ID.'),
        orgId: z.string().uuid('Invalid organization ID.'),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, message: parsed.error.issues[0]?.message || 'Invalid teacher request.' });
        return;
      }
      const { url, anonKey, serviceKey } = getServerSupabaseConfig();
      if (!url || !anonKey || !serviceKey) {
        res.status(503).json({ ok: false, code: 'service_role_missing', message: 'Server teacher deletion requires SUPABASE_SERVICE_ROLE_KEY.' });
        return;
      }
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ ok: false, message: 'Missing authentication token.' });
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
      if (parsed.data.teacherId === userData.user.id) {
        res.status(400).json({ ok: false, message: 'You cannot delete your own account.' });
        return;
      }
      const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data: callerMem } = await admin
        .from('memberships')
        .select('org_id, role')
        .eq('user_id', userData.user.id)
        .in('role', ['school_admin', 'system_admin']);
      const allowed = (callerMem || []).some(
        (m) => m.role === 'system_admin' || (m.role === 'school_admin' && String(m.org_id) === parsed.data.orgId)
      );
      if (!allowed) {
        res.status(403).json({ ok: false, message: 'Only a School Admin for this school can delete teachers.' });
        return;
      }
      const { data: targetMem } = await admin
        .from('memberships')
        .select('user_id')
        .eq('user_id', parsed.data.teacherId)
        .eq('org_id', parsed.data.orgId)
        .eq('role', 'teacher')
        .maybeSingle();
      if (!targetMem) {
        res.status(404).json({ ok: false, message: 'Teacher not found in this school.' });
        return;
      }
      const { data: orgClasses } = await admin.from('classes').select('id').eq('org_id', parsed.data.orgId);
      const orgClassIds = (orgClasses || []).map((c) => String(c.id));
      if (orgClassIds.length > 0) {
        await admin.from('class_staff').delete().eq('user_id', parsed.data.teacherId).in('class_id', orgClassIds);
      }
      await admin.from('classes').update({ teacher_id: null }).eq('org_id', parsed.data.orgId).eq('teacher_id', parsed.data.teacherId);
      await admin.from('classes').update({ assistant_id: null }).eq('org_id', parsed.data.orgId).eq('assistant_id', parsed.data.teacherId);
      const { error: delMemErr } = await admin
        .from('memberships')
        .delete()
        .eq('user_id', parsed.data.teacherId)
        .eq('org_id', parsed.data.orgId)
        .eq('role', 'teacher');
      if (delMemErr) {
        res.status(502).json({ ok: false, message: delMemErr.message });
        return;
      }
      const { data: remainingMems } = await admin
        .from('memberships')
        .select('org_id')
        .eq('user_id', parsed.data.teacherId)
        .limit(1);
      let fullyDeleted = false;
      if (!remainingMems || remainingMems.length === 0) {
        await admin.from('profiles').delete().eq('id', parsed.data.teacherId);
        await admin.auth.admin.deleteUser(parsed.data.teacherId).catch(() => {});
        fullyDeleted = true;
      }
      res.json({
        ok: true,
        teacherId: parsed.data.teacherId,
        fullyDeleted,
        message: 'Teacher removed from this school and unassigned from lessons.',
      });
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to delete teacher.' });
    }
  });

  app.post('/api/admin/delete-class', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const schema = z.object({
        classId: z.string().uuid('Invalid class ID.'),
        orgId: z.string().uuid('Invalid organization ID.'),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ ok: false, message: parsed.error.issues[0]?.message || 'Invalid class request.' });
        return;
      }
      const { url, anonKey, serviceKey } = getServerSupabaseConfig();
      if (!url || !anonKey || !serviceKey) {
        res.status(503).json({ ok: false, code: 'service_role_missing', message: 'Server class deletion requires SUPABASE_SERVICE_ROLE_KEY.' });
        return;
      }
      const authHeader = String(req.headers.authorization || '');
      const token = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ ok: false, message: 'Missing authentication token.' });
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
      const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data: callerMem } = await admin
        .from('memberships')
        .select('org_id, role')
        .eq('user_id', userData.user.id)
        .in('role', ['school_admin', 'system_admin']);
      const allowed = (callerMem || []).some(
        (m) => m.role === 'system_admin' || (m.role === 'school_admin' && String(m.org_id) === parsed.data.orgId)
      );
      if (!allowed) {
        res.status(403).json({ ok: false, message: 'Only a School Admin for this school can delete classes or lessons.' });
        return;
      }
      const { data: targetClass } = await admin
        .from('classes')
        .select('id, title, org_id')
        .eq('id', parsed.data.classId)
        .eq('org_id', parsed.data.orgId)
        .maybeSingle();
      if (!targetClass) {
        res.status(404).json({ ok: false, message: 'Class or lesson not found in this school.' });
        return;
      }
      await admin.from('class_staff').delete().eq('class_id', parsed.data.classId);
      const { error: delErr } = await admin
        .from('classes')
        .delete()
        .eq('id', parsed.data.classId)
        .eq('org_id', parsed.data.orgId);
      if (delErr) {
        res.status(502).json({ ok: false, message: delErr.message });
        return;
      }
      res.json({
        ok: true,
        classId: parsed.data.classId,
        message: `Deleted “${String(targetClass.title || 'Class')}”.`,
      });
    } catch (err) {
      res.status(500).json({ ok: false, message: err instanceof Error ? err.message : 'Unable to delete class.' });
    }
  });

  app.post('/api/auth/teacher-login', async (req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const parsed = teacherCodeLoginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          message: parsed.error.issues[0]?.message || 'Enter your teacher code and passcode.',
        });
        return;
      }

      const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown')
        .split(',')[0]
        .trim();
      const rateKey = `${clientIp}:${parsed.data.teacherCode}`;
      const now = Date.now();
      const bucket = teacherLoginAttempts.get(rateKey);
      if (bucket && bucket.resetAt > now && bucket.count >= 8) {
        res.status(429).json({
          ok: false,
          message: 'Too many sign-in attempts. Please wait a minute and try again.',
        });
        return;
      }
      if (!bucket || bucket.resetAt <= now) {
        teacherLoginAttempts.set(rateKey, { count: 1, resetAt: now + 60_000 });
      } else {
        bucket.count += 1;
      }

      const { url, anonKey } = getServerSupabaseConfig();
      if (!url || !anonKey) {
        res.status(503).json({
          ok: false,
          code: 'supabase_unconfigured',
          message: 'Supabase Auth environment variables are not configured on the server.',
        });
        return;
      }

      const anonClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const syntheticEmail = buildTeacherSyntheticEmail(parsed.data.teacherCode);
      const derivedPassword = deriveTeacherAuthPassword(parsed.data.passcode);

      const { data, error } = await anonClient.auth.signInWithPassword({
        email: syntheticEmail,
        password: derivedPassword,
      });

      if (error || !data.session || !data.user) {
        res.status(401).json({
          ok: false,
          message: 'Invalid teacher code or passcode. Check the login details from your School Admin.',
        });
        return;
      }

      teacherLoginAttempts.delete(rateKey);
      res.json({
        ok: true,
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
        user: {
          id: data.user.id,
          email: data.user.email,
        },
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Teacher sign-in failed.',
      });
    }
  });

  app.post('/api/demo-requests', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const forwarded = String(req.headers['x-forwarded-for'] || '');
      const clientKey = forwarded ? forwarded.split(',')[0].trim() : req.socket.remoteAddress || 'unknown';
      const now = Date.now();
      const windowMs = 15 * 60 * 1000;
      const bucket = demoRequestAttempts.get(clientKey);
      if (!bucket || now > bucket.resetAt) {
        demoRequestAttempts.set(clientKey, { count: 1, resetAt: now + windowMs });
      } else if (bucket.count >= 5) {
        res.status(429).json({
          ok: false,
          message: 'Too many demo requests submitted recently. Please wait a few minutes and try again.',
        });
        return;
      } else {
        bucket.count += 1;
      }

      const parsed = schoolDemoRequestSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          message: parsed.error.issues[0]?.message || 'Please check your booking details.',
        });
        return;
      }

      const data = parsed.data;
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

      let notifiedCount = 0;
      if (notificationRows.length > 0) {
        const { error: notifErr } = await admin
          .from('notifications')
          .upsert(notificationRows, { onConflict: 'idempotency_key', ignoreDuplicates: true });
        if (!notifErr) {
          notifiedCount = notificationRows.length;
        }
      }

      let emailSent = false;
      const resendKey = process.env.RESEND_API_KEY;
      const fromEmail = process.env.EMAIL_FROM;
      if (resendKey && fromEmail && uniqueAdmins.size > 0) {
        const { data: adminProfiles } = await admin
          .from('profiles')
          .select('id, full_name, email')
          .in('id', Array.from(uniqueAdmins.keys()));

        const emailTargets = (
          (adminProfiles || []) as Array<{ full_name?: string; email?: string }>
        ).filter((p) => p.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email));

        for (const target of emailTargets) {
          try {
            const subject = `New school demo request: ${data.schoolName}`;
            const bodyText = `${data.schoolName} — ${data.contactName} (${data.role}) requested a walkthrough (${data.studentCount} learners · ${data.model}).\nPhone: ${data.phone}\nEmail: ${data.email}${notesSuffix}`;
            const emailRes = await fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${resendKey}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                from: fromEmail,
                to: [target.email],
                subject,
                html: buildBrandedEmailHtml({
                  recipientName: target.full_name || 'System Admin',
                  subject,
                  body: bodyText,
                  actionLabel: process.env.APP_URL ? 'Review in System Admin' : undefined,
                  actionUrl: process.env.APP_URL || undefined,
                }),
                text: bodyText,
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
  });

  app.all('/api/admin/reply-demo-request', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'GET' && req.method !== 'POST') {
      res.status(405).json({ ok: false, message: 'Method not allowed.' });
      return;
    }

    const channels = {
      email: Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM),
      sms: Boolean(process.env.AFRICASTALKING_API_KEY && process.env.AFRICASTALKING_USERNAME),
      whatsapp: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
    };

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
          res.status(200).json({ ok: true, channels });
          return;
        }
        res.status(503).json({
          ok: false,
          code: 'service_role_missing',
          message: 'Server replies require SUPABASE_SERVICE_ROLE_KEY.',
        });
        return;
      }

      const authHeader = String(req.headers.authorization || '');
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

      if (req.method === 'GET') {
        res.status(200).json({ ok: true, channels });
        return;
      }

      const parsed = replyDemoRequestSchema.safeParse(req.body || {});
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
          ? input.subject?.trim() ||
            `Eduquench demo walkthrough — ${String(demoRow.school_name || 'Your school')}`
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
                ? 'SMS sending is not configured (AFRICASTALKING_USERNAME / AFRICASTALKING_API_KEY).'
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
              html: buildBrandedEmailHtml({
                recipientName: String(demoRow.contact_name || 'School leader'),
                subject: subject || 'Eduquench demo walkthrough',
                body: input.body,
              }),
              text: input.body,
            }),
          });
          const payload = (await response.json().catch(() => ({}))) as {
            id?: string;
            message?: string;
          };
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
            errorMessage =
              rec?.status ||
              payload.SMSMessageData?.Message ||
              `SMS provider returned status ${response.status}.`;
          }
        } else {
          provider = 'whatsapp_cloud';
          const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
          const rawDigits = recipient.replace(/\D/g, '');
          const toDigits = rawDigits.startsWith('0') ? `254${rawDigits.slice(1)}` : rawDigits;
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
      if (deliveryStatus !== 'failed' && input.markContacted && updatedStatus === 'new') {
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
    // vite.config.ts reads process.env.DISABLE_HMR and overrides inline server.hmr.
    process.env.DISABLE_HMR = 'true';
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // In Vite 8 middlewareMode, /@vite/client still calls transport.connect() to a
    // non-existent ws://...:24678 port. Keep updateStyle/removeStyle/createHotContext
    // intact while skipping the dead WebSocket connection in dev preview.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) {
          next();
          return;
        }
        const patched = result.code
          .replace(
            'transport.connect(createHMRHandler(handleMessage));',
            '/* HMR disabled in middleware mode — skip dead WebSocket connect */'
          )
          .replace(
            'else throw new SendBeforeConnectError("send was called before connect");',
            'else return;'
          )
          .replace(
            'else throw new SendBeforeConnectError("invoke was called before connect");',
            'else return;'
          );
        res.setHeader('Cache-Control', 'no-store');
        res.type('application/javascript').send(patched);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Eduquench server listening on http://localhost:${port}`);
  });
}

void createApp();
