import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const teacherCodeLoginSchema = z.object({
  teacherCode: z
    .string()
    .trim()
    .min(4, 'Enter your unique teacher code (e.g. TCH-7K4M9Q).')
    .max(40)
    .transform((v) => v.toUpperCase().replace(/\s+/g, '')),
  passcode: z
    .string()
    .trim()
    .min(4, 'Enter your staff passcode or registered phone number.')
    .max(60),
});

const teacherLoginAttempts = new Map<string, { count: number; resetAt: number }>();

interface ApiRequest {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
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

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, message: 'Method not allowed.' });
    return;
  }

  try {
    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const parsed = teacherCodeLoginSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Enter your teacher code and passcode.',
      });
      return;
    }

    const clientIp = (getHeader(req, 'x-forwarded-for') || req.socket?.remoteAddress || 'unknown')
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
    res.status(200).json({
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
}
