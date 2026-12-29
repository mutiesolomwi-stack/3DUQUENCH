import { isSupabaseConfigured, supabase } from '../supabase';
import { isUuid } from '../device/deviceRequestsRealtime';
import type {
  AttendanceEvent,
  AttendanceRecord,
  AttendanceRule,
  ClassCourse,
  ClassSession,
  Enrollment,
  NotificationItem,
  PaymentRecord,
  UserRole,
} from '../../types/eduquench';

/**
 * Server-Authoritative Workspace Snapshot Fetcher
 *
 * Pulls fresh, RLS-protected rows directly from Supabase for the critical
 * cross-device tables so mobile PWA, laptop PWA, and web browser always
 * converge on the exact same database truth.
 *
 * Never exposes secret hashes (`requested_device_token_hash`).
 */

export interface CriticalWorkspaceSnapshot {
  fetchedAt: string;
  classes?: ClassCourse[];
  sessions?: ClassSession[];
  enrollments?: Enrollment[];
  attendance?: AttendanceRecord[];
  attendanceEvents?: AttendanceEvent[];
  notifications?: NotificationItem[];
  payments?: PaymentRecord[];
}

export async function fetchCriticalWorkspaceSnapshot(params: {
  orgId: string;
  userId: string;
  role: UserRole;
  /** Restrict snapshot fetch to specific table when reacting to a targeted Realtime event */
  table?: string;
}): Promise<{ ok: boolean; snapshot: CriticalWorkspaceSnapshot | null; errors: string[] }> {
  const { orgId, userId, role, table } = params;
  if (!supabase || !isSupabaseConfigured() || !isUuid(orgId) || !isUuid(userId)) {
    return { ok: false, snapshot: null, errors: [] };
  }

  const isStaff =
    role === 'teacher' ||
    role === 'assistant' ||
    role === 'school_admin' ||
    role === 'system_admin';
  const want = (name: string) => !table || table === '*' || table === 'broadcast' || table === name;

  const snapshot: CriticalWorkspaceSnapshot = { fetchedAt: new Date().toISOString() };
  const errors: string[] = [];

  const tasks: Array<Promise<void>> = [];

  if (want('classes')) {
    tasks.push(
      (async () => {
        const defaultRules: AttendanceRule = {
          minPresencePct: 75,
          lateThresholdMinutes: 20,
          earlyDepartureMinutes: 20,
          disconnectGraceMinutes: 10,
          requiredChecksPassed: 2,
          rotatingCodeSeconds: 30,
          strictMode: true,
          optionalSelfieCheck: false,
          recordingCountsAsAttendance: true,
        };
        let { data, error } = await supabase
          .from('classes')
          .select(
            'id, org_id, period_name, program_name, title, subject, academic_level, cohort, type, teacher_id, assistant_id, schedule_summary, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes, invite_code, meeting_platform, meeting_url, rules, archived_at'
          )
          .eq('org_id', orgId)
          .order('created_at', { ascending: false })
          .limit(200);
        // Safe fallback if optional columns (subject/academic_level/archived_at) aren't migrated yet
        if (error && /subject|academic_level|archived_at/i.test(error.message)) {
          const fallback = await supabase
            .from('classes')
            .select(
              'id, org_id, period_name, program_name, title, cohort, type, teacher_id, assistant_id, schedule_summary, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes, invite_code, meeting_platform, meeting_url, rules'
            )
            .eq('org_id', orgId)
            .order('created_at', { ascending: false })
            .limit(200);
          data = fallback.data as typeof data;
          error = fallback.error;
        }
        if (error) {
          errors.push(`classes: ${error.message}`);
          return;
        }
        snapshot.classes = ((data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          orgId: String(row.org_id || orgId),
          periodName: String(row.period_name || 'Current Term'),
          programName: String(row.program_name || 'Secondary Curriculum'),
          title: String(row.title || 'Untitled class'),
          subject: String(row.subject || row.program_name || 'General'),
          academicLevel: String(row.academic_level || row.cohort || ''),
          cohort: String(row.cohort || ''),
          type: (row.type as ClassCourse['type']) || 'weekly',
          teacherId: String(row.teacher_id || ''),
          teacherIds: row.teacher_id ? [String(row.teacher_id)] : [],
          assistantId: row.assistant_id ? String(row.assistant_id) : undefined,
          scheduleSummary: String(row.schedule_summary || 'Scheduled online'),
          feeFullKES: Number(row.fee_full_kes || 0),
          feePerSessionKES: Number(row.fee_per_session_kes || 0),
          feeMonthlyKES: Number(row.fee_monthly_kes || 0),
          feeInstallmentKES: Number(row.fee_installment_kes || 0),
          inviteCode: String(row.invite_code || ''),
          meetingPlatform: (row.meeting_platform as ClassCourse['meetingPlatform']) || 'google_meet',
          meetingUrl: String(row.meeting_url || ''),
          rules: (row.rules as AttendanceRule) || defaultRules,
          archivedAt: row.archived_at ? String(row.archived_at) : undefined,
        }));
      })()
    );
  }

  if (want('sessions')) {
    tasks.push(
      (async () => {
        const { data, error } = await supabase
          .from('sessions')
          .select(
            'id, class_id, title, topic, starts_at, ends_at, duration_minutes, status, window_open, window_opened_at, meeting_platform, meeting_url, recording_url, checks_sent'
          )
          .eq('org_id', orgId)
          .order('starts_at', { ascending: false })
          .limit(120);
        if (error) {
          errors.push(`sessions: ${error.message}`);
          return;
        }
        snapshot.sessions = ((data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          classId: String(row.class_id || ''),
          title: String(row.title || 'Class session'),
          topic: String(row.topic || ''),
          startsAt: String(row.starts_at || new Date().toISOString()),
          endsAt: String(row.ends_at || new Date().toISOString()),
          durationMinutes: Number(row.duration_minutes || 60),
          status: (row.status as ClassSession['status']) || 'scheduled',
          windowOpen: Boolean(row.window_open),
          windowOpenedAt: row.window_opened_at ? String(row.window_opened_at) : undefined,
          sessionSecret: '', // Kept server-side; never hydrated to client state
          meetingPlatform: (row.meeting_platform as ClassSession['meetingPlatform']) || 'google_meet',
          meetingUrl: String(row.meeting_url || ''),
          recordingUrl: row.recording_url ? String(row.recording_url) : undefined,
          checksSent: Number(row.checks_sent || 0),
        }));
      })()
    );
  }

  if (want('enrollments')) {
    tasks.push(
      (async () => {
        let query = supabase
          .from('enrollments')
          .select(
            'id, org_id, class_id, student_id, student_name, admission_no, status, requested_at, reviewed_by, reviewed_at, rejection_reason, entitlement_status, entitlement_expires_at, access_code, exemption_reason'
          )
          .eq('org_id', orgId)
          .limit(250);
        if (!isStaff && role === 'student') {
          query = query.eq('student_id', userId);
        }
        const { data, error } = await query;
        if (error) {
          errors.push(`enrollments: ${error.message}`);
          return;
        }
        snapshot.enrollments = ((data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          orgId: row.org_id ? String(row.org_id) : orgId,
          classId: String(row.class_id || ''),
          studentId: String(row.student_id || ''),
          studentName: String(row.student_name || 'Student'),
          admissionNo: String(row.admission_no || ''),
          status: (row.status as Enrollment['status']) || 'pending',
          requestedAt: String(row.requested_at || new Date().toISOString()),
          reviewedBy: row.reviewed_by ? String(row.reviewed_by) : undefined,
          reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
          rejectionReason: row.rejection_reason ? String(row.rejection_reason) : undefined,
          entitlementStatus: (row.entitlement_status as Enrollment['entitlementStatus']) || 'unpaid',
          entitlementExpiresAt: row.entitlement_expires_at
            ? String(row.entitlement_expires_at)
            : undefined,
          accessCode: row.access_code ? String(row.access_code) : undefined,
          exemptionReason: row.exemption_reason ? String(row.exemption_reason) : undefined,
        }));
      })()
    );
  }

  if (want('attendance_records') || want('overrides')) {
    tasks.push(
      (async () => {
        let query = supabase
          .from('attendance_records')
          .select(
            'id, session_id, class_id, student_id, student_name, admission_no, joined_at, left_at, minutes_present, late_minutes, left_early_minutes, code_verified, checks_sent, checks_passed, device_matched, computed_status, override_status, override_reason, override_by, override_at, status, confidence'
          )
          .eq('org_id', orgId)
          .limit(300);
        if (!isStaff && role === 'student') {
          query = query.eq('student_id', userId);
        }
        const { data, error } = await query;
        if (error) {
          errors.push(`attendance_records: ${error.message}`);
          return;
        }
        snapshot.attendance = ((data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          sessionId: String(row.session_id || ''),
          classId: String(row.class_id || ''),
          studentId: String(row.student_id || ''),
          studentName: String(row.student_name || 'Student'),
          admissionNo: String(row.admission_no || ''),
          joinedAt: row.joined_at ? String(row.joined_at) : undefined,
          leftAt: row.left_at ? String(row.left_at) : undefined,
          minutesPresent: Number(row.minutes_present || 0),
          lateMinutes: Number(row.late_minutes || 0),
          leftEarlyMinutes: Number(row.left_early_minutes || 0),
          codeVerified: Boolean(row.code_verified),
          checksSent: Number(row.checks_sent || 0),
          checksPassed: Number(row.checks_passed || 0),
          deviceMatched: Boolean(row.device_matched),
          computedStatus: (row.computed_status as AttendanceRecord['computedStatus']) || 'absent',
          overrideStatus: row.override_status
            ? (row.override_status as AttendanceRecord['overrideStatus'])
            : undefined,
          overrideReason: row.override_reason ? String(row.override_reason) : undefined,
          overrideBy: row.override_by ? String(row.override_by) : undefined,
          overrideAt: row.override_at ? String(row.override_at) : undefined,
          status: (row.status as AttendanceRecord['status']) || 'absent',
          confidence: (row.confidence as AttendanceRecord['confidence']) || 'medium',
        }));
      })()
    );
  }

  if (want('attendance_events')) {
    tasks.push(
      (async () => {
        let query = supabase
          .from('attendance_events')
          .select(
            'id, org_id, class_id, session_id, student_id, student_name, device_id, event_type, round_number, success, reason, latency_ms, created_at'
          )
          .eq('org_id', orgId)
          .order('created_at', { ascending: false })
          .limit(200);
        if (!isStaff && role === 'student') {
          query = query.eq('student_id', userId);
        }
        const { data, error } = await query;
        if (error) {
          errors.push(`attendance_events: ${error.message}`);
          return;
        }
        snapshot.attendanceEvents = ((data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          orgId: String(row.org_id || orgId),
          classId: String(row.class_id || ''),
          sessionId: String(row.session_id || ''),
          studentId: row.student_id ? String(row.student_id) : undefined,
          studentName: row.student_name ? String(row.student_name) : undefined,
          deviceId: row.device_id ? String(row.device_id) : undefined,
          eventType: (row.event_type as AttendanceEvent['eventType']) || 'join',
          roundNumber: typeof row.round_number === 'number' ? row.round_number : undefined,
          success: Boolean(row.success),
          reason: row.reason ? String(row.reason) : undefined,
          latencyMs: typeof row.latency_ms === 'number' ? row.latency_ms : undefined,
          createdAt: String(row.created_at || new Date().toISOString()),
        }));
      })()
    );
  }

  if (want('notifications')) {
    tasks.push(
      (async () => {
        const { data, error } = await supabase
          .from('notifications')
          .select(
            'id, org_id, user_id, title, body, channel, category, event_type, action_label, action_target, class_id, session_id, payment_id, critical, is_read, read_at, created_at'
          )
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(100);
        if (error) {
          errors.push(`notifications: ${error.message}`);
          return;
        }
        snapshot.notifications = ((data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          orgId: row.org_id ? String(row.org_id) : undefined,
          userId: String(row.user_id || userId),
          title: String(row.title || 'Update'),
          body: String(row.body || ''),
          channel: (row.channel as NotificationItem['channel']) || 'in_app',
          category: (row.category as NotificationItem['category']) || 'general',
          eventType: row.event_type ? String(row.event_type) : undefined,
          actionLabel: row.action_label ? String(row.action_label) : undefined,
          actionTarget: (row.action_target as NotificationItem['actionTarget']) || undefined,
          classId: row.class_id ? String(row.class_id) : undefined,
          sessionId: row.session_id ? String(row.session_id) : undefined,
          paymentId: row.payment_id ? String(row.payment_id) : undefined,
          critical: Boolean(row.critical),
          read: Boolean(row.is_read ?? row.read),
          readAt: row.read_at ? String(row.read_at) : undefined,
          createdAt: String(row.created_at || new Date().toISOString()),
        }));
      })()
    );
  }

  if (want('payments')) {
    tasks.push(
      (async () => {
        let query = supabase
          .from('payments')
          .select(
            'id, org_id, class_id, class_title, payer_name, payer_phone, student_id, student_name, paid_for_other, plan_type, amount_kes, commission_kes, school_share_kes, mpesa_receipt, status, access_code, access_link, created_at, expires_at, refund_reason'
          )
          .eq('org_id', orgId)
          .order('created_at', { ascending: false })
          .limit(150);
        if (!isStaff && role === 'student') {
          query = query.eq('student_id', userId);
        }
        const { data, error } = await query;
        if (error) {
          errors.push(`payments: ${error.message}`);
          return;
        }
        snapshot.payments = ((data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          orgId: String(row.org_id || orgId),
          classId: String(row.class_id || ''),
          classTitle: String(row.class_title || 'Class'),
          payerName: String(row.payer_name || ''),
          payerPhone: String(row.payer_phone || ''),
          studentId: String(row.student_id || ''),
          studentName: String(row.student_name || ''),
          paidForOther: Boolean(row.paid_for_other),
          planType: (row.plan_type as PaymentRecord['planType']) || 'full_course',
          amountKES: Number(row.amount_kes || 0),
          commissionKES: Number(row.commission_kes || 0),
          schoolShareKES: Number(row.school_share_kes || 0),
          mpesaReceipt: String(row.mpesa_receipt || ''),
          status: (row.status as PaymentRecord['status']) || 'pending',
          accessCode: String(row.access_code || ''),
          accessLink: String(row.access_link || ''),
          createdAt: String(row.created_at || new Date().toISOString()),
          expiresAt: row.expires_at ? String(row.expires_at) : undefined,
          refundReason: row.refund_reason ? String(row.refund_reason) : undefined,
        }));
      })()
    );
  }

  await Promise.all(tasks);
  return {
    ok: errors.length === 0 || Object.keys(snapshot).length > 1,
    snapshot,
    errors,
  };
}
