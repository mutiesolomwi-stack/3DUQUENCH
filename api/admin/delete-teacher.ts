import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const deleteTeacherSchema = z.object({
  teacherId: z.string().uuid('Invalid teacher ID.'),
  orgId: z.string().uuid('Invalid organization ID.'),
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
    const parsed = deleteTeacherSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Invalid teacher request.',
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
        message: 'Server teacher deletion requires SUPABASE_SERVICE_ROLE_KEY.',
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

    if (parsed.data.teacherId === caller.id) {
      res.status(400).json({ ok: false, message: 'You cannot delete your own account.' });
      return;
    }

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
        message: 'Only a School Admin for this school can delete teachers.',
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

    // 1. Detach teacher from class_staff and classes within this school
    const { data: orgClasses } = await admin
      .from('classes')
      .select('id')
      .eq('org_id', parsed.data.orgId);
    const orgClassIds = (orgClasses || []).map((c) => String(c.id));
    if (orgClassIds.length > 0) {
      await admin
        .from('class_staff')
        .delete()
        .eq('user_id', parsed.data.teacherId)
        .in('class_id', orgClassIds);
    }

    await admin
      .from('classes')
      .update({ teacher_id: null })
      .eq('org_id', parsed.data.orgId)
      .eq('teacher_id', parsed.data.teacherId);

    await admin
      .from('classes')
      .update({ assistant_id: null })
      .eq('org_id', parsed.data.orgId)
      .eq('assistant_id', parsed.data.teacherId);

    // 2. Remove teacher membership from this school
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

    // 3. If the account has no remaining memberships anywhere, delete auth user & profile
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

    res.status(200).json({
      ok: true,
      teacherId: parsed.data.teacherId,
      fullyDeleted,
      message: 'Teacher removed from this school and unassigned from lessons.',
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to delete teacher.',
    });
  }
}
