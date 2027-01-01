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
  Organization,
  PaymentRecord,
  Profile,
  SchoolDemoRequest,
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
  organizations?: Organization[];
  classes?: ClassCourse[];
  sessions?: ClassSession[];
  enrollments?: Enrollment[];
  attendance?: AttendanceRecord[];
  attendanceEvents?: AttendanceEvent[];
  notifications?: NotificationItem[];
  payments?: PaymentRecord[];
  linkedChildProfiles?: Profile[];
  linkedChildIds?: string[];
  parentChildLinks?: Record<string, string[]>;
  schoolProfiles?: Profile[];
  demoRequests?: SchoolDemoRequest[];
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

  const tasks: Promise<void>[] = [];

  if ((role === 'system_admin' || role === 'school_admin') && want('organizations')) {
    tasks.push(
      (async () => {
        const buildQuery = (cols: string) => {
          let q = supabase!.from('organizations').select(cols).limit(200);
          if (role !== 'system_admin') q = q.eq('id', orgId);
          return q;
        };
        let res = await buildQuery(
          'id, name, county, short_code, short_code_type, status, brand_label, logo_url, accent_hex, commission_pct, sms_budget_kes, sms_spent_kes, whatsapp_enabled, created_at, applicant_user_id, applicant_name, applicant_email, applicant_phone, approved_by, approved_at, rejection_reason'
        );
        if (res.error && res.error.message.toLowerCase().includes('column')) {
          res = await buildQuery(
            'id, name, county, short_code, short_code_type, status, brand_label, logo_url, accent_hex, commission_pct, sms_budget_kes, sms_spent_kes, whatsapp_enabled, created_at'
          );
        }
        if (res.error) {
          errors.push(`organizations: ${res.error.message}`);
          return;
        }
        snapshot.organizations = ((res.data as unknown as Array<Record<string, unknown>>) || []).map(
          (row) => ({
            id: String(row.id),
            name: String(row.name || 'School'),
            county: String(row.county || 'Nairobi'),
            shortCode: String(row.short_code || ''),
            shortCodeType: row.short_code_type === 'Till' ? 'Till' : 'Paybill',
            status: (row.status as Organization['status']) || 'approved',
            brandLabel: String(row.brand_label || row.name || 'School'),
            logoUrl: row.logo_url ? String(row.logo_url) : undefined,
            accentHex: String(row.accent_hex || '#0B3D91'),
            commissionPct: Number(row.commission_pct ?? 0),
            smsBudgetKES: Number(row.sms_budget_kes ?? 0),
            smsSpentKES: Number(row.sms_spent_kes ?? 0),
            whatsappEnabled: Boolean(row.whatsapp_enabled),
            createdAt: String(row.created_at || new Date().toISOString()),
            applicantUserId: row.applicant_user_id ? String(row.applicant_user_id) : undefined,
            applicantName: row.applicant_name ? String(row.applicant_name) : undefined,
            applicantEmail: row.applicant_email ? String(row.applicant_email) : undefined,
            applicantPhone: row.applicant_phone ? String(row.applicant_phone) : undefined,
            approvedBy: row.approved_by ? String(row.approved_by) : undefined,
            approvedAt: row.approved_at ? String(row.approved_at) : undefined,
            rejectionReason: row.rejection_reason ? String(row.rejection_reason) : undefined,
          })
        );
      })()
    );
  }

  if (
    (role === 'school_admin' ||
      role === 'system_admin' ||
      role === 'teacher' ||
      role === 'assistant') &&
    want('memberships')
  ) {
    tasks.push(
      (async () => {
        const memQuery =
          role === 'system_admin'
            ? supabase!.from('memberships').select('user_id, org_id, role').limit(500)
            : supabase!
                .from('memberships')
                .select('user_id, org_id, role')
                .eq('org_id', orgId)
                .limit(500);
        const { data: memRows, error: memErr } = await memQuery;
        if (memErr) {
          errors.push(`memberships: ${memErr.message}`);
          return;
        }
        if (!Array.isArray(memRows) || memRows.length === 0) return;

        const roleMap = new Map<string, Array<{ orgId: string; role: UserRole }>>();
        for (const m of memRows as Array<Record<string, unknown>>) {
          const uid = String(m.user_id || '');
          if (!uid) continue;
          const list = roleMap.get(uid) || [];
          const nextOrgId = String(m.org_id || orgId);
          const nextRole = m.role as UserRole;
          if (!list.some((r) => r.orgId === nextOrgId && r.role === nextRole)) {
            list.push({ orgId: nextOrgId, role: nextRole });
          }
          roleMap.set(uid, list);
        }
        const ids = Array.from(roleMap.keys());
        const primaryProfRes = await supabase!
          .from('profiles')
          .select(
            'id, full_name, email, phone, admission_no, student_invite_code, teacher_login_code, teacher_subject, created_by_admin_id, created_by_parent_id, guardian_name, guardian_phone, class_level, is_minor, approved'
          )
          .in('id', ids);

        let profRows: Array<Record<string, unknown>> | null = primaryProfRes.error
          ? null
          : (primaryProfRes.data as unknown as Array<Record<string, unknown>>);

        if (primaryProfRes.error && primaryProfRes.error.message.toLowerCase().includes('column')) {
          const midProfRes = await supabase!
            .from('profiles')
            .select(
              'id, full_name, email, phone, admission_no, student_invite_code, teacher_login_code, teacher_subject, created_by_admin_id, class_level, is_minor, approved'
            )
            .in('id', ids);
          if (!midProfRes.error && Array.isArray(midProfRes.data)) {
            profRows = midProfRes.data as unknown as Array<Record<string, unknown>>;
          } else {
            const legacyProfRes = await supabase!
              .from('profiles')
              .select(
                'id, full_name, email, phone, admission_no, teacher_login_code, teacher_subject, created_by_admin_id, is_minor, approved'
              )
              .in('id', ids);
            if (!legacyProfRes.error && Array.isArray(legacyProfRes.data)) {
              profRows = legacyProfRes.data as unknown as Array<Record<string, unknown>>;
            } else {
              const fallbackProfRes = await supabase!
                .from('profiles')
                .select('id, full_name, email, phone, admission_no, is_minor, approved')
                .in('id', ids);
              if (!fallbackProfRes.error && Array.isArray(fallbackProfRes.data)) {
                profRows = fallbackProfRes.data as unknown as Array<Record<string, unknown>>;
              } else if (fallbackProfRes.error) {
                errors.push(`profiles: ${fallbackProfRes.error.message}`);
              }
            }
          }
        } else if (primaryProfRes.error) {
          errors.push(`profiles: ${primaryProfRes.error.message}`);
        }
        if (!Array.isArray(profRows)) return;

        // Also fetch authoritative parent ↔ student links for this school
        const parentToChildren = new Map<string, Set<string>>();
        const studentToParent = new Map<string, string>();
        const addLink = (parentId: string, studentId: string) => {
          if (!parentId || !studentId) return;
          let set = parentToChildren.get(parentId);
          if (!set) {
            set = new Set<string>();
            parentToChildren.set(parentId, set);
          }
          set.add(studentId);
          if (!studentToParent.has(studentId)) {
            studentToParent.set(studentId, parentId);
          }
        };

        const gslRes = await supabase!
          .from('guardian_student_links')
          .select('parent_id, student_id, org_id')
          .eq('org_id', orgId);
        if (!gslRes.error && Array.isArray(gslRes.data)) {
          for (const link of gslRes.data as Array<Record<string, unknown>>) {
            addLink(String(link.parent_id || ''), String(link.student_id || ''));
          }
        } else if (gslRes.error && !/does not exist|schema cache/i.test(gslRes.error.message || '')) {
          errors.push(`guardian_student_links: ${gslRes.error.message}`);
        }

        // Include profiles.created_by_parent_id as an additional reliable source of links
        for (const row of profRows) {
          if (row.id && row.created_by_parent_id) {
            addLink(String(row.created_by_parent_id), String(row.id));
          }
        }

        if (parentToChildren.size > 0) {
          const mapObj: Record<string, string[]> = {};
          for (const [pid, kids] of parentToChildren.entries()) {
            mapObj[pid] = Array.from(kids);
          }
          snapshot.parentChildLinks = mapObj;
        }

        snapshot.schoolProfiles = profRows.map((row) => {
          const id = String(row.id);
          const fullName = String(row.full_name || 'Member');
          const initials = fullName
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() || '')
            .join('');
          const linkedChildren = parentToChildren.get(id);
          const resolvedParentId = row.created_by_parent_id
            ? String(row.created_by_parent_id)
            : studentToParent.get(id);
          return {
            id,
            fullName,
            email: String(row.email || ''),
            phone: String(row.phone || ''),
            admissionNo: row.admission_no ? String(row.admission_no) : undefined,
            studentInviteCode: row.student_invite_code
              ? String(row.student_invite_code)
              : undefined,
            teacherLoginCode: row.teacher_login_code
              ? String(row.teacher_login_code)
              : undefined,
            teacherSubject: row.teacher_subject ? String(row.teacher_subject) : undefined,
            createdByAdminId: row.created_by_admin_id
              ? String(row.created_by_admin_id)
              : undefined,
            createdByParentId: resolvedParentId,
            guardianName: row.guardian_name ? String(row.guardian_name) : undefined,
            guardianPhone: row.guardian_phone ? String(row.guardian_phone) : undefined,
            linkedChildIds: linkedChildren ? Array.from(linkedChildren) : undefined,
            classLevel: row.class_level ? String(row.class_level) : undefined,
            isMinor: Boolean(row.is_minor),
            roles: roleMap.get(id) || [],
            avatarInitials: initials || 'EQ',
            approved: Boolean(row.approved ?? true),
            notificationsEnabled: { push: true, email: true, sms: false, whatsapp: false },
          };
        });
      })()
    );
  }

  if (role === 'parent' && want('guardian_student_links')) {
    tasks.push(
      (async () => {
        const linkOrgMap = new Map<string, string>();
        const linkRes = await supabase
          .from('guardian_student_links')
          .select('student_id, org_id')
          .eq('parent_id', userId);

        if (!linkRes.error && Array.isArray(linkRes.data)) {
          for (const row of linkRes.data as Array<Record<string, unknown>>) {
            if (row.student_id) {
              linkOrgMap.set(String(row.student_id), String(row.org_id || orgId));
            }
          }
        }

        // Also check profiles directly created by this parent as a safe fallback
        const createdRes = await supabase
          .from('profiles')
          .select(
            'id, full_name, email, phone, admission_no, student_invite_code, class_level, created_by_parent_id, is_minor, guardian_name, guardian_phone, guardian_consent_at, approved'
          )
          .eq('created_by_parent_id', userId);

        const createdRows =
          !createdRes.error && Array.isArray(createdRes.data)
            ? (createdRes.data as Array<Record<string, unknown>>)
            : [];

        const linkedIds = Array.from(
          new Set([
            ...Array.from(linkOrgMap.keys()),
            ...createdRows.map((r) => String(r.id)),
          ])
        );

        let allRows: Array<Record<string, unknown>> = [...createdRows];
        const missingIds = linkedIds.filter((id) => !allRows.some((r) => String(r.id) === id));
        if (missingIds.length > 0) {
          const profRes = await supabase
            .from('profiles')
            .select(
              'id, full_name, email, phone, admission_no, student_invite_code, class_level, created_by_parent_id, is_minor, guardian_name, guardian_phone, guardian_consent_at, approved'
            )
            .in('id', missingIds);
          if (!profRes.error && Array.isArray(profRes.data)) {
            allRows = [...allRows, ...(profRes.data as Array<Record<string, unknown>>)];
          }
        }

        const dedup = new Map<string, Record<string, unknown>>();
        for (const row of allRows) {
          if (row.id) dedup.set(String(row.id), row);
        }

        snapshot.linkedChildIds = linkedIds;
        snapshot.linkedChildProfiles = Array.from(dedup.values()).map((row) => {
          const id = String(row.id);
          const fullName = String(row.full_name || 'Student');
          const initials = fullName
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() || '')
            .join('');
          return {
            id,
            fullName,
            email: String(row.email || ''),
            phone: String(row.phone || ''),
            admissionNo: row.admission_no ? String(row.admission_no) : undefined,
            studentInviteCode: row.student_invite_code ? String(row.student_invite_code) : undefined,
            classLevel: row.class_level ? String(row.class_level) : undefined,
            createdByParentId: row.created_by_parent_id ? String(row.created_by_parent_id) : userId,
            isMinor: Boolean(row.is_minor ?? true),
            guardianName: row.guardian_name ? String(row.guardian_name) : undefined,
            guardianPhone: row.guardian_phone ? String(row.guardian_phone) : undefined,
            guardianConsentAt: row.guardian_consent_at ? String(row.guardian_consent_at) : undefined,
            roles: [{ orgId: linkOrgMap.get(id) || orgId, role: 'student' as const }],
            avatarInitials: initials || 'ST',
            approved: Boolean(row.approved ?? true),
            notificationsEnabled: { push: true, email: true, sms: true, whatsapp: false },
          };
        });
      })()
    );
  }

  if (want('classes') || want('class_staff')) {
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
        const [classesInitial, staffRes] = await Promise.all([
          supabase!
            .from('classes')
            .select(
              'id, org_id, period_name, program_name, title, subject, academic_level, cohort, type, teacher_id, assistant_id, schedule_summary, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes, invite_code, meeting_platform, meeting_url, rules, archived_at'
            )
            .eq('org_id', orgId)
            .order('created_at', { ascending: false })
            .limit(200),
          supabase!
            .from('class_staff')
            .select('class_id, user_id, staff_role')
            .eq('org_id', orgId)
            .limit(500),
        ]);

        let { data, error } = classesInitial;
        // Safe fallback if optional columns (subject/academic_level/archived_at) aren't migrated yet
        if (error && /subject|academic_level|archived_at|column/i.test(error.message)) {
          const fallback = await supabase!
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

        const staffTeachersByClass = new Map<string, string[]>();
        const staffAssistantByClass = new Map<string, string>();
        if (!staffRes.error && Array.isArray(staffRes.data)) {
          for (const sr of staffRes.data as Array<Record<string, unknown>>) {
            const cid = String(sr.class_id || '');
            const uid = String(sr.user_id || '');
            const staffRole = String(sr.staff_role || 'teacher');
            if (!cid || !uid) continue;
            if (staffRole === 'assistant') {
              if (!staffAssistantByClass.has(cid)) staffAssistantByClass.set(cid, uid);
            } else {
              const list = staffTeachersByClass.get(cid) || [];
              if (!list.includes(uid)) list.push(uid);
              staffTeachersByClass.set(cid, list);
            }
          }
        } else if (
          staffRes.error &&
          staffRes.error.code !== 'PGRST205' &&
          !/does not exist/i.test(staffRes.error.message || '')
        ) {
          errors.push(`class_staff: ${staffRes.error.message}`);
        }

        snapshot.classes = ((data as Array<Record<string, unknown>>) || []).map((row) => {
          const id = String(row.id);
          const primaryTeacher = row.teacher_id ? String(row.teacher_id) : '';
          const staffTeachers = staffTeachersByClass.get(id) || [];
          const teacherIds = Array.from(
            new Set([primaryTeacher, ...staffTeachers].filter(Boolean))
          );
          const resolvedTeacherId = primaryTeacher || teacherIds[0] || '';
          const assistantId = row.assistant_id
            ? String(row.assistant_id)
            : staffAssistantByClass.get(id);

          return {
            id,
            orgId: String(row.org_id || orgId),
            periodName: String(row.period_name || 'Current Term'),
            programName: String(row.program_name || 'Secondary Curriculum'),
            title: String(row.title || 'Untitled class'),
            subject: String(row.subject || row.program_name || 'General'),
            academicLevel: String(row.academic_level || row.cohort || ''),
            cohort: String(row.cohort || ''),
            type: (row.type as ClassCourse['type']) || 'weekly',
            teacherId: resolvedTeacherId,
            teacherIds,
            assistantId,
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
          };
        });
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

  if (want('enrollments') || want('entitlements') || want('payments')) {
    tasks.push(
      (async () => {
        const buildEnrQuery = (cols: string) => {
          let q = supabase!.from('enrollments').select(cols).limit(250);
          if (role === 'student') {
            q = q.eq('student_id', userId);
          } else if (role !== 'parent') {
            q = q.eq('org_id', orgId);
          }
          return q;
        };
        let enrRes = await buildEnrQuery(
          'id, org_id, class_id, student_id, student_name, admission_no, status, requested_at, reviewed_by, reviewed_at, rejection_reason, entitlement_status, entitlement_expires_at, access_code, exemption_reason'
        );
        if (enrRes.error && (enrRes.error.code === '42703' || /column/i.test(enrRes.error.message || ''))) {
          enrRes = await buildEnrQuery(
            'id, org_id, class_id, student_id, status, requested_at, entitlement_status, entitlement_expires_at, exemption_reason'
          );
        }

        let entQuery = supabase!
          .from('entitlements')
          .select('id, org_id, class_id, student_id, status, expires_at, granted_at')
          .limit(250);
        if (role === 'student') {
          entQuery = entQuery.eq('student_id', userId);
        } else if (role !== 'parent') {
          entQuery = entQuery.eq('org_id', orgId);
        }
        const entRes = await entQuery;

        if (enrRes.error) {
          errors.push(`enrollments: ${enrRes.error.message}`);
          return;
        }
        const mapped: Enrollment[] = (
          (enrRes.data as unknown as Array<Record<string, unknown>>) || []
        ).map((row) => ({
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

        if (!entRes.error && Array.isArray(entRes.data)) {
          const byKey = new Map<string, Enrollment>();
          for (const e of mapped) byKey.set(`${e.classId}:${e.studentId}`, e);
          for (const ent of entRes.data as Array<Record<string, unknown>>) {
            const cid = String(ent.class_id || '');
            const sid = String(ent.student_id || '');
            const st = String(ent.status || '');
            if (!cid || !sid || !['active', 'partial', 'exempt'].includes(st)) continue;
            const mappedStatus: Enrollment['entitlementStatus'] =
              st === 'exempt' ? 'exempt' : st === 'partial' ? 'partial' : 'paid';
            const key = `${cid}:${sid}`;
            const existing = byKey.get(key);
            if (existing) {
              if (!['paid', 'exempt'].includes(existing.entitlementStatus)) {
                byKey.set(key, {
                  ...existing,
                  status: 'approved',
                  entitlementStatus: mappedStatus,
                  entitlementExpiresAt: ent.expires_at
                    ? String(ent.expires_at)
                    : existing.entitlementExpiresAt,
                });
              }
            } else {
              byKey.set(key, {
                id: `ent-${String(ent.id)}`,
                orgId: ent.org_id ? String(ent.org_id) : orgId,
                classId: cid,
                studentId: sid,
                studentName: 'Student',
                admissionNo: '',
                status: 'approved',
                requestedAt: String(ent.granted_at || new Date().toISOString()),
                entitlementStatus: mappedStatus,
                entitlementExpiresAt: ent.expires_at ? String(ent.expires_at) : undefined,
              });
            }
          }
          snapshot.enrollments = Array.from(byKey.values());
        } else {
          snapshot.enrollments = mapped;
        }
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

  if (want('payments') || want('enrollments') || want('entitlements')) {
    tasks.push(
      (async () => {
        const buildPayQuery = (cols: string) => {
          let q = supabase!
            .from('payments')
            .select(cols)
            .order('created_at', { ascending: false })
            .limit(150);
          if (role === 'student') {
            q = q.eq('student_id', userId);
          } else if (role !== 'parent') {
            q = q.eq('org_id', orgId);
          }
          return q;
        };
        let payRes = await buildPayQuery(
          'id, org_id, class_id, class_title, payer_name, payer_phone, student_id, student_name, paid_for_other, plan_type, amount_kes, commission_kes, school_share_kes, mpesa_receipt, status, access_code, access_link, created_at, expires_at, refund_reason'
        );
        if (payRes.error && (payRes.error.code === '42703' || /column/i.test(payRes.error.message || ''))) {
          payRes = await buildPayQuery(
            'id, org_id, class_id, payer_phone, student_id, paid_for_other, plan_type, amount_kes, commission_kes, school_share_kes, mpesa_receipt, status, access_code, created_at, expires_at, refund_reason'
          );
        }
        if (payRes.error) {
          errors.push(`payments: ${payRes.error.message}`);
          return;
        }
        snapshot.payments = ((payRes.data as unknown as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          orgId: String(row.org_id || orgId),
          classId: String(row.class_id || ''),
          classTitle: row.class_title ? String(row.class_title) : '',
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

  if (role === 'system_admin' && want('demo_requests')) {
    tasks.push(
      (async () => {
        const { data, error } = await supabase!
          .from('demo_requests')
          .select(
            'id, school_name, contact_name, contact_role, phone, email, student_count, billing_model, notes, status, reviewed_by, reviewed_at, admin_notes, created_at, updated_at'
          )
          .order('created_at', { ascending: false })
          .limit(200);
        if (error) {
          if (!/does not exist|schema cache|PGRST205/i.test(error.message || '')) {
            errors.push(`demo_requests: ${error.message}`);
          }
          return;
        }
        snapshot.demoRequests = ((data as Array<Record<string, unknown>>) || []).map((row) => ({
          id: String(row.id),
          schoolName: String(row.school_name || ''),
          contactName: String(row.contact_name || ''),
          role: String(row.contact_role || 'Principal / Deputy'),
          phone: String(row.phone || ''),
          email: String(row.email || ''),
          studentCount: String(row.student_count || '150–400'),
          model: (row.billing_model as SchoolDemoRequest['model']) || 'School term subscription',
          notes: row.notes ? String(row.notes) : undefined,
          status: (row.status as SchoolDemoRequest['status']) || 'new',
          reviewedBy: row.reviewed_by ? String(row.reviewed_by) : undefined,
          reviewedAt: row.reviewed_at ? String(row.reviewed_at) : undefined,
          adminNotes: row.admin_notes ? String(row.admin_notes) : undefined,
          createdAt: String(row.created_at || new Date().toISOString()),
          updatedAt: row.updated_at ? String(row.updated_at) : undefined,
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
