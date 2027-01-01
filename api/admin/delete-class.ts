import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const deleteClassSchema = z.object({
  classId: z.string().uuid('Invalid class ID.'),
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
    const parsed = deleteClassSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Invalid class request.',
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
        message: 'Server class deletion requires SUPABASE_SERVICE_ROLE_KEY.',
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
        message: 'Only a School Admin for this school can delete classes or lessons.',
      });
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

    // Delete dependent staff mappings explicitly before deleting the class row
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

    res.status(200).json({
      ok: true,
      classId: parsed.data.classId,
      message: `Deleted “${String(targetClass.title || 'Class')}”.`,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : 'Unable to delete class.',
    });
  }
}
