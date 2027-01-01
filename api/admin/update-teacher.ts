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

const updateTeacherSchema = z.object({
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

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, message: 'Method not allowed.' });
    return;
  }

  try {
    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const parsed = updateTeacherSchema.safeParse(rawBody);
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
        message: 'Server teacher updates require SUPABASE_SERVICE_ROLE_KEY.',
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

    const { data: callerMem, error: callerErr } = await admin
      .from('memberships')
      .select('org_id, role')
      .eq('user_id', caller.id)
      .in('role', ['school_admin', 'system_admin']);

    if (callerErr) {
      res.status(502).json({ ok: false, message: callerErr.message });
      return;
    }

    const isSystemAdmin = (callerMem || []).some((m) => m.role === 'system_admin');
    const isOrgAdmin = (callerMem || []).some(
      (m) => m.role === 'school_admin' && String(m.org_id) === parsed.data.orgId
    );
    if (!isSystemAdmin && !isOrgAdmin) {
      res.status(403).json({
        ok: false,
        message: 'Only a School Admin for this school can edit teachers.',
      });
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
    if (parsed.data.email !== undefined) {
      basePatch.email = parsed.data.email || null;
    }

    let { error: updErr } = await admin
      .from('profiles')
      .update({
        ...basePatch,
        teacher_subject: parsed.data.subject || null,
      })
      .eq('id', parsed.data.teacherId);

    if (updErr && (updErr.code === '42703' || /teacher_subject/i.test(updErr.message || ''))) {
      const retry = await admin
        .from('profiles')
        .update(basePatch)
        .eq('id', parsed.data.teacherId);
      updErr = retry.error;
    }

    if (updErr) {
      res.status(502).json({ ok: false, message: updErr.message });
      return;
    }

    res.status(200).json({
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
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to update teacher.',
    });
  }
}
