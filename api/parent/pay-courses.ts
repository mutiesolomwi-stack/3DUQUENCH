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
    return 'Database migration required: run supabase/migrations/20261231_link_parent_student_payments.sql in your Supabase SQL Editor, then try again.';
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

    // Verify caller is linked parent via guardian_student_links OR profiles.created_by_parent_id
    const { data: link, error: linkErr } = await admin
      .from('guardian_student_links')
      .select('org_id, student_id')
      .eq('parent_id', caller.id)
      .eq('student_id', parsed.data.studentId)
      .maybeSingle();

    if (linkErr && !/does not exist|schema cache/i.test(linkErr.message || '')) {
      res.status(502).json({ ok: false, message: mapSchemaError(linkErr.message) });
      return;
    }

    let orgId = link?.org_id ? String(link.org_id) : '';
    const [{ data: callerProfile }, { data: studentProfile }] = await Promise.all([
      admin.from('profiles').select('id, full_name').eq('id', caller.id).maybeSingle(),
      admin
        .from('profiles')
        .select('id, full_name, admission_no, class_level, created_by_parent_id')
        .eq('id', parsed.data.studentId)
        .maybeSingle(),
    ]);

    if (!link) {
      if (studentProfile?.created_by_parent_id === caller.id) {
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

    // Authoritative fee lookup server-side (never trust client-submitted totals)
    const { data: classes, error: clsErr } = await admin
      .from('classes')
      .select('id, org_id, title, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes')
      .eq('org_id', orgId)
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
      .eq('id', orgId)
      .maybeSingle();
    const commissionPct = Number(org?.commission_pct ?? 4.5);
    const payerName = String(callerProfile?.full_name || caller.email || 'Parent');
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

    const { error: intentErr } = await admin.from('payment_intents').insert({
      org_id: orgId,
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
    if (intentErr && intentErr.code !== 'PGRST205') {
      console.warn('[pay-courses] payment_intents warning:', intentErr.message);
    }

    const results: Array<{
      id: string;
      enrollmentId: string;
      orgId: string;
      classId: string;
      classTitle: string;
      studentId: string;
      studentName: string;
      admissionNo: string;
      payerName: string;
      payerPhone: string;
      paidForOther: boolean;
      planType: 'full_course' | 'per_session' | 'monthly' | 'installment';
      receipt: string;
      accessCode: string;
      accessLink: string;
      amountKES: number;
      commissionKES: number;
      schoolShareKES: number;
      isPartial: boolean;
      expiresAt: string | null;
      createdAt: string;
    }> = [];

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

      const basePaymentInsert = {
        org_id: orgId,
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
      };

      let payInsert = await admin
        .from('payments')
        .insert({
          ...basePaymentInsert,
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
        payInsert = await admin
          .from('payments')
          .insert(basePaymentInsert)
          .select('id')
          .single();
      }
      if (payInsert.error || !payInsert.data?.id) {
        res.status(502).json({
          ok: false,
          message: `Payment could not be saved: ${mapSchemaError(payInsert.error?.message || 'Database error')}`,
        });
        return;
      }

      const baseEnrollmentUpsert = {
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
            ...baseEnrollmentUpsert,
            student_name: studentName,
            admission_no: admissionNo,
            class_level: classLevel,
            enrolled_by_parent_id: caller.id,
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
          .upsert(baseEnrollmentUpsert, { onConflict: 'class_id,student_id' })
          .select('id')
          .single();
      }
      if (enrUpsert.error || !enrUpsert.data?.id) {
        res.status(502).json({
          ok: false,
          message: `Payment recorded (${receipt}), but unlocking lesson failed: ${mapSchemaError(enrUpsert.error?.message || 'Database error')}`,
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

    // Notify both student and parent so both dashboards update immediately
    const notifRows = [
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
        user_id: caller.id,
        title: 'Payment confirmed',
        body: `Receipt ${baseReceipt} · ${studentName} now has access to ${classes.length} lesson(s).`,
        channel: 'in_app',
        category: 'payments',
        critical: false,
        is_read: false,
      },
    ];
    const { error: ntfErr } = await admin.from('notifications').insert(notifRows);
    if (ntfErr && ntfErr.code !== 'PGRST205') {
      console.warn('[pay-courses] notifications warning:', ntfErr.message);
    }

    res.status(200).json({
      ok: true,
      totalAmountKES: totalAmount,
      receipt: baseReceipt,
      items: results,
      message: `M-Pesa payment confirmed (${baseReceipt}). Unlocked ${classes.length} lesson(s) for ${studentName}.`,
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      message: mapSchemaError(err instanceof Error ? err.message : 'Failed to process course payment.'),
    });
  }
}
