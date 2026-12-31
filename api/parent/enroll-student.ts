import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const enrollChildSchema = z.object({
  fullName: z.string().trim().min(2, "Enter the student's full name.").max(100, 'Name is too long.'),
  admissionNo: z
    .string()
    .trim()
    .min(2, "Enter the student's admission number.")
    .max(40, 'Admission number is too long.')
    .regex(/^[A-Za-z0-9\-_/]+$/, 'Use letters, numbers, dashes, or slashes only.')
    .transform((v) => v.toUpperCase()),
  classLevel: z.string().trim().min(2, 'Select a class for this student.').max(60),
  orgId: z.string().trim().min(1, 'Select a school first.').max(120),
});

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

function generateStudentInviteCode(prefix = 'EQ'): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  const suffix = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return `${prefix.toUpperCase()}-${suffix}`;
}

function buildStudentSyntheticEmail(inviteCode: string): string {
  const clean = inviteCode.trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `${clean}@students.eduquench.local`;
}

function deriveStudentAuthPassword(admissionNo: string): string {
  const normalized = admissionNo.trim().toUpperCase();
  const pepper = process.env.STUDENT_AUTH_PEPPER || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (pepper) {
    return `EQ-${crypto.createHmac('sha256', pepper).update(normalized).digest('hex').slice(0, 28)}`;
  }
  return `EQ-ADM-${normalized}-KE`;
}

function mapSchemaError(msg: string): string {
  const lower = (msg || '').toLowerCase();
  if (
    lower.includes('student_invite_code') ||
    lower.includes('guardian_student_links') ||
    lower.includes('created_by_parent_id') ||
    lower.includes('class_level') ||
    lower.includes('schema cache')
  ) {
    return 'Database migration required: run supabase/migrations/20261229_parent_student_enrollment_flow.sql in your Supabase SQL Editor, then try again.';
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
    const parsed = enrollChildSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Invalid student enrollment details.',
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
        message:
          'Server-side student account provisioning requires SUPABASE_URL, SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY in server environment variables.',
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
      .eq('user_id', caller.id);
    if (memErr) {
      res.status(502).json({ ok: false, message: mapSchemaError(memErr.message) });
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
      const { data: existing, error: exErr } = await admin
        .from('profiles')
        .select('id')
        .eq('student_invite_code', inviteCode)
        .maybeSingle();
      if (exErr) {
        res.status(502).json({ ok: false, message: mapSchemaError(exErr.message) });
        return;
      }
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

    const { data: parentProfile } = await admin
      .from('profiles')
      .select('full_name, phone')
      .eq('id', caller.id)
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
        created_by_parent_id: caller.id,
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
      res.status(502).json({ ok: false, message: mapSchemaError(profErr.message) });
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
      res.status(502).json({ ok: false, message: mapSchemaError(memberErr.message) });
      return;
    }

    // 4. Link parent <-> student authoritatively
    const { error: linkErr } = await admin.from('guardian_student_links').upsert(
      {
        org_id: parsed.data.orgId,
        parent_id: caller.id,
        student_id: studentId,
        relationship: 'parent',
        consent_verified_at: nowIso,
      },
      { onConflict: 'parent_id,student_id' }
    );
    if (linkErr) {
      await admin.auth.admin.deleteUser(studentId).catch(() => {});
      res.status(502).json({ ok: false, message: mapSchemaError(linkErr.message) });
      return;
    }

    // 5. Return ONLY courses/lessons strictly matching this student's registered class/stream
    let schoolClasses: Array<Record<string, unknown>> | null = null;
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

    const availableClasses = (schoolClasses || []).filter((c: Record<string, unknown>) => {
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

    for (const cls of availableClasses) {
      await admin.from('enrollments').upsert(
        {
          org_id: parsed.data.orgId,
          class_id: String(cls.id),
          student_id: studentId,
          class_level: parsed.data.classLevel,
          enrolled_by_parent_id: caller.id,
          status: 'approved',
          entitlement_status: 'unpaid',
        },
        { onConflict: 'class_id,student_id' }
      );
    }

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
      availableClassIds: availableClasses.map((c: Record<string, unknown>) => String(c.id)),
      message: 'Student account created. Share the invitation code username and admission number password.',
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: mapSchemaError(err instanceof Error ? err.message : 'Failed to enroll student.'),
    });
  }
}
