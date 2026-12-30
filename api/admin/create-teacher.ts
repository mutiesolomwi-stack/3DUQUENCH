import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

function normalizeKenyanPhone(raw: string): string {
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+254')) return digits;
  if (digits.startsWith('254')) return `+${digits}`;
  if (digits.startsWith('0')) return `+254${digits.slice(1)}`;
  if (digits.startsWith('7') || digits.startsWith('1')) return `+254${digits}`;
  return digits;
}

const createTeacherSchema = z.object({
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
  passcode: z.string().trim().min(4).max(40).optional().or(z.literal('')),
  orgId: z.string().uuid().optional(),
});

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateTeacherLoginCode(): string {
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `TCH-${suffix}`;
}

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

function mapSchemaError(msg: string): string {
  const lower = (msg || '').toLowerCase();
  if (lower.includes('teacher_login_code') || lower.includes('teacher_subject')) {
    return 'Database migration required: run supabase/migrations/20261231_teacher_code_and_class_streams.sql in your Supabase SQL Editor, then try again.';
  }
  if (lower.includes('permission denied')) {
    return `${msg} — run supabase/migrations/20261230_fix_service_role_grants.sql in your Supabase SQL Editor.`;
  }
  return msg;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, message: 'Method not allowed.' });
    return;
  }

  try {
    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const parsed = createTeacherSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Invalid teacher details.',
      });
      return;
    }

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

    if (!url || !serviceKey || !anonKey) {
      res.status(503).json({
        ok: false,
        code: 'service_role_missing',
        message: 'Server teacher creation requires SUPABASE_SERVICE_ROLE_KEY.',
      });
      return;
    }

    const authHeader = getHeader(req, 'authorization');
    const token = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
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
      res.status(502).json({ ok: false, message: mapSchemaError(memErr.message) });
      return;
    }
    const requestedOrgId = parsed.data.orgId;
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
          ? `Could not create teacher login: ${mapSchemaError(lastCreateErrMessage)}`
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
      res.status(502).json({ ok: false, message: mapSchemaError(profErr.message) });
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
      res.status(502).json({ ok: false, message: mapSchemaError(roleErr.message) });
      return;
    }

    res.status(200).json({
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
      message: mapSchemaError(err instanceof Error ? err.message : 'Unable to create teacher account.'),
    });
  }
}
