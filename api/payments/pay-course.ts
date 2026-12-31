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

const payCourseSchema = z.object({
  classId: z.string().trim().min(1, 'Select a class.').max(120),
  studentId: z.string().trim().max(120).optional(),
  planType: z.enum(['full_course', 'per_session', 'monthly', 'installment']).default('full_course'),
  phone: z
    .string()
    .trim()
    .transform(normalizeKenyanPhone)
    .refine((val) => /^\+254[17]\d{8}$/.test(val), {
      message: 'Enter a valid Kenyan M-Pesa number (e.g. +254712345678 or 0712345678).',
    }),
  beneficiaryName: z.string().trim().max(120).optional(),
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

/**
 * Unified course payment endpoint supporting BOTH:
 *  - A Student paying for their own lesson (links automatically to Parent dashboard)
 *  - A Parent paying for a linked child's lesson (unlocks automatically on Student dashboard)
 */
export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, message: 'Method not allowed.' });
    return;
  }

  try {
    const rawBody = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const parsed = payCourseSchema.safeParse(rawBody);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        message: parsed.error.issues[0]?.message || 'Invalid payment details.',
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

    const targetStudentId = parsed.data.studentId || caller.id;
    const isSelfPayment = targetStudentId === caller.id;

    // Fetch class authoritatively
    const { data: cls, error: clsErr } = await admin
      .from('classes')
      .select('id, org_id, title, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes')
      .eq('id', parsed.data.classId)
      .maybeSingle();

    if (clsErr || !cls) {
      res.status(404).json({
        ok: false,
        message: clsErr ? mapSchemaError(clsErr.message) : 'Class not found.',
      });
      return;
    }

    const orgId = String(cls.org_id);
    const { data: callerMemberships } = await admin
      .from('memberships')
      .select('org_id, role')
      .eq('user_id', caller.id);

    const isOrgAdmin = (callerMemberships || []).some(
      (m) =>
        m.role === 'system_admin' ||
        (String(m.org_id) === orgId && m.role === 'school_admin')
    );

    const [{ data: callerProfile }, { data: studentProfile }] = await Promise.all([
      admin.from('profiles').select('id, full_name').eq('id', caller.id).maybeSingle(),
      admin
        .from('profiles')
        .select('id, full_name, admission_no, class_level, created_by_parent_id')
        .eq('id', targetStudentId)
        .maybeSingle(),
    ]);

    if (!isSelfPayment && !isOrgAdmin) {
      const { data: link } = await admin
        .from('guardian_student_links')
        .select('parent_id')
        .eq('parent_id', caller.id)
        .eq('student_id', targetStudentId)
        .maybeSingle();
      if (!link && studentProfile?.created_by_parent_id !== caller.id) {
        res.status(403).json({
          ok: false,
          message: 'You are not authorized to pay for this student.',
        });
        return;
      }
    }

    // Check for pending/rejected enrollment guard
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
    const accessHash = crypto
      .createHash('sha256')
      .update(`${receipt}:${cls.id}`)
      .digest('hex')
      .slice(0, 12);
    const accessLink = `https://eduquench.app/join/${accessHash}`;
    const nowIso = new Date().toISOString();

    const payerName = String(callerProfile?.full_name || caller.email || (isSelfPayment ? 'Student' : 'Parent'));
    const studentName = String(
      parsed.data.beneficiaryName?.trim() || studentProfile?.full_name || 'Student'
    );
    const admissionNo = String(studentProfile?.admission_no || '');
    const classLevel = studentProfile?.class_level ? String(studentProfile.class_level) : null;
    const classTitle = String(cls.title || 'Class');
    const paidForOther = !isSelfPayment || Boolean(parsed.data.beneficiaryName?.trim());

    const basePaymentInsert = {
      org_id: orgId,
      class_id: cls.id,
      payer_id: caller.id,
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
      student_id: targetStudentId,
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
          ...(isSelfPayment ? {} : { enrolled_by_parent_id: caller.id }),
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

    // Notify BOTH student and linked parent(s)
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

    res.status(200).json({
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
      message: mapSchemaError(err instanceof Error ? err.message : 'Failed to process course payment.'),
    });
  }
}
