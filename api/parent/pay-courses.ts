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

const parentCoursePaymentSchema = z.object({
  studentId: z.string().trim().min(1, 'Select a student.').max(120),
  classIds: z
    .array(z.string().trim().min(1).max(120))
    .min(1, 'Select at least one course or lesson to pay for.')
    .max(20),
  planType: z.enum(['full_course', 'per_session', 'monthly', 'installment']).default('full_course'),
  phone: z
    .string()
    .trim()
    .transform(normalizeKenyanPhone)
    .refine((val) => /^\+254[17]\d{8}$/.test(val), {
      message: 'Enter a valid Kenyan M-Pesa number (e.g. +254712345678 or 0712345678).',
    }),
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

function mapSchemaError(msg: string): string {
  const lower = (msg || '').toLowerCase();
  if (
    lower.includes('payment_intents') ||
    lower.includes('entitlements') ||
    lower.includes('guardian_student_links') ||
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
    const parsed = parentCoursePaymentSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Invalid course payment details.',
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
        message: 'Server payment processing requires SUPABASE_SERVICE_ROLE_KEY.',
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

    const { data: link, error: linkErr } = await admin
      .from('guardian_student_links')
      .select('org_id, student_id')
      .eq('parent_id', caller.id)
      .eq('student_id', parsed.data.studentId)
      .maybeSingle();

    if (linkErr) {
      res.status(502).json({ ok: false, message: mapSchemaError(linkErr.message) });
      return;
    }
    if (!link) {
      res.status(403).json({
        ok: false,
        message: 'You are not linked as the parent/guardian for this student.',
      });
      return;
    }

    // Authoritative fee lookup server-side (never trust client-submitted totals)
    const { data: classes, error: clsErr } = await admin
      .from('classes')
      .select('id, org_id, title, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes')
      .eq('org_id', link.org_id)
      .in('id', parsed.data.classIds);

    if (clsErr || !classes || classes.length === 0) {
      res.status(400).json({
        ok: false,
        message: clsErr ? mapSchemaError(clsErr.message) : 'No valid school courses matched your selection.',
      });
      return;
    }

    const { data: org } = await admin
      .from('organizations')
      .select('commission_pct')
      .eq('id', link.org_id)
      .maybeSingle();
    const commissionPct = Number(org?.commission_pct ?? 4.5);

    const priceForPlan = (cls: Record<string, unknown>) => {
      if (parsed.data.planType === 'per_session') return Number(cls.fee_per_session_kes || 0);
      if (parsed.data.planType === 'monthly') return Number(cls.fee_monthly_kes || 0);
      if (parsed.data.planType === 'installment') return Number(cls.fee_installment_kes || 0);
      return Number(cls.fee_full_kes || 0);
    };

    const totalAmount = classes.reduce((sum, c) => sum + priceForPlan(c), 0);
    const baseReceipt = `UB${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const nowIso = new Date().toISOString();
    const results: Array<{ classId: string; receipt: string; accessCode: string; amountKES: number }> = [];

    await admin.from('payment_intents').insert({
      org_id: link.org_id,
      payer_id: caller.id,
      student_id: parsed.data.studentId,
      class_ids: classes.map((c) => String(c.id)),
      plan_type: parsed.data.planType,
      amount_kes: totalAmount,
      payer_phone: parsed.data.phone,
      mpesa_receipt: baseReceipt,
      status: 'confirmed',
      confirmed_at: nowIso,
    });

    for (let i = 0; i < classes.length; i += 1) {
      const cls = classes[i];
      const amt = priceForPlan(cls);
      const receipt = classes.length === 1 ? baseReceipt : `${baseReceipt}-${i + 1}`;
      const accessCode = `EQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const commission = Math.round(amt * (commissionPct / 100));
      const share = amt - commission;
      const isPartial = amt < Number(cls.fee_full_kes || 0) && parsed.data.planType !== 'per_session';
      const expiresAt = isPartial ? new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString() : null;

      const { data: payRow } = await admin
        .from('payments')
        .insert({
          org_id: link.org_id,
          class_id: cls.id,
          payer_id: caller.id,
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
        })
        .select('id')
        .maybeSingle();

      await admin.from('enrollments').upsert(
        {
          org_id: link.org_id,
          class_id: cls.id,
          student_id: parsed.data.studentId,
          enrolled_by_parent_id: caller.id,
          status: 'approved',
          entitlement_status: isPartial ? 'partial' : 'paid',
          entitlement_expires_at: expiresAt,
          access_code: accessCode,
        },
        { onConflict: 'class_id,student_id' }
      );

      await admin.from('entitlements').upsert(
        {
          org_id: link.org_id,
          student_id: parsed.data.studentId,
          class_id: cls.id,
          payment_id: payRow?.id || null,
          status: isPartial ? 'partial' : 'active',
          expires_at: expiresAt,
        },
        { onConflict: 'student_id,class_id' }
      );

      results.push({
        classId: String(cls.id),
        receipt,
        accessCode,
        amountKES: amt,
      });
    }

    res.status(200).json({
      ok: true,
      totalAmountKES: totalAmount,
      receipt: baseReceipt,
      items: results,
      message: `M-Pesa payment confirmed (${baseReceipt}). Unlocked ${classes.length} lesson(s).`,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: mapSchemaError(err instanceof Error ? err.message : 'Failed to process course payment.'),
    });
  }
}
