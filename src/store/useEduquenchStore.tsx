import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { INITIAL_STATE } from '../data/seed';
import {
  computeAttendanceStatus,
  extractMpesaReceipt,
  generateToken,
  sha256Hex,
} from '../lib/verification';
import {
  CODE_RATE_LIMIT_MAX,
  CODE_RATE_LIMIT_WINDOW_MS,
  deriveLiveCode,
  getBrowserDeviceId,
  getCodeRound,
} from '../lib/attendance/codeEngine';
import { broadcastLiveSessionEvent } from '../lib/attendance/liveChannel';
import {
  answerChallengeSchema,
  createChallengeSchema,
  submitCodeSchema,
} from '../lib/schemas/attendance';
import {
  deviceChangeReasonSchema,
  reviewDeviceRequestSchema,
} from '../lib/schemas/device';
import type { DeviceType } from '../lib/device/deviceDetect';
import {
  getDevicePolicyForRole,
  isStaffRole,
  type DevicePolicyMode,
} from '../lib/device/devicePolicy';
import {
  getOrCreateDeviceIdentity,
  rotateSimulatedNewDeviceIdentity,
} from '../lib/device/deviceService';
import {
  clearUserSessionCaches,
  fetchAuthoritativeAccountContext,
  saveAccountPreferences,
  subscribeToAccountContext,
  withTimeout,
  type AccountContextSource,
  type SyncHealthStatus,
} from '../lib/auth/accountContextSync';
import {
  getPermissionsForRole,
  pickPrimaryRole,
  type Permission,
} from '../lib/navigation/navConfig';
import { notifyLocalDeviceRequestChange } from '../lib/device/deviceRequestsRealtime';
import {
  broadcastLocalSync,
  subscribeRealtimeTables,
  type RealtimeSyncStatus,
} from '../lib/realtime/useRealtimeSync';
import { fetchCriticalWorkspaceSnapshot } from '../lib/realtime/workspaceSync';
import { generateSessionNonce } from '../lib/device/deviceToken';
import { eatDateTimeToIso, generateSessionSlots } from '../lib/eatTime';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type {
  ClassSetupInput,
  SchoolSetupInput,
  SessionRescheduleInput,
  SessionScheduleInput,
} from '../lib/schemas/setup';
import {
  normalizeKenyanPhone,
  type InvitationCreateInput,
  type InvitationRequestInput,
} from '../lib/schemas/invitations';
import {
  buildPendingSignUpPayload,
  completeRoleOnboarding,
  finalizePendingSignUpIfNeeded,
} from '../lib/auth/authService';
import {
  enrollChildSchema,
  generateStudentInviteCode,
  isStrictClassLevelMatch,
  parentCoursePaymentSchema,
  studentCodeLoginSchema,
  type EnrollChildInput,
  type ParentCoursePaymentInput,
} from '../lib/schemas/parentEnrollment';
import {
  createTeacherSchema,
  generateTeacherLoginCode,
  teacherCodeLoginSchema,
  type CreateTeacherInput,
} from '../lib/schemas/teacherOnboarding';
import {
  isEmailNotConfirmedError,
  isKenyanPhoneIdentifier,
  mapSupabaseAuthError,
  otpRequestSchema,
  otpVerifySchema,
  roleSignUpSchema,
  signInCredentialsSchema,
  type RoleSignUpInput,
} from '../lib/schemas/auth';
import { getDashboardRouteForRole } from '../lib/navigation/navConfig';
import { createOverrideSchema } from '../lib/schemas/override';
import { getEffectiveAttendanceStatus } from '../lib/attendance/effectiveStatus';
import { hasActiveClassAccess } from '../lib/dashboard/dashboardService';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  announcementSchema,
  buildNotificationIdempotencyKey,
  markAllNotificationsReadRemote,
  markNotificationReadRemote,
  reminderScheduleSchema,
  sendEmailViaBackend,
  shouldDeliverInApp,
  type AnnouncementInput,
} from '../lib/notifications/notificationService';
import type {
  AppState,
  AttendanceEvent,
  AttendanceEventType,
  AttendanceOverride,
  AttendanceRule,
  AttendanceStatus,
  ChatMessage,
  ClassCourse,
  ClassSession,
  DeviceChangeRequest,
  DeviceRecord,
  Enrollment,
  FeePlanType,
  InvitationLink,
  NotificationDeliveryLog,
  NotificationItem,
  NotificationPreferences,
  NotificationSchedule,
  Organization,
  PaymentRecord,
  Profile,
  ReportExportRecord,
  DemoRequestStatus,
  SchoolDemoRequest,
  UserRole,
} from '../types/eduquench';

const STORAGE_KEY = 'eduquench-state-v2';
const SESSION_KEY = 'eduquench-session-v2';

interface SessionUser {
  userId: string;
  activeRole: UserRole;
  activeOrgId: string;
}

interface ActionResult {
  ok: boolean;
  message: string;
  code?: string;
}

export interface JoinSessionResult extends ActionResult {
  meetingUrl?: string;
  joinToken?: string;
}

export interface InvitationPreview {
  valid: boolean;
  reason?: 'not_found' | 'revoked' | 'expired' | 'max_uses_reached' | 'class_unavailable';
  linkId?: string;
  orgId?: string;
  schoolName?: string;
  classId?: string;
  classTitle?: string;
  subject?: string;
  academicLevel?: string;
  scheduleSummary?: string;
  expiresAt?: string;
  usesRemaining?: number | null;
}

export interface CreateInvitationResult extends ActionResult {
  token?: string;
  url?: string;
  link?: InvitationLink;
}

export interface DeviceBindingStatus {
  status:
    | 'checking'
    | 'registered'
    | 'matched'
    | 'flexible_allowed'
    | 'pending_approval'
    | 'rejected'
    | 'none';
  policy?: DevicePolicyMode;
  deviceName?: string;
  deviceType?: DeviceType;
  browserName?: string;
  osName?: string;
  cookieSynced?: boolean;
  reasonSubmitted?: boolean;
  primaryDeviceName?: string;
  requestId?: string;
  message?: string;
  checkedAt?: string;
}

export interface AuthActionResult extends ActionResult {
  role?: UserRole;
  dashboardRoute?: string;
  needsEmailConfirm?: boolean;
  availableRoles?: UserRole[];
}

interface EduquenchContextValue {
  state: AppState;
  session: SessionUser | null;
  currentUser: Profile | null;
  deviceStatus: DeviceBindingStatus;
  isLiveAuth: boolean;
  syncStatus: SyncHealthStatus;
  lastSyncedAt: string | null;
  accountContextSource: AccountContextSource;
  accountContextError: string | null;
  authorizedRoles: UserRole[];
  authorizedPermissions: Permission[];
  realtimeStatus: RealtimeSyncStatus;
  refreshAccountContext: () => Promise<void>;
  refreshWorkspaceData: (table?: string) => Promise<void>;
  signInAsDemo: (role: UserRole) => void;
  signInWithEmail: (email: string, password: string) => Promise<ActionResult>;
  signInWithIdentifier: (
    identifier: string,
    password: string,
    expectedRole?: UserRole
  ) => Promise<AuthActionResult>;
  requestSignInOtp: (identifier: string) => Promise<AuthActionResult>;
  verifySignInOtp: (
    identifier: string,
    token: string,
    expectedRole?: UserRole
  ) => Promise<AuthActionResult>;
  signInWithGoogle: () => Promise<ActionResult>;
  resetPassword: (email: string) => Promise<ActionResult>;
  resendConfirmationEmail: (email: string) => Promise<ActionResult>;
  signUpWithRole: (input: RoleSignUpInput) => Promise<AuthActionResult>;
  signInStudentByCode: (inviteCode: string, admissionNo: string) => Promise<AuthActionResult>;
  signInTeacherByCode: (teacherCode: string, passcode: string) => Promise<AuthActionResult>;
  createTeacherAccount: (input: CreateTeacherInput) => Promise<
    ActionResult & {
      teacher?: {
        id: string;
        orgId: string;
        fullName: string;
        email: string;
        phone: string;
        subject: string;
        teacherLoginCode: string;
        passcode: string;
      };
      mode?: 'live' | 'preview';
    }
  >;
  updateTeacherAccount: (input: {
    teacherId: string;
    fullName: string;
    phone: string;
    email?: string;
    subject?: string;
  }) => Promise<ActionResult>;
  deleteTeacherAccount: (teacherId: string) => Promise<ActionResult>;
  enrollChildByParent: (input: EnrollChildInput) => Promise<
    ActionResult & {
      student?: {
        id: string;
        fullName: string;
        admissionNo: string;
        classLevel: string;
        orgId: string;
        inviteCode: string;
      };
      availableClassIds?: string[];
      mode?: 'live' | 'preview';
    }
  >;
  payCoursesForChild: (input: ParentCoursePaymentInput) => Promise<
    ActionResult & {
      receipt?: string;
      totalAmountKES?: number;
      unlockedCount?: number;
      mode?: 'live' | 'preview';
    }
  >;
  signUpStudent: (input: {
    fullName: string;
    email: string;
    password?: string;
    phone: string;
    admissionNo: string;
    guardianName?: string;
    guardianPhone?: string;
    isMinor: boolean;
    schoolCode: string;
  }) => Promise<ActionResult>;
  signOut: () => Promise<void>;
  switchRole: (role: UserRole) => void;
  toggleSessionWindow: (sessionId: string, open: boolean) => void;
  getLiveSessionCode: (sessionId: string) => Promise<{
    ok: boolean;
    windowOpen: boolean;
    code?: string;
    round: number;
    secondsRemaining: number;
    progressPct: number;
    roundSubmissions: number;
  }>;
  dispatchRandomChallenge: (
    sessionId: string,
    prompt: string,
    type: 'tap' | 'question' | 'optional_selfie',
    options?: { correctAnswer?: string; durationSeconds?: number }
  ) => Promise<ActionResult>;
  submitRotatingCode: (sessionId: string, code: string) => Promise<ActionResult>;
  answerChallenge: (
    challengeId: string,
    options?: { answerText?: string; selfieConsent?: boolean }
  ) => Promise<ActionResult>;
  markChallengeMissed: (challengeId: string) => void;
  recordStudentJoin: (sessionId: string) => Promise<JoinSessionResult>;
  ensureStudentDeviceRegistered: () => Promise<DeviceBindingStatus>;
  verifyCurrentDeviceForAction: (
    action: 'join_session' | 'submit_rotating_code' | 'answer_challenge',
    sessionId?: string
  ) => Promise<ActionResult>;
  submitManualDeviceChangeRequest: (reason: string, customDeviceName?: string) => Promise<ActionResult>;
  reviewDeviceChangeRequest: (
    requestId: string,
    decision: 'approved' | 'rejected',
    note?: string
  ) => Promise<ActionResult>;
  simulateNewDevice: () => Promise<ActionResult>;
  submitConnectionClaim: (sessionId: string, note: string) => void;
  requestDeviceChange: (classId: string, newDevice: string, reason: string) => void;
  initiateDarajaPayment: (input: {
    classId: string;
    planType: FeePlanType;
    phone: string;
    amountKES: number;
    beneficiaryName?: string;
  }) => Promise<ActionResult>;
  lookupPastedSms: (rawText: string) => ActionResult;
  requestRefund: (paymentId: string, reason: string) => void;
  approveRefundStage: (paymentId: string, stage: 'teacher' | 'system_admin') => void;
  overrideAttendance: (
    recordId: string,
    status: AttendanceStatus,
    reason: string
  ) => Promise<ActionResult>;
  resolveReview: (reviewId: string, decision: 'approved' | 'rejected', note: string) => void;
  updateClassRules: (classId: string, patch: Partial<AttendanceRule>) => void;
  grantExemption: (classId: string, studentName: string, admissionNo: string, reason: string) => void;
  approveOrganization: (
    orgId: string,
    status: 'approved' | 'suspended',
    reason?: string
  ) => Promise<ActionResult>;
  updateDemoRequestStatus: (
    demoId: string,
    status: DemoRequestStatus,
    adminNotes?: string
  ) => Promise<ActionResult>;
  updateOrgSettings: (orgId: string, patch: { smsBudgetKES?: number; brandLabel?: string; whatsappEnabled?: boolean }) => void;
  sendChatMessage: (input: {
    classId: string;
    channel: ChatMessage['channel'];
    body: string;
    attachmentName?: string;
  }) => ActionResult;
  togglePinMessage: (messageId: string) => void;
  deleteMessage: (messageId: string) => void;
  issueCertificate: (studentId: string, classId: string) => ActionResult;
  revokeCertificate: (certId: string) => void;
  logExport: (reportName: string, format: 'CSV' | 'PDF') => void;
  recordReportExport: (input: {
    reportType: string;
    reportName: string;
    format: 'CSV' | 'PDF';
    classId?: string;
    classTitle?: string;
    programName?: string;
    periodLabel?: string;
    rowCount: number;
    filename: string;
  }) => Promise<void>;
  verifyAuditChain: () => Promise<{ valid: boolean; checked: number; brokenAtSeq?: number }>;
  toggleNotificationPref: (channel: keyof Profile['notificationsEnabled']) => void;
  updateNotificationPreferences: (patch: Partial<NotificationPreferences>) => void;
  markNotificationRead: (notificationId: string) => void;
  markNotificationsRead: () => void;
  sendAnnouncement: (input: AnnouncementInput) => Promise<ActionResult>;
  scheduleSessionReminders: (
    sessionId: string,
    offsets: number[],
    includeEmail: boolean
  ) => Promise<ActionResult>;
  resetDemoData: () => void;
  switchActiveOrg: (orgId: string) => void;
  createSchool: (input: SchoolSetupInput) => Promise<ActionResult>;
  updateSchool: (orgId: string, input: SchoolSetupInput) => Promise<ActionResult>;
  createClass: (input: ClassSetupInput) => Promise<ActionResult>;
  updateClass: (classId: string, input: ClassSetupInput) => Promise<ActionResult>;
  updateLessonDetails: (
    classId: string,
    patch: {
      title: string;
      subject: string;
      scheduleSummary: string;
      meetingPlatform: ClassCourse['meetingPlatform'];
      meetingUrl: string;
    }
  ) => Promise<ActionResult>;
  archiveClass: (classId: string) => Promise<ActionResult>;
  restoreClass: (classId: string) => Promise<ActionResult>;
  deleteClass: (classId: string) => Promise<ActionResult>;
  createSessions: (classId: string, input: SessionScheduleInput) => Promise<ActionResult>;
  rescheduleSession: (sessionId: string, input: SessionRescheduleInput) => Promise<ActionResult>;
  cancelSession: (sessionId: string, reason: string) => Promise<ActionResult>;
  restoreSession: (sessionId: string) => Promise<ActionResult>;
  createInvitationLink: (
    classId: string,
    input: InvitationCreateInput
  ) => Promise<CreateInvitationResult>;
  revokeInvitationLink: (linkId: string) => Promise<ActionResult>;
  validateInvitationToken: (token: string) => Promise<InvitationPreview>;
  submitInvitationRequest: (
    token: string,
    input: InvitationRequestInput
  ) => Promise<ActionResult>;
  reviewEnrollmentRequest: (
    enrollmentId: string,
    decision: 'approved' | 'rejected',
    reason?: string
  ) => Promise<ActionResult>;
}

const EduquenchContext = createContext<EduquenchContextValue | null>(null);

function loadState(): AppState {
  try {
    // Purge legacy v1 demo/test cache so browsers start with clean official state
    localStorage.removeItem('eduquench-state-v1');
    localStorage.removeItem('eduquench-session-v1');
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState;
      if (parsed && Array.isArray(parsed.organizations) && Array.isArray(parsed.profiles)) {
        const normalizedClasses: ClassCourse[] = (parsed.classes || []).map((cls) => ({
          ...cls,
          subject: cls.subject || (cls.title.includes('—') ? cls.title.split('—')[1].trim() : 'General'),
          academicLevel: cls.academicLevel || (cls.title.match(/(Grade\s+\d+|Form\s+\d+)/i)?.[0] ?? 'Grade 9'),
          teacherIds:
            Array.isArray(cls.teacherIds) && cls.teacherIds.length > 0
              ? cls.teacherIds
              : cls.teacherId
                ? [cls.teacherId]
                : [],
        }));
        const normalizedLinks: InvitationLink[] =
          Array.isArray(parsed.invitationLinks) && parsed.invitationLinks.length > 0
            ? parsed.invitationLinks
            : INITIAL_STATE.invitationLinks;
        const normalizedEnrollments: Enrollment[] = (parsed.enrollments || []).map((enr) => {
          if (enr.orgId) return enr;
          const cls = normalizedClasses.find((c) => c.id === enr.classId);
          return { ...enr, orgId: cls?.orgId || '' };
        });
        return {
          ...parsed,
          classes: normalizedClasses,
          enrollments: normalizedEnrollments,
          invitationLinks: normalizedLinks,
          overrides: Array.isArray(parsed.overrides) ? parsed.overrides : INITIAL_STATE.overrides,
          attendanceEvents: Array.isArray(parsed.attendanceEvents)
            ? parsed.attendanceEvents
            : INITIAL_STATE.attendanceEvents,
          devices: Array.isArray(parsed.devices) ? parsed.devices : INITIAL_STATE.devices,
          deviceChangeRequests: Array.isArray(parsed.deviceChangeRequests)
            ? parsed.deviceChangeRequests
            : INITIAL_STATE.deviceChangeRequests,
          reportExports: Array.isArray(parsed.reportExports)
            ? parsed.reportExports
            : INITIAL_STATE.reportExports,
          notificationPreferences:
            parsed.notificationPreferences && typeof parsed.notificationPreferences === 'object'
              ? parsed.notificationPreferences
              : INITIAL_STATE.notificationPreferences,
          notificationDeliveryLogs: Array.isArray(parsed.notificationDeliveryLogs)
            ? parsed.notificationDeliveryLogs
            : INITIAL_STATE.notificationDeliveryLogs,
          notificationSchedules: Array.isArray(parsed.notificationSchedules)
            ? parsed.notificationSchedules
            : INITIAL_STATE.notificationSchedules,
        };
      }
    }
  } catch {
    // Use seed
  }
  return INITIAL_STATE;
}

function loadSession(): SessionUser | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) return JSON.parse(raw) as SessionUser;
  } catch {
    // Ignore
  }
  return null;
}

function syncHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0') +
    (((h1 ^ h2) >>> 0).toString(16).padStart(8, '0'))
  );
}

function appendAudit(
  prevState: AppState,
  entry: {
    orgId: string;
    actorId?: string;
    actorName: string;
    actorRole: UserRole | 'system';
    action: string;
    target: string;
    classId?: string;
    sessionId?: string;
    studentId?: string;
    oldValue?: string;
    newValue?: string;
    reason?: string;
  }
) {
  const last = prevState.auditLog[prevState.auditLog.length - 1];
  const prevHash = last ? last.hash : '000000000000000000000000';
  const seq = last ? last.seq + 1 : 1;
  const timestamp = new Date().toISOString();
  const payload = JSON.stringify({
    seq,
    action: entry.action,
    target: entry.target,
    actorName: entry.actorName,
    newValue: entry.newValue || '',
    timestamp,
    prev: prevHash,
  });
  const hash = syncHash(payload);
  return [
    ...prevState.auditLog,
    {
      id: `aud-${seq}-${Date.now()}`,
      seq,
      ...entry,
      timestamp,
      prevHash,
      hash,
    },
  ];
}

export const EduquenchProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(() => loadState());
  const [session, setSession] = useState<SessionUser | null>(() => loadSession());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  useEffect(() => {
    try {
      if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // Ignore
    }
  }, [session]);

  // Compute real SHA-256 hash for any seeded invitation link on first mount
  useEffect(() => {
    const needsHash = state.invitationLinks.filter(
      (link) => link.tokenHash === 'pending-init' && Boolean(link.shareToken)
    );
    if (needsHash.length === 0) return;

    let cancelled = false;
    void Promise.all(
      needsHash.map(async (link) => ({
        id: link.id,
        hash: await sha256Hex(link.shareToken!),
      }))
    ).then((pairs) => {
      if (cancelled) return;
      const hashMap = new Map(pairs.map((p) => [p.id, p.hash]));
      setState((prev) => ({
        ...prev,
        invitationLinks: prev.invitationLinks.map((link) => {
          const nextHash = hashMap.get(link.id);
          return nextHash ? { ...link, tokenHash: nextHash } : link;
        }),
      }));
    });

    return () => {
      cancelled = true;
    };
  }, [state.invitationLinks]);

  const [isLiveAuth, setIsLiveAuth] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncHealthStatus>(() =>
    isSupabaseConfigured() ? 'syncing' : 'local'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [accountContextSource, setAccountContextSource] = useState<AccountContextSource>('local');
  const [accountContextError, setAccountContextError] = useState<string | null>(null);

  const hydrateInFlightRef = useRef<{
    userId: string;
    promise: Promise<
      | {
          ok: true;
          orgId: string;
          role: UserRole;
          availableRoles: UserRole[];
          memberships: Array<{ orgId: string; role: UserRole }>;
        }
      | { ok: false; error: string }
    >;
  } | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);

  const hydrateFromSupabaseUser = useCallback(
    async (
      user: { id: string; email?: string; user_metadata?: Record<string, unknown> },
      expectedRole?: UserRole
    ): Promise<
      | {
          orgId: string;
          role: UserRole;
          availableRoles: UserRole[];
          roleMismatch?: boolean;
          error?: string;
        }
      | undefined
    > => {
      let inFlight = hydrateInFlightRef.current;
      if (!inFlight || inFlight.userId !== user.id) {
        const promise = (async (): Promise<
          | {
              ok: true;
              orgId: string;
              role: UserRole;
              availableRoles: UserRole[];
              memberships: Array<{ orgId: string; role: UserRole }>;
            }
          | { ok: false; error: string }
        > => {
          setSyncStatus(
            typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'syncing'
          );
          let result = await fetchAuthoritativeAccountContext(user);

          if (!result.ok || !result.context) {
            const errMsg = result.error || 'Unable to verify account memberships.';
            setAccountContextError(errMsg);
            setSyncStatus(
              typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error'
            );
            return { ok: false, error: errMsg };
          }

          // If the user confirmed their email after signing up, finish creating their
          // authoritative `profiles` + `memberships` rows on first login.
          if (result.context.memberships.length === 0) {
            const pendingResult = await finalizePendingSignUpIfNeeded(user);
            if (pendingResult?.ok) {
              const refreshed = await fetchAuthoritativeAccountContext(user);
              if (refreshed.ok && refreshed.context) {
                result = refreshed;
              }
            } else if (pendingResult && !pendingResult.ok) {
              setAccountContextError(pendingResult.error || 'Account setup is incomplete.');
            }
          }

          const ctx = result.context;
          if (!ctx) {
            return { ok: false, error: 'Unable to load account context.' };
          }
          const availableRoles = Array.from(new Set(ctx.memberships.map((m) => m.role)));
          const isSysAdmin = ctx.memberships.some((m) => m.role === 'system_admin');
          const preferredRole = ctx.preferences?.activeRole || null;
          const preferredOrg = ctx.preferences?.activeOrgId || null;

          let chosen = pickPrimaryRole(ctx.memberships);

          if (preferredRole) {
            const holdsPreferred =
              isSysAdmin ||
              ctx.memberships.some(
                (m) => m.role === preferredRole && (!preferredOrg || m.orgId === preferredOrg)
              );
            if (holdsPreferred) {
              chosen = {
                role: preferredRole,
                orgId:
                  preferredOrg ||
                  ctx.memberships.find((m) => m.role === preferredRole)?.orgId ||
                  chosen.orgId,
              };
            }
          } else if (
            preferredOrg &&
            (isSysAdmin || ctx.memberships.some((m) => m.orgId === preferredOrg))
          ) {
            chosen = { ...chosen, orgId: preferredOrg };
          }

          hydratedUserIdRef.current = ctx.userId;
          setIsLiveAuth(true);
          setAccountContextSource(ctx.source);
          if (ctx.memberships.length > 0) {
            setAccountContextError(null);
          }
          setLastSyncedAt(ctx.syncedAt);
          setSyncStatus('synced');

          // Merge authoritative backend organizations & profile without creating duplicates
          setState((prev) => {
            const nextOrgs = [...prev.organizations];
            for (const org of ctx.organizations) {
              const idx = nextOrgs.findIndex((o) => o.id === org.id);
              if (idx >= 0) nextOrgs[idx] = org;
              else nextOrgs.unshift(org);
            }

            const nextProfiles = [...prev.profiles];
            if (ctx.profile) {
              const pIdx = nextProfiles.findIndex((p) => p.id === ctx.profile!.id);
              if (pIdx >= 0) {
                nextProfiles[pIdx] = {
                  ...nextProfiles[pIdx],
                  ...ctx.profile,
                  roles: ctx.memberships.length > 0 ? ctx.memberships : nextProfiles[pIdx].roles,
                };
              } else {
                nextProfiles.unshift(ctx.profile);
              }
            }

            return {
              ...prev,
              organizations: nextOrgs,
              profiles: nextProfiles,
              lastUpdatedAt: ctx.syncedAt,
            };
          });

          setSession({
            userId: ctx.userId,
            activeRole: chosen.role,
            activeOrgId: chosen.orgId,
          });

          // Apply account-level reading & theme preferences across devices
          if (ctx.preferences) {
            try {
              if (ctx.preferences.theme) {
                localStorage.setItem('eduquench-theme', ctx.preferences.theme);
                document.documentElement.classList.toggle('dark', ctx.preferences.theme === 'dark');
              }
              if (ctx.preferences.fontPref) {
                localStorage.setItem('eduquench-font', ctx.preferences.fontPref);
                if (ctx.preferences.fontPref === 'system') {
                  document.documentElement.setAttribute('data-font', 'system');
                } else {
                  document.documentElement.removeAttribute('data-font');
                }
              }
              if (ctx.preferences.fontScale) {
                localStorage.setItem('eduquench-font-scale', ctx.preferences.fontScale);
                if (ctx.preferences.fontScale === 'default') {
                  document.documentElement.removeAttribute('data-font-scale');
                } else {
                  document.documentElement.setAttribute(
                    'data-font-scale',
                    ctx.preferences.fontScale
                  );
                }
              }
            } catch {
              // Ignore storage restrictions
            }
          }
          return {
            ok: true,
            orgId: chosen.orgId,
            role: chosen.role,
            availableRoles,
            memberships: ctx.memberships,
          };
        })().finally(() => {
          if (hydrateInFlightRef.current?.userId === user.id) {
            hydrateInFlightRef.current = null;
          }
        });
        inFlight = { userId: user.id, promise };
        hydrateInFlightRef.current = inFlight;
      }

      const raw = await inFlight.promise;
      if (!raw.ok) {
        return {
          orgId: '',
          role: 'student',
          availableRoles: [],
          error: raw.error,
        };
      }

      const isSysAdmin = raw.memberships.some((m) => m.role === 'system_admin');
      if (expectedRole && raw.memberships.length > 0) {
        const matchingExpected = raw.memberships.find((m) => m.role === expectedRole);
        if (matchingExpected) {
          if (matchingExpected.role !== raw.role || matchingExpected.orgId !== raw.orgId) {
            setSession({
              userId: user.id,
              activeRole: matchingExpected.role,
              activeOrgId: matchingExpected.orgId,
            });
          }
          return {
            orgId: matchingExpected.orgId,
            role: matchingExpected.role,
            availableRoles: raw.availableRoles,
          };
        }
        if (isSysAdmin) {
          if (raw.role !== 'system_admin') {
            setSession({
              userId: user.id,
              activeRole: 'system_admin',
              activeOrgId: raw.orgId,
            });
          }
          return {
            orgId: raw.orgId,
            role: 'system_admin',
            availableRoles: raw.availableRoles,
          };
        }
        return {
          orgId: raw.orgId,
          role: raw.role,
          availableRoles: raw.availableRoles,
          roleMismatch: true,
        };
      }

      return {
        orgId: raw.orgId,
        role: raw.role,
        availableRoles: raw.availableRoles,
      };
    },
    []
  );

  const refreshAccountContext = useCallback(async () => {
    if (!supabase || !isSupabaseConfigured()) {
      setSyncStatus('local');
      return;
    }
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      await hydrateFromSupabaseUser(data.user);
    }
  }, [hydrateFromSupabaseUser]);

  // Keep Supabase browser session, authoritative profile/roles, and Realtime account sync active
  useEffect(() => {
    if (!supabase || !isSupabaseConfigured()) {
      setSyncStatus('local');
      return;
    }

    let unsubscribeAccount: (() => void) | null = null;
    let subscribedUserId: string | null = null;
    let deferredTimer: number | null = null;

    const clearDeferred = () => {
      if (deferredTimer !== null) {
        window.clearTimeout(deferredTimer);
        deferredTimer = null;
      }
    };

    const attachUser = (
      user: {
        id: string;
        email?: string;
        user_metadata?: Record<string, unknown>;
      },
      options?: { forceHydrate?: boolean }
    ) => {
      if (options?.forceHydrate || hydratedUserIdRef.current !== user.id) {
        void hydrateFromSupabaseUser(user);
      }
      if (subscribedUserId === user.id && unsubscribeAccount) {
        return;
      }
      if (unsubscribeAccount) unsubscribeAccount();
      subscribedUserId = user.id;
      unsubscribeAccount = subscribeToAccountContext(user.id, () => {
        void hydrateFromSupabaseUser(user);
      });
    };

    void supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) {
        attachUser(data.session.user);
      } else {
        setIsLiveAuth(false);
        setSyncStatus('local');
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') {
        clearDeferred();
        subscribedUserId = null;
        hydratedUserIdRef.current = null;
        hydrateInFlightRef.current = null;
        if (unsubscribeAccount) {
          unsubscribeAccount();
          unsubscribeAccount = null;
        }
        setIsLiveAuth(false);
        setSession(null);
        setLastSyncedAt(null);
        setAccountContextSource('local');
        setAccountContextError(null);
        setSyncStatus('local');
        clearUserSessionCaches({ storageKey: STORAGE_KEY, sessionKey: SESSION_KEY });
        return;
      }

      const nextUser = nextSession?.user;
      if (!nextUser) return;

      // Avoid deadlocking Supabase's internal navigator.locks auth lock by never
      // invoking RPC/table/Realtime calls synchronously inside onAuthStateChange.
      if (event === 'TOKEN_REFRESHED' && subscribedUserId === nextUser.id) {
        return;
      }
      clearDeferred();
      deferredTimer = window.setTimeout(() => {
        deferredTimer = null;
        attachUser(nextUser, { forceHydrate: event === 'USER_UPDATED' });
      }, 0);
    });

    const onOnline = () => {
      void refreshAccountContext();
    };
    const onOffline = () => {
      if (isSupabaseConfigured()) setSyncStatus('offline');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      clearDeferred();
      if (unsubscribeAccount) unsubscribeAccount();
      listener.subscription.unsubscribe();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [hydrateFromSupabaseUser, refreshAccountContext]);

  const [deviceStatus, setDeviceStatus] = useState<DeviceBindingStatus>({ status: 'none' });
  const [sessionNonce] = useState<string>(() => generateSessionNonce());

  const currentUser = session
    ? state.profiles.find((p) => p.id === session.userId) ?? null
    : null;

  const authorizedRoles: UserRole[] = currentUser
    ? Array.from(
        new Set(
          currentUser.roles.some((r) => r.role === 'system_admin')
            ? (['system_admin', 'school_admin', 'teacher', 'assistant', 'student', 'parent'] as UserRole[])
            : currentUser.roles.map((r) => r.role)
        )
      )
    : session
      ? [session.activeRole]
      : [];

  const authorizedPermissions: Permission[] = session
    ? getPermissionsForRole(session.activeRole)
    : [];

  // Flexible Staff Device Logger (Teachers, Assistants, School Admins, System Admins)
  // Never blocks access and never creates device change requests — logs device for security visibility.
  const recordStaffDeviceAccess = useCallback(async (): Promise<DeviceBindingStatus> => {
    if (!session || !currentUser) {
      const idle: DeviceBindingStatus = { status: 'none' };
      setDeviceStatus(idle);
      return idle;
    }

    const identity = await getOrCreateDeviceIdentity();
    const orgId = session.activeOrgId || 'org-1';
    const userId = currentUser.id;
    const nowIso = new Date().toISOString();

    // Mirror to Supabase RPC when connected with real UUIDs (server verifies role from public.memberships)
    if (
      supabase &&
      isSupabaseConfigured() &&
      /^[0-9a-f-]{36}$/i.test(orgId) &&
      /^[0-9a-f-]{36}$/i.test(userId)
    ) {
      void supabase.rpc('register_or_verify_device', {
        p_org_id: orgId,
        p_device_token: identity.token,
        p_device_name: identity.deviceName,
        p_user_agent: identity.userAgent,
        p_session_nonce: sessionNonce,
      });
    }

    // Record or refresh staff device silently in local state for security logs (never primary-locked)
    if (isStaffRole(session.activeRole)) {
      setState((prev) => {
        const existing = (prev.devices || []).find(
          (d) =>
            d.orgId === orgId &&
            d.userId === userId &&
            d.deviceTokenHash === identity.tokenHash
        );
        if (existing) {
          return {
            ...prev,
            devices: prev.devices.map((d) =>
              d.id === existing.id
                ? {
                    ...d,
                    isActive: true,
                    deviceName: identity.deviceName,
                    userAgent: identity.userAgent,
                    activeSessionId: sessionNonce,
                    lastUsedAt: nowIso,
                  }
                : d
            ),
          };
        }
        const staffDevice: DeviceRecord = {
          id: `dev-staff-${Date.now()}`,
          orgId,
          userId,
          deviceTokenHash: identity.tokenHash,
          deviceName: identity.deviceName,
          userAgent: identity.userAgent,
          isPrimary: false,
          isActive: true,
          activeSessionId: sessionNonce,
          lastUsedAt: nowIso,
          createdAt: nowIso,
        };
        return {
          ...prev,
          devices: [staffDevice, ...(prev.devices || [])],
          auditLog: appendAudit(prev, {
            orgId,
            actorName: currentUser.fullName,
            actorRole: session.activeRole,
            action: 'device.staff_login_logged',
            target: identity.deviceName,
            newValue: 'flexible staff access (no approval required)',
          }),
          lastUpdatedAt: nowIso,
        };
      });
    }

    const flexible: DeviceBindingStatus = {
      status: 'flexible_allowed',
      policy: 'flexible_multi_device',
      deviceName: identity.deviceName,
      deviceType: identity.deviceType,
      browserName: identity.browserName,
      osName: identity.osName,
      cookieSynced: identity.cookieSynced,
      message: 'Flexible staff access enabled — you can work from any device without approval.',
      checkedAt: nowIso,
    };
    setDeviceStatus(flexible);
    return flexible;
  }, [currentUser, session, sessionNonce]);

  const ensureStudentDeviceRegistered = useCallback(async (): Promise<DeviceBindingStatus> => {
    if (!session || !currentUser) {
      const idle: DeviceBindingStatus = { status: 'none' };
      setDeviceStatus(idle);
      return idle;
    }

    // STEP 1: Check user role policy FIRST — teachers/admins bypass strict binding entirely
    const policy = getDevicePolicyForRole(session.activeRole);
    if (!policy.requiresPrimaryDevice) {
      return recordStaffDeviceAccess();
    }

    setDeviceStatus((prev) =>
      prev.status === 'none' || prev.status === 'flexible_allowed'
        ? { status: 'checking', policy: 'strict_single_device', message: 'Detecting your current device…' }
        : prev
    );

    const identity = await getOrCreateDeviceIdentity();
    const orgId = session.activeOrgId || 'org-1';
    const userId = currentUser.id;
    const nowIso = new Date().toISOString();

    // Server-side Postgres RPC when Supabase is connected and org/user are UUIDs
    if (
      supabase &&
      isSupabaseConfigured() &&
      /^[0-9a-f-]{36}$/i.test(orgId) &&
      /^[0-9a-f-]{36}$/i.test(userId)
    ) {
      const { data, error } = await supabase.rpc('register_or_verify_device', {
        p_org_id: orgId,
        p_device_token: identity.token,
        p_device_name: identity.deviceName,
        p_user_agent: identity.userAgent,
        p_session_nonce: sessionNonce,
      });
      if (!error && data && typeof data === 'object') {
        const res = data as {
          ok?: boolean;
          status?: DeviceBindingStatus['status'];
          policy?: DevicePolicyMode;
          device_name?: string;
          primary_device_name?: string;
          request_id?: string;
          message?: string;
        };
        const nextStatus: DeviceBindingStatus = {
          status: res.status || (res.ok ? 'matched' : 'pending_approval'),
          policy: res.policy || (res.status === 'flexible_allowed' ? 'flexible_multi_device' : 'strict_single_device'),
          deviceName: res.device_name || identity.deviceName,
          deviceType: identity.deviceType,
          browserName: identity.browserName,
          osName: identity.osName,
          cookieSynced: identity.cookieSynced,
          primaryDeviceName: res.primary_device_name,
          requestId: res.request_id,
          message: res.message,
          checkedAt: nowIso,
        };
        setDeviceStatus(nextStatus);
        return nextStatus;
      }
    }

    // Check existing active primary device in local state
    const existingPrimary = (state.devices || []).find(
      (d) => d.orgId === orgId && d.userId === userId && d.isPrimary && d.isActive
    );

    if (!existingPrimary) {
      const newDevice: DeviceRecord = {
        id: `dev-${Date.now()}`,
        orgId,
        userId,
        deviceTokenHash: identity.tokenHash,
        deviceName: identity.deviceName,
        userAgent: identity.userAgent,
        isPrimary: true,
        isActive: true,
        activeSessionId: sessionNonce,
        lastUsedAt: nowIso,
        createdAt: nowIso,
      };
      setState((prev) => {
        const alreadyHas = (prev.devices || []).some(
          (d) => d.orgId === orgId && d.userId === userId && d.isPrimary && d.isActive
        );
        if (alreadyHas) return prev;
        return {
          ...prev,
          devices: [newDevice, ...(prev.devices || [])],
          profiles: prev.profiles.map((p) =>
            p.id === userId ? { ...p, registeredDevice: identity.deviceName } : p
          ),
          auditLog: appendAudit(prev, {
            orgId,
            actorName: currentUser.fullName,
            actorRole: 'student',
            action: 'device.registered_primary',
            target: identity.deviceName,
            newValue: `SHA-256 ${identity.tokenHash.slice(0, 12)}…`,
          }),
          lastUpdatedAt: nowIso,
        };
      });
      const registered: DeviceBindingStatus = {
        status: 'registered',
        deviceName: identity.deviceName,
        deviceType: identity.deviceType,
        browserName: identity.browserName,
        osName: identity.osName,
        cookieSynced: identity.cookieSynced,
        primaryDeviceName: identity.deviceName,
        message: 'This device is registered as your primary Eduquench device.',
        checkedAt: nowIso,
      };
      setDeviceStatus(registered);
      return registered;
    }

    // Primary device matches current browser token hash
    if (existingPrimary.deviceTokenHash === identity.tokenHash) {
      setState((prev) => ({
        ...prev,
        devices: (prev.devices || []).map((d) =>
          d.id === existingPrimary.id
            ? { ...d, lastUsedAt: nowIso, activeSessionId: sessionNonce }
            : d
        ),
      }));
      const matched: DeviceBindingStatus = {
        status: 'matched',
        deviceName: existingPrimary.deviceName,
        deviceType: identity.deviceType,
        browserName: identity.browserName,
        osName: identity.osName,
        cookieSynced: identity.cookieSynced,
        primaryDeviceName: existingPrimary.deviceName,
        message: 'Verified primary device.',
        checkedAt: nowIso,
      };
      setDeviceStatus(matched);
      return matched;
    }

    // Mismatch — check if rejected or already pending
    const existingReq = (state.deviceChangeRequests || []).find(
      (r) =>
        r.orgId === orgId &&
        r.userId === userId &&
        r.requestedDeviceTokenHash === identity.tokenHash
    );

    if (existingReq?.status === 'rejected') {
      const rej: DeviceBindingStatus = {
        status: 'rejected',
        deviceName: identity.deviceName,
        deviceType: identity.deviceType,
        browserName: identity.browserName,
        osName: identity.osName,
        cookieSynced: identity.cookieSynced,
        primaryDeviceName: existingPrimary.deviceName,
        requestId: existingReq.id,
        message: 'This device was rejected by your teacher. Sign in from your registered primary device.',
        checkedAt: nowIso,
      };
      setDeviceStatus(rej);
      return rej;
    }

    let reqId = existingReq?.id;
    if (!existingReq || existingReq.status !== 'pending') {
      reqId = `dcr-${Date.now()}`;
      const newReq: DeviceChangeRequest = {
        id: reqId,
        orgId,
        userId,
        studentName: currentUser.fullName,
        admissionNo: currentUser.admissionNo,
        requestedDeviceTokenHash: identity.tokenHash,
        deviceName: identity.deviceName,
        userAgent: identity.userAgent,
        reason: 'Sign-in attempt detected from a new browser or device.',
        status: 'pending',
        previousDeviceName: existingPrimary.deviceName,
        requestedAt: nowIso,
      };
      setState((prev) => {
        const dup = (prev.deviceChangeRequests || []).some(
          (r) =>
            r.orgId === orgId &&
            r.userId === userId &&
            r.requestedDeviceTokenHash === identity.tokenHash &&
            r.status === 'pending'
        );
        if (dup) return prev;
        return {
          ...prev,
          deviceChangeRequests: [newReq, ...(prev.deviceChangeRequests || [])],
          auditLog: appendAudit(prev, {
            orgId,
            actorName: currentUser.fullName,
            actorRole: 'student',
            action: 'device.change_requested',
            target: identity.deviceName,
            oldValue: existingPrimary.deviceName,
            newValue: 'pending approval',
          }),
          lastUpdatedAt: nowIso,
        };
      });
      notifyLocalDeviceRequestChange(orgId, 'INSERT');
    }

    const pending: DeviceBindingStatus = {
      status: 'pending_approval',
      deviceName: existingReq?.deviceName || identity.deviceName,
      deviceType: identity.deviceType,
      browserName: identity.browserName,
      osName: identity.osName,
      cookieSynced: identity.cookieSynced,
      reasonSubmitted: Boolean(
        existingReq?.reason &&
          existingReq.reason !== 'Sign-in attempt detected from a new browser or device.' &&
          existingReq.reason !== 'Simulated sign-in from a second unregistered device.'
      ),
      primaryDeviceName: existingPrimary.deviceName,
      requestId: reqId,
      message: 'This is a new device. Waiting for teacher approval.',
      checkedAt: nowIso,
    };
    setDeviceStatus(pending);
    return pending;
  }, [currentUser, recordStaffDeviceAccess, session, sessionNonce, state.deviceChangeRequests, state.devices]);

  // Automatically enforce student device binding OR silently log staff device access on sign-in / role switch
  useEffect(() => {
    if (!session || !currentUser) {
      setDeviceStatus({ status: 'none' });
      return;
    }
    const policy = getDevicePolicyForRole(session.activeRole);
    if (policy.requiresPrimaryDevice) {
      void ensureStudentDeviceRegistered();
    } else {
      void recordStaffDeviceAccess();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.userId, session?.activeRole, session?.activeOrgId, state.devices?.length, state.deviceChangeRequests?.length]);

  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeSyncStatus>(() =>
    isSupabaseConfigured() ? 'connecting' : 'local'
  );

  // Server-authoritative workspace refresh (merges fresh Supabase rows idempotently by id)
  const refreshWorkspaceData = useCallback(
    async (table?: string) => {
      if (!session || !isLiveAuth || !isSupabaseConfigured()) return;
      const res = await fetchCriticalWorkspaceSnapshot({
        orgId: session.activeOrgId,
        userId: session.userId,
        role: session.activeRole,
        table,
      });
      if (res.errors.length > 0) {
        console.warn('[workspaceSync] partial errors:', res.errors);
      }
      if (!res.ok || !res.snapshot) return;
      const snap = res.snapshot;
      setLastSyncedAt(snap.fetchedAt);
      setSyncStatus('synced');

      setState((prev) => {
        const mergeById = <T extends { id: string }>(existing: T[], incoming?: T[]): T[] => {
          if (!incoming) return existing;
          const map = new Map<string, T>();
          for (const item of existing) map.set(item.id, item);
          for (const item of incoming) map.set(item.id, item);
          return Array.from(map.values());
        };
        const mergeProfilesById = (existing: Profile[], incoming?: Profile[]): Profile[] => {
          if (!incoming || incoming.length === 0) return existing;
          const map = new Map<string, Profile>();
          for (const item of existing) map.set(item.id, item);
          for (const item of incoming) {
            const prevItem = map.get(item.id);
            if (!prevItem) {
              map.set(item.id, item);
              continue;
            }
            const combinedRoles = [...(prevItem.roles || []), ...(item.roles || [])];
            const roleSeen = new Set<string>();
            const dedupRoles = combinedRoles.filter((r) => {
              const key = `${r.orgId}:${r.role}`;
              if (roleSeen.has(key)) return false;
              roleSeen.add(key);
              return true;
            });
            const combinedChildIds = Array.from(
              new Set([...(prevItem.linkedChildIds || []), ...(item.linkedChildIds || [])])
            );
            map.set(item.id, {
              ...prevItem,
              ...item,
              teacherLoginCode: item.teacherLoginCode ?? prevItem.teacherLoginCode,
              teacherSubject: item.teacherSubject ?? prevItem.teacherSubject,
              createdByAdminId: item.createdByAdminId ?? prevItem.createdByAdminId,
              createdByParentId: item.createdByParentId ?? prevItem.createdByParentId,
              guardianName: item.guardianName ?? prevItem.guardianName,
              guardianPhone: item.guardianPhone ?? prevItem.guardianPhone,
              linkedChildIds: combinedChildIds.length > 0 ? combinedChildIds : undefined,
              studentInviteCode: item.studentInviteCode ?? prevItem.studentInviteCode,
              classLevel: item.classLevel ?? prevItem.classLevel,
              roles: dedupRoles,
            });
          }
          return Array.from(map.values());
        };
        let nextProfiles = mergeProfilesById(prev.profiles, snap.schoolProfiles);
        if (snap.parentChildLinks) {
          const studentParentMap = new Map<string, string>();
          for (const [parentId, childIds] of Object.entries(snap.parentChildLinks)) {
            for (const cid of childIds) {
              if (!studentParentMap.has(cid)) studentParentMap.set(cid, parentId);
            }
          }
          nextProfiles = nextProfiles.map((p) => {
            const incomingKids = snap.parentChildLinks?.[p.id];
            const inferredParent = !p.createdByParentId ? studentParentMap.get(p.id) : undefined;
            if (!incomingKids && !inferredParent) return p;
            return {
              ...p,
              createdByParentId: p.createdByParentId || inferredParent,
              linkedChildIds: incomingKids
                ? Array.from(new Set([...(p.linkedChildIds || []), ...incomingKids]))
                : p.linkedChildIds,
            };
          });
        }
        if (snap.linkedChildProfiles || snap.linkedChildIds) {
          const mergedProfiles = mergeProfilesById(nextProfiles, snap.linkedChildProfiles);
          const incomingIds = snap.linkedChildIds || [];
          nextProfiles = mergedProfiles.map((p) => {
            if (p.id !== session.userId) return p;
            const combined = Array.from(new Set([...(p.linkedChildIds || []), ...incomingIds]));
            return { ...p, linkedChildIds: combined };
          });
        }
        const mergeEnrollments = (existing: Enrollment[], incoming?: Enrollment[]): Enrollment[] => {
          if (!incoming) return existing;
          const rank: Record<Enrollment['entitlementStatus'], number> = {
            paid: 4,
            exempt: 3,
            partial: 2,
            late_pending: 1,
            unpaid: 0,
          };
          const isRealUuid = (id: string) =>
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
          const byKey = new Map<string, Enrollment>();
          for (const item of [...existing, ...incoming]) {
            const key = `${item.classId}:${item.studentId}`;
            const curr = byKey.get(key);
            if (!curr) {
              byKey.set(key, item);
              continue;
            }
            const itemRank = rank[item.entitlementStatus] ?? 0;
            const currRank = rank[curr.entitlementStatus] ?? 0;
            const preferItem =
              itemRank > currRank ||
              (itemRank === currRank && isRealUuid(item.id) && !isRealUuid(curr.id)) ||
              (itemRank === currRank && item.status === 'approved' && curr.status !== 'approved');
            if (preferItem) {
              byKey.set(key, {
                ...curr,
                ...item,
                studentName:
                  item.studentName && item.studentName !== 'Student'
                    ? item.studentName
                    : curr.studentName,
                admissionNo: item.admissionNo || curr.admissionNo,
                accessCode: item.accessCode || curr.accessCode,
              });
            }
          }
          return Array.from(byKey.values());
        };
        const mergePayments = (existing: PaymentRecord[], incoming?: PaymentRecord[]): PaymentRecord[] => {
          if (!incoming) return existing;
          const isRealUuid = (id: string) =>
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
          const allClasses = [...(snap.classes || []), ...prev.classes];
          const classTitleById = new Map<string, string>();
          for (const c of allClasses) {
            if (c.id && c.title) classTitleById.set(c.id, c.title);
          }
          const byReceipt = new Map<string, PaymentRecord>();
          for (const p of [...existing, ...incoming]) {
            const key = (p.mpesaReceipt || p.id).toUpperCase();
            const curr = byReceipt.get(key);
            if (!curr || (isRealUuid(p.id) && !isRealUuid(curr.id))) {
              const resolvedTitle =
                (p.classTitle && p.classTitle !== 'Class' ? p.classTitle : '') ||
                (curr?.classTitle && curr.classTitle !== 'Class' ? curr.classTitle : '') ||
                classTitleById.get(p.classId) ||
                'Lesson';
              byReceipt.set(key, {
                ...(curr || p),
                ...p,
                classTitle: resolvedTitle,
                payerName: p.payerName || curr?.payerName || '',
                studentName: p.studentName || curr?.studentName || '',
              });
            }
          }
          return Array.from(byReceipt.values()).sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        };
        return {
          ...prev,
          organizations: mergeById(prev.organizations, snap.organizations),
          profiles: nextProfiles,
          classes: mergeById(prev.classes, snap.classes),
          sessions: mergeById(prev.sessions, snap.sessions),
          enrollments: mergeEnrollments(prev.enrollments, snap.enrollments),
          attendance: mergeById(prev.attendance, snap.attendance),
          attendanceEvents: snap.attendanceEvents
            ? mergeById(prev.attendanceEvents, snap.attendanceEvents).sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
              ).slice(0, 300)
            : prev.attendanceEvents,
          notifications: snap.notifications
            ? mergeById(prev.notifications, snap.notifications).sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
              )
            : prev.notifications,
          payments: mergePayments(prev.payments, snap.payments),
          demoRequests: snap.demoRequests
            ? mergeById(prev.demoRequests || [], snap.demoRequests).sort(
                (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
              )
            : prev.demoRequests,
          lastUpdatedAt: snap.fetchedAt,
        };
      });
    },
    [isLiveAuth, session]
  );

  // Global cross-device Supabase Realtime subscription across ALL critical entities
  // (device_change_requests, attendance_records, attendance_events, overrides,
  //  sessions, notifications, enrollments, payments)
  useEffect(() => {
    if (!session || !isLiveAuth || !isSupabaseConfigured()) {
      setRealtimeStatus(
        typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'local'
      );
      return;
    }

    const isStudent = session.activeRole === 'student';
    const userFilter = `user_id=eq.${session.userId}`;
    const orgFilter = `org_id=eq.${session.activeOrgId}`;

    // Hydrate critical workspace records immediately on sign-in / role / org switch
    void refreshWorkspaceData('*');

    const unsubscribe = subscribeRealtimeTables({
      channelName: `workspace-sync:${session.activeOrgId}:${session.userId}:${session.activeRole}`,
      broadcastChannelName: `eduquench-workspace:${session.activeOrgId}`,
      debounceMs: 250,
      syncOnFocus: true,
      tables: [
        {
          table: 'device_change_requests',
          filter: isStudent ? userFilter : orgFilter,
        },
        {
          table: 'attendance_records',
          filter: isStudent ? `student_id=eq.${session.userId}` : orgFilter,
        },
        {
          table: 'attendance_events',
          filter: isStudent ? `student_id=eq.${session.userId}` : orgFilter,
        },
        {
          table: 'overrides',
          filter: orgFilter,
        },
        {
          table: 'classes',
          filter: orgFilter,
        },
        {
          table: 'class_staff',
          filter: orgFilter,
        },
        {
          table: 'memberships',
          filter: session.activeRole === 'system_admin' ? undefined : orgFilter,
        },
        {
          table: 'sessions',
          filter: orgFilter,
        },
        {
          table: 'notifications',
          filter: userFilter,
        },
        {
          table: 'enrollments',
          filter: isStudent
            ? `student_id=eq.${session.userId}`
            : session.activeRole === 'parent'
              ? undefined
              : orgFilter,
        },
        {
          table: 'entitlements',
          filter: isStudent
            ? `student_id=eq.${session.userId}`
            : session.activeRole === 'parent'
              ? undefined
              : orgFilter,
        },
        {
          table: 'payments',
          filter: isStudent
            ? `student_id=eq.${session.userId}`
            : session.activeRole === 'parent'
              ? undefined
              : orgFilter,
        },
        ...(session.activeRole === 'parent'
          ? [
              {
                table: 'guardian_student_links',
                filter: `parent_id=eq.${session.userId}`,
              },
            ]
          : session.activeRole === 'school_admin' ||
              session.activeRole === 'system_admin' ||
              session.activeRole === 'teacher'
            ? [
                {
                  table: 'guardian_student_links',
                  filter: orgFilter,
                },
              ]
            : []),
        ...(session.activeRole === 'system_admin'
          ? [
              {
                table: 'organizations',
              },
              {
                table: 'demo_requests',
              },
            ]
          : session.activeRole === 'school_admin'
            ? [
                {
                  table: 'organizations',
                  filter: `id=eq.${session.activeOrgId}`,
                },
              ]
            : []),
      ],
      onStatus: setRealtimeStatus,
      onSync: (signal) => {
        if (signal.table === 'device_change_requests' || signal.table === '*' || signal.table === 'RECONNECT') {
          if (isStudent) {
            // Teacher approved or rejected a device on laptop/web -> immediately re-verify on student phone!
            void ensureStudentDeviceRegistered();
          }
        }
        if (signal.table === '*' || signal.eventType === 'RECONNECT' || signal.eventType === 'FOCUS' || signal.eventType === 'ONLINE') {
          void refreshAccountContext();
          void refreshWorkspaceData('*');
          return;
        }
        if (signal.table === 'class_staff') {
          void refreshWorkspaceData('classes');
          return;
        }
        if (signal.table === 'memberships' || signal.table === 'guardian_student_links') {
          void refreshAccountContext();
          void refreshWorkspaceData('memberships');
          if (session.activeRole === 'parent') {
            void refreshWorkspaceData('guardian_student_links');
          }
          return;
        }
        if (signal.table === 'payments' || signal.table === 'enrollments' || signal.table === 'entitlements') {
          void refreshWorkspaceData('enrollments');
          void refreshWorkspaceData('notifications');
          return;
        }
        if (signal.table === 'demo_requests') {
          void refreshWorkspaceData('demo_requests');
          void refreshWorkspaceData('notifications');
          return;
        }
        if (signal.table !== 'device_change_requests') {
          void refreshWorkspaceData(signal.table);
        }
      },
    });

    return () => unsubscribe();
  }, [
    ensureStudentDeviceRegistered,
    isLiveAuth,
    refreshAccountContext,
    refreshWorkspaceData,
    session?.activeOrgId,
    session?.activeRole,
    session?.userId,
  ]);

  const verifyCurrentDeviceForAction = useCallback(
    async (
      action: 'join_session' | 'submit_rotating_code' | 'answer_challenge',
      sessionId?: string
    ): Promise<ActionResult> => {
      if (!session || !currentUser) {
        return { ok: false, code: 'unauthorized', message: 'Sign in required.' };
      }

      // Role check FIRST: teachers & school admins bypass strict binding freely
      const policy = getDevicePolicyForRole(session.activeRole);
      if (!policy.requiresPrimaryDevice) {
        await recordStaffDeviceAccess();
        return {
          ok: true,
          code: 'flexible_allowed',
          message: 'Flexible staff access — device approval not required.',
        };
      }

      const identity = await getOrCreateDeviceIdentity();
      const orgId = session.activeOrgId || 'org-1';
      const nowIso = new Date().toISOString();

      if (
        supabase &&
        isSupabaseConfigured() &&
        /^[0-9a-f-]{36}$/i.test(orgId) &&
        (!sessionId || /^[0-9a-f-]{36}$/i.test(sessionId))
      ) {
        const { data, error } = await supabase.rpc('verify_device_for_action', {
          p_org_id: orgId,
          p_session_id: sessionId || null,
          p_device_token: identity.token,
          p_action: action,
          p_device_name: identity.deviceName,
          p_user_agent: identity.userAgent,
        });
        if (!error && data && typeof data === 'object') {
          const res = data as {
            ok?: boolean;
            status?: DeviceBindingStatus['status'];
            message?: string;
          };
          if (!res.ok) {
            setDeviceStatus({
              status: res.status || 'pending_approval',
              deviceName: identity.deviceName,
              deviceType: identity.deviceType,
              browserName: identity.browserName,
              osName: identity.osName,
              cookieSynced: identity.cookieSynced,
              message: res.message,
              checkedAt: nowIso,
            });
          }
          return {
            ok: Boolean(res.ok),
            code: res.status || 'device_mismatch',
            message: res.message || 'This is a new device. Waiting for teacher approval.',
          };
        }
      }

      const check = await ensureStudentDeviceRegistered();
      if (check.status === 'registered' || check.status === 'matched') {
        return { ok: true, code: check.status, message: 'Device verified.' };
      }

      // Log blocked attempt in append-only attendance_events
      const ses = sessionId ? state.sessions.find((s) => s.id === sessionId) : undefined;
      const cls = ses ? state.classes.find((c) => c.id === ses.classId) : undefined;
      if (ses && cls) {
        setState((prev) => ({
          ...prev,
          attendanceEvents: appendAttendanceEvent(prev, {
            orgId: cls.orgId,
            classId: cls.id,
            sessionId: ses.id,
            studentId: currentUser.id,
            studentName: currentUser.fullName,
            deviceId: identity.tokenHash.slice(0, 16),
            eventType: 'device_mismatch',
            success: false,
            reason: `Blocked ${action.replace(/_/g, ' ')}: ${
              check.status === 'rejected'
                ? 'device rejected by teacher'
                : 'new device awaiting teacher approval'
            }.`,
            createdAt: nowIso,
          }),
          lastUpdatedAt: nowIso,
        }));
      }

      return {
        ok: false,
        code: check.status === 'rejected' ? 'device_rejected' : 'device_pending_approval',
        message:
          check.status === 'rejected'
            ? 'This device was rejected by your teacher. Sign in from your registered primary device.'
            : 'This is a new device. Waiting for teacher approval.',
      };
    },
    [currentUser, ensureStudentDeviceRegistered, recordStaffDeviceAccess, session, state.classes, state.sessions]
  );

  const submitManualDeviceChangeRequest = useCallback(
    async (reason: string, customDeviceName?: string): Promise<ActionResult> => {
      if (!session || !currentUser) {
        return { ok: false, message: 'Sign in required.' };
      }
      const policy = getDevicePolicyForRole(session.activeRole);
      if (!policy.requiresApprovalForNewDevice) {
        return {
          ok: false,
          code: 'not_required',
          message: 'Teachers and school admins can sign in from any device without approval.',
        };
      }
      const parsed = deviceChangeReasonSchema.safeParse({
        reason,
        deviceName: customDeviceName,
      });
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Enter a short reason for your teacher.',
        };
      }

      const identity = await getOrCreateDeviceIdentity();
      const orgId = session.activeOrgId || 'org-1';
      const nowIso = new Date().toISOString();
      const deviceName = parsed.data.deviceName?.trim() || identity.deviceName;
      const reasonText =
        parsed.data.reason?.trim() || 'Device change requested by student.';
      const existingPrimary = (state.devices || []).find(
        (d) => d.orgId === orgId && d.userId === currentUser.id && d.isPrimary && d.isActive
      );

      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(orgId)) {
        const { data, error } = await supabase.rpc('request_device_change', {
          p_org_id: orgId,
          p_device_token: identity.token,
          p_device_name: deviceName,
          p_user_agent: identity.userAgent,
          p_reason: reasonText,
        });
        if (!error && data && typeof data === 'object') {
          const res = data as { ok?: boolean; message?: string };
          return { ok: Boolean(res.ok), message: res.message || 'Request submitted.' };
        }
      }

      setState((prev) => {
        const existingPending = (prev.deviceChangeRequests || []).find(
          (r) =>
            r.orgId === orgId &&
            r.userId === currentUser.id &&
            r.status === 'pending'
        );
        const nextRequests = existingPending
          ? prev.deviceChangeRequests.map((r) =>
              r.id === existingPending.id
                ? { ...r, reason: reasonText, deviceName }
                : r
            )
          : [
              {
                id: `dcr-${Date.now()}`,
                orgId,
                userId: currentUser.id,
                studentName: currentUser.fullName,
                admissionNo: currentUser.admissionNo,
                requestedDeviceTokenHash: identity.tokenHash,
                deviceName,
                userAgent: identity.userAgent,
                reason: reasonText,
                status: 'pending' as const,
                previousDeviceName: existingPrimary?.deviceName,
                requestedAt: nowIso,
              },
              ...(prev.deviceChangeRequests || []),
            ];

        return {
          ...prev,
          deviceChangeRequests: nextRequests,
          auditLog: appendAudit(prev, {
            orgId,
            actorName: currentUser.fullName,
            actorRole: 'student',
            action: 'device.change_requested',
            target: deviceName,
            reason: reasonText,
          }),
          lastUpdatedAt: nowIso,
        };
      });

      setDeviceStatus((prev) => ({
        ...prev,
        status: 'pending_approval',
        deviceName,
        deviceType: identity.deviceType,
        browserName: identity.browserName,
        osName: identity.osName,
        cookieSynced: identity.cookieSynced,
        reasonSubmitted: true,
        primaryDeviceName: existingPrimary?.deviceName || prev.primaryDeviceName,
        message: 'Waiting for teacher approval.',
        checkedAt: nowIso,
      }));

      notifyLocalDeviceRequestChange(orgId, 'INSERT');
      return { ok: true, message: 'Device change request sent to your teacher for approval.' };
    },
    [currentUser, session, state.devices]
  );

  const reviewDeviceChangeRequest = useCallback(
    async (
      requestId: string,
      decision: 'approved' | 'rejected',
      note?: string
    ): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      if (!['teacher', 'school_admin', 'system_admin'].includes(session.activeRole)) {
        return {
          ok: false,
          message: 'Only teachers or school admins can approve or reject devices.',
        };
      }

      const parsed = reviewDeviceRequestSchema.safeParse({ requestId, decision, note });
      if (!parsed.success) {
        return { ok: false, message: parsed.error.issues[0]?.message || 'Invalid review input.' };
      }

      const req = (state.deviceChangeRequests || []).find((r) => r.id === requestId);
      const isRemoteUuid = /^[0-9a-f-]{36}$/i.test(requestId);

      // Always execute the server-side RPC for Supabase rows — even when fetched via Realtime
      // and not yet present inside localStorage state.
      if (supabase && isSupabaseConfigured() && isRemoteUuid) {
        const { data, error } = await supabase.rpc('review_device_change_request', {
          p_request_id: requestId,
          p_decision: decision,
          p_note: parsed.data.note || null,
        });
        if (error) {
          return { ok: false, message: error.message || 'Review failed on server.' };
        }
        if (data && typeof data === 'object') {
          const res = data as { ok?: boolean; message?: string };
          if (!res.ok) return { ok: false, message: res.message || 'Review failed.' };
          if (!req) {
            notifyLocalDeviceRequestChange(session.activeOrgId || 'org-1', 'UPDATE');
            return {
              ok: true,
              message:
                res.message ||
                (decision === 'approved'
                  ? 'New device approved and activated as primary.'
                  : 'Device request rejected.'),
            };
          }
        }
      }

      if (!req) return { ok: false, message: 'Device change request not found.' };
      if (req.status !== 'pending') {
        return { ok: false, message: 'This request has already been reviewed.' };
      }

      const nowIso = new Date().toISOString();
      const reviewNote = parsed.data.note?.trim() || (decision === 'approved' ? 'Approved by staff' : 'Rejected by staff');

      setState((prev) => {
        let nextDevices = prev.devices || [];
        let nextProfiles = prev.profiles;

        if (decision === 'approved') {
          // Deactivate previous primary devices for this user & org
          nextDevices = nextDevices.map((d) =>
            d.orgId === req.orgId && d.userId === req.userId
              ? { ...d, isPrimary: false, isActive: false, activeSessionId: undefined }
              : d
          );

          const existingMatch = nextDevices.find(
            (d) =>
              d.orgId === req.orgId &&
              d.userId === req.userId &&
              d.deviceTokenHash === req.requestedDeviceTokenHash
          );
          if (existingMatch) {
            nextDevices = nextDevices.map((d) =>
              d.id === existingMatch.id
                ? {
                    ...d,
                    isPrimary: true,
                    isActive: true,
                    deviceName: req.deviceName,
                    userAgent: req.userAgent,
                    lastUsedAt: nowIso,
                  }
                : d
            );
          } else {
            nextDevices = [
              {
                id: `dev-${Date.now()}`,
                orgId: req.orgId,
                userId: req.userId,
                deviceTokenHash: req.requestedDeviceTokenHash,
                deviceName: req.deviceName,
                userAgent: req.userAgent,
                isPrimary: true,
                isActive: true,
                lastUsedAt: nowIso,
                createdAt: nowIso,
              },
              ...nextDevices,
            ];
          }

          nextProfiles = prev.profiles.map((p) =>
            p.id === req.userId ? { ...p, registeredDevice: req.deviceName } : p
          );
        }

        return {
          ...prev,
          devices: nextDevices,
          profiles: nextProfiles,
          deviceChangeRequests: (prev.deviceChangeRequests || []).map((r) =>
            r.id === requestId
              ? {
                  ...r,
                  status: decision,
                  reviewedBy: currentUser.fullName,
                  reviewedAt: nowIso,
                  reviewNote,
                }
              : r
          ),
          notifications: [
            {
              id: `ntf-dev-${Date.now()}`,
              userId: req.userId,
              title:
                decision === 'approved'
                  ? 'New device approved'
                  : 'New device request declined',
              body:
                decision === 'approved'
                  ? `${req.deviceName} is now your active primary device. Your previous device has been deactivated.`
                  : `${req.deviceName} was declined by ${currentUser.fullName}.${reviewNote ? ` Note: ${reviewNote}` : ''}`,
              channel: 'in_app',
              critical: true,
              read: false,
              createdAt: nowIso,
            },
            ...prev.notifications,
          ],
          auditLog: appendAudit(prev, {
            orgId: req.orgId,
            actorName: currentUser.fullName,
            actorRole: session.activeRole,
            action: `device_change.${decision}`,
            target: `${req.studentName} · ${req.deviceName}`,
            oldValue: req.previousDeviceName || 'previous device',
            newValue: decision,
            reason: reviewNote,
          }),
          lastUpdatedAt: nowIso,
        };
      });

      return {
        ok: true,
        message:
          decision === 'approved'
            ? `${req.studentName}'s new device (${req.deviceName}) is now primary.`
            : `${req.studentName}'s device request was rejected. They remain blocked on that device.`,
      };
    },
    [currentUser, session, state.deviceChangeRequests]
  );

  const simulateNewDevice = useCallback(async (): Promise<ActionResult> => {
    if (!session || !currentUser) {
      return { ok: false, message: 'Sign in required.' };
    }
    const policy = getDevicePolicyForRole(session.activeRole);
    if (!policy.requiresApprovalForNewDevice) {
      return {
        ok: true,
        code: 'flexible_allowed',
        message: 'Teachers and school admins have flexible multi-device access — no approval needed.',
      };
    }
    const newIdentity = await rotateSimulatedNewDeviceIdentity();
    const orgId = session.activeOrgId || 'org-1';
    const existingPrimary = (state.devices || []).find(
      (d) => d.orgId === orgId && d.userId === currentUser.id && d.isPrimary && d.isActive
    );
    const nowIso = new Date().toISOString();

    if (existingPrimary) {
      const reqId = `dcr-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        deviceChangeRequests: [
          {
            id: reqId,
            orgId,
            userId: currentUser.id,
            studentName: currentUser.fullName,
            admissionNo: currentUser.admissionNo,
            requestedDeviceTokenHash: newIdentity.tokenHash,
            deviceName: newIdentity.deviceName,
            userAgent: newIdentity.userAgent,
            reason: 'Simulated sign-in from a second unregistered device.',
            status: 'pending',
            previousDeviceName: existingPrimary.deviceName,
            requestedAt: nowIso,
          },
          ...(prev.deviceChangeRequests || []),
        ],
        lastUpdatedAt: nowIso,
      }));
      setDeviceStatus({
        status: 'pending_approval',
        deviceName: newIdentity.deviceName,
        deviceType: newIdentity.deviceType,
        browserName: newIdentity.browserName,
        osName: newIdentity.osName,
        cookieSynced: newIdentity.cookieSynced,
        reasonSubmitted: false,
        primaryDeviceName: existingPrimary.deviceName,
        requestId: reqId,
        message: 'This is a new device. Waiting for teacher approval.',
        checkedAt: nowIso,
      });
      notifyLocalDeviceRequestChange(orgId, 'INSERT');
      return {
        ok: true,
        message:
          'Switched to a new device token. Sensitive actions are now blocked until a teacher approves this request.',
      };
    }

    await ensureStudentDeviceRegistered();
    return { ok: true, message: 'New device registered as primary.' };
  }, [currentUser, ensureStudentDeviceRegistered, session, state.devices]);

  const signInAsDemo = useCallback(
    (_role: UserRole) => {
      // Demo/test accounts have been removed for official production launch.
      // All accounts must authenticate through Supabase Auth.
    },
    []
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string): Promise<ActionResult> => {
      if (!email.trim() || !password.trim()) {
        return { ok: false, message: 'Enter both your email address and password.' };
      }
      const normalized = email.trim().toLowerCase();

      if (supabase && isSupabaseConfigured()) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: normalized,
          password,
        });
        if (error) {
          return { ok: false, message: mapSupabaseAuthError(error.message, 'signin') };
        }
        if (data.user) {
          await hydrateFromSupabaseUser(data.user);
          return { ok: true, message: `Signed in as ${data.user.email}.` };
        }
        return { ok: false, message: 'Sign-in did not return an account. Please try again.' };
      }

      const matched = state.profiles.find((p) => p.email.toLowerCase() === normalized);
      if (matched) {
        const primary = matched.roles[0];
        setSession({ userId: matched.id, activeRole: primary.role, activeOrgId: primary.orgId });
        return { ok: true, message: `Signed in as ${matched.fullName}.` };
      }
      return {
        ok: false,
        message: 'No local preview account matched that email. Use Create account or pick a workspace role below.',
      };
    },
    [hydrateFromSupabaseUser, state.profiles]
  );

  const signInWithGoogle = useCallback(async (): Promise<ActionResult> => {
    if (supabase && isSupabaseConfigured()) {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      });
      if (error) {
        return { ok: false, message: error.message };
      }
      return { ok: true, message: 'Redirecting to Google sign-in…' };
    }
    const teacher = state.profiles.find((p) => p.id === 'usr-teacher-1') ?? state.profiles[0];
    setSession({
      userId: teacher.id,
      activeRole: 'teacher',
      activeOrgId: teacher.roles[0].orgId,
    });
    return { ok: true, message: `Signed in as ${teacher.fullName}.` };
  }, [state.profiles]);

  const resetPassword = useCallback(async (email: string): Promise<ActionResult> => {
    if (!email.trim()) {
      return { ok: false, message: 'Enter the email address linked to your Eduquench account.' };
    }
    if (supabase && isSupabaseConfigured()) {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: window.location.origin,
      });
      if (error) return { ok: false, message: error.message };
      return {
        ok: true,
        message: `Password reset link sent to ${email.trim()}. Check your inbox.`,
      };
    }
    return {
      ok: true,
      message: `If an account exists for ${email.trim()}, a password reset link has been prepared.`,
    };
  }, []);

  const signUpStudent = useCallback(
    async (input: {
      fullName: string;
      email: string;
      password?: string;
      phone: string;
      admissionNo: string;
      guardianName?: string;
      guardianPhone?: string;
      isMinor: boolean;
      schoolCode: string;
    }): Promise<ActionResult> => {
      if (!input.fullName.trim() || !input.phone.trim() || !input.admissionNo.trim()) {
        return { ok: false, message: 'Please complete name, +254 phone number, and admission number.' };
      }
      if (input.isMinor && (!input.guardianName?.trim() || !input.guardianPhone?.trim())) {
        return { ok: false, message: 'Guardian name and phone are required for learners under 18.' };
      }

      let id = `usr-${Date.now()}`;
      let needsEmailConfirm = false;

      if (supabase && isSupabaseConfigured()) {
        if (!input.email.trim() || !input.password || input.password.length < 6) {
          return {
            ok: false,
            message: 'Enter a valid email address and a password of at least 6 characters.',
          };
        }
        const { data, error } = await supabase.auth.signUp({
          email: input.email.trim(),
          password: input.password,
          options: {
            data: {
              full_name: input.fullName.trim(),
              phone: input.phone.trim(),
              admission_no: input.admissionNo.trim().toUpperCase(),
              is_minor: input.isMinor,
              guardian_name: input.guardianName?.trim() || null,
              guardian_phone: input.guardianPhone?.trim() || null,
              school_code: input.schoolCode.trim() || 'SHA-M9E',
            },
          },
        });
        if (error) {
          return { ok: false, message: error.message };
        }
        if (data.user) {
          id = data.user.id;
          needsEmailConfirm = !data.session;
        }
      }

      const initials = input.fullName
        .split(' ')
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();
      const profile: Profile = {
        id,
        fullName: input.fullName.trim(),
        email: input.email.trim() || `${input.admissionNo.toLowerCase()}@student.eduquench.ke`,
        phone: input.phone.trim(),
        admissionNo: input.admissionNo.trim().toUpperCase(),
        guardianName: input.guardianName?.trim(),
        guardianPhone: input.guardianPhone?.trim(),
        guardianConsentAt: input.isMinor ? new Date().toISOString() : undefined,
        isMinor: input.isMinor,
        roles: [{ orgId: 'org-1', role: 'student' }],
        registeredDevice: 'Current Browser Device',
        deviceId: `dev-${Date.now()}`,
        avatarInitials: initials || 'ST',
        approved: false,
        notificationsEnabled: { push: true, email: true, sms: true, whatsapp: false },
      };
      setState((prev) => ({
        ...prev,
        profiles: [...prev.profiles, profile],
        reviews: [
          {
            id: `rev-${Date.now()}`,
            orgId: 'org-1',
            classId: 'cls-math-9e',
            classTitle: 'Grade 9 East — Mathematics',
            studentId: id,
            studentName: profile.fullName,
            type: 'join_request',
            detail: `Self sign-up using code ${input.schoolCode || 'SHA-M9E'} · ADM ${profile.admissionNo}. Awaiting teacher approval before payment.`,
            status: 'pending',
            createdAt: new Date().toISOString(),
          },
          ...prev.reviews,
        ],
        auditLog: appendAudit(prev, {
          orgId: 'org-1',
          actorName: profile.fullName,
          actorRole: 'student',
          action: 'enrollment.requested',
          target: `${profile.fullName} (${profile.admissionNo})`,
          newValue: 'pending approval',
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      if (needsEmailConfirm) {
        return {
          ok: true,
          message: 'Account created. Check your email to confirm your address before signing in.',
        };
      }

      setSession({ userId: id, activeRole: 'student', activeOrgId: 'org-1' });
      return {
        ok: true,
        message: 'Account created. Your enrollment request is queued for teacher approval before M-Pesa payment.',
      };
    },
    []
  );

  const formatRoleDisplay = (role: UserRole): string => {
    switch (role) {
      case 'student':
        return 'Student';
      case 'parent':
        return 'Parent';
      case 'teacher':
        return 'Teacher';
      case 'school_admin':
        return 'School Admin';
      case 'system_admin':
        return 'System Admin';
      case 'assistant':
        return 'Assistant';
      default:
        return role;
    }
  };

  const signInWithIdentifier = useCallback(
    async (
      identifier: string,
      password: string,
      expectedRole?: UserRole
    ): Promise<AuthActionResult> => {
      const parsed = signInCredentialsSchema.safeParse({ identifier, password });
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Check your sign-in details.',
        };
      }

      const rawId = parsed.data.identifier.trim();
      const isPhone = isKenyanPhoneIdentifier(rawId);
      const normalizedPhone = isPhone ? normalizeKenyanPhone(rawId) : '';
      const normalizedEmail = isPhone ? '' : rawId.toLowerCase();

      if (supabase && isSupabaseConfigured()) {
        let res;
        try {
          res = await withTimeout(
            isPhone
              ? supabase.auth.signInWithPassword({
                  phone: normalizedPhone,
                  password: parsed.data.password,
                })
              : supabase.auth.signInWithPassword({
                  email: normalizedEmail,
                  password: parsed.data.password,
                }),
            15000,
            'Sign-in request timed out. Please check your internet connection and try again.'
          );
        } catch (err) {
          return {
            ok: false,
            message:
              err instanceof Error
                ? err.message
                : 'Sign-in request timed out. Please try again.',
          };
        }
        if (res.error) {
          const needsConfirm = !isPhone && isEmailNotConfirmedError(res.error.message);
          return {
            ok: false,
            needsEmailConfirm: needsConfirm,
            message: mapSupabaseAuthError(res.error.message, 'signin'),
          };
        }
        if (!res.data.user) {
          return {
            ok: false,
            message: 'Sign-in did not return an authenticated user. Please try again.',
          };
        }

        const ctx = await hydrateFromSupabaseUser(res.data.user, expectedRole);
        if (!ctx || ctx.error) {
          return {
            ok: false,
            message:
              ctx?.error ||
              'Signed in, but could not load your account role from the database. Please try again.',
          };
        }
        if (ctx.roleMismatch && expectedRole) {
          await supabase.auth.signOut().catch(() => {});
          setSession(null);
          const actual = ctx.availableRoles.map(formatRoleDisplay).join(', ') || 'another role';
          return {
            ok: false,
            availableRoles: ctx.availableRoles,
            message: `This account is registered as ${actual}, not ${formatRoleDisplay(expectedRole)}. Select ${formatRoleDisplay(ctx.availableRoles[0] || ctx.role)} above to sign in.`,
          };
        }
        const role = ctx.role || expectedRole || 'student';
        return {
          ok: true,
          role,
          dashboardRoute: getDashboardRouteForRole(role),
          availableRoles: ctx.availableRoles,
          message: `Signed in as ${res.data.user.email || normalizedPhone}.`,
        };
      }

      const matched = state.profiles.find((p) =>
        isPhone
          ? normalizeKenyanPhone(p.phone) === normalizedPhone
          : p.email.toLowerCase() === normalizedEmail
      );
      if (matched && matched.roles.length > 0) {
        const availableRoles = Array.from(new Set(matched.roles.map((r) => r.role)));
        const isSysAdmin = availableRoles.includes('system_admin');
        let chosen = pickPrimaryRole(matched.roles);
        if (expectedRole) {
          const matchedExpected = matched.roles.find((r) => r.role === expectedRole);
          if (matchedExpected) {
            chosen = matchedExpected;
          } else if (isSysAdmin) {
            chosen = matched.roles.find((r) => r.role === 'system_admin') || chosen;
          } else {
            return {
              ok: false,
              availableRoles,
              message: `This account is registered as ${availableRoles.map(formatRoleDisplay).join(', ')}, not ${formatRoleDisplay(expectedRole)}. Select ${formatRoleDisplay(availableRoles[0])} above to sign in.`,
            };
          }
        }
        setSession({ userId: matched.id, activeRole: chosen.role, activeOrgId: chosen.orgId });
        return {
          ok: true,
          role: chosen.role,
          dashboardRoute: getDashboardRouteForRole(chosen.role),
          availableRoles,
          message: `Signed in as ${matched.fullName}.`,
        };
      }

      return {
        ok: false,
        message:
          'Supabase Auth is not connected in this build (missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY), and no local preview account matched that email or phone. Configure those variables and restart/redeploy to sign in with your real Supabase account.',
      };
    },
    [hydrateFromSupabaseUser, state.profiles]
  );

  const resendConfirmationEmail = useCallback(async (email: string): Promise<ActionResult> => {
    const clean = email.trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return { ok: false, message: 'Enter a valid email address to resend confirmation.' };
    }
    if (supabase && isSupabaseConfigured()) {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: clean,
        options: { emailRedirectTo: `${window.location.origin}/dashboard/student` },
      });
      if (error) {
        return { ok: false, message: mapSupabaseAuthError(error.message, 'reset') };
      }
      return {
        ok: true,
        message: `Confirmation email resent to ${clean}. Check your inbox and spam folder.`,
      };
    }
    return {
      ok: true,
      message: `Local preview: email delivery requires live Supabase Auth (${clean}).`,
    };
  }, []);

  const requestSignInOtp = useCallback(
    async (identifier: string): Promise<AuthActionResult> => {
      const parsed = otpRequestSchema.safeParse({ identifier });
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Enter a valid email or Kenyan phone.',
        };
      }

      const rawId = parsed.data.identifier.trim();
      const isPhone = isKenyanPhoneIdentifier(rawId);
      const normalizedPhone = isPhone ? normalizeKenyanPhone(rawId) : '';
      const normalizedEmail = isPhone ? '' : rawId.toLowerCase();

      if (supabase && isSupabaseConfigured()) {
        const { error } = isPhone
          ? await supabase.auth.signInWithOtp({ phone: normalizedPhone })
          : await supabase.auth.signInWithOtp({
              email: normalizedEmail,
              options: { emailRedirectTo: window.location.origin },
            });
        if (error) return { ok: false, message: error.message };
        return {
          ok: true,
          message: isPhone
            ? `One-time code sent by SMS to ${normalizedPhone}.`
            : `One-time sign-in code sent to ${normalizedEmail}.`,
        };
      }

      return {
        ok: true,
        message: `Local preview: OTP delivery requires live Supabase Auth. Enter any 6 digits to test the matched profile for ${isPhone ? normalizedPhone : normalizedEmail}.`,
      };
    },
    []
  );

  const verifySignInOtp = useCallback(
    async (
      identifier: string,
      token: string,
      expectedRole?: UserRole
    ): Promise<AuthActionResult> => {
      const parsed = otpVerifySchema.safeParse({ identifier, token });
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Enter the 6-digit code.',
        };
      }

      const rawId = parsed.data.identifier.trim();
      const isPhone = isKenyanPhoneIdentifier(rawId);
      const normalizedPhone = isPhone ? normalizeKenyanPhone(rawId) : '';
      const normalizedEmail = isPhone ? '' : rawId.toLowerCase();

      if (supabase && isSupabaseConfigured()) {
        const { data, error } = isPhone
          ? await supabase.auth.verifyOtp({
              phone: normalizedPhone,
              token: parsed.data.token,
              type: 'sms',
            })
          : await supabase.auth.verifyOtp({
              email: normalizedEmail,
              token: parsed.data.token,
              type: 'email',
            });
        if (error) return { ok: false, message: error.message };
        if (data.user) {
          const ctx = await hydrateFromSupabaseUser(data.user, expectedRole);
          if (ctx?.roleMismatch && expectedRole) {
            await supabase.auth.signOut().catch(() => {});
            setSession(null);
            const actual = ctx.availableRoles.map(formatRoleDisplay).join(', ') || 'another role';
            return {
              ok: false,
              availableRoles: ctx.availableRoles,
              message: `This account is registered as ${actual}, not ${formatRoleDisplay(expectedRole)}. Select ${formatRoleDisplay(ctx.availableRoles[0] || ctx.role)} above to sign in.`,
            };
          }
          const role = ctx?.role || expectedRole || 'student';
          return {
            ok: true,
            role,
            dashboardRoute: getDashboardRouteForRole(role),
            availableRoles: ctx?.availableRoles,
            message: 'Verification complete. Opening your workspace…',
          };
        }
      }

      const matched =
        state.profiles.find((p) =>
          isPhone
            ? normalizeKenyanPhone(p.phone) === normalizedPhone
            : p.email.toLowerCase() === normalizedEmail
        );

      if (!matched || matched.roles.length === 0) {
        return { ok: false, message: 'No matching account found for that identifier.' };
      }

      const availableRoles = Array.from(new Set(matched.roles.map((r) => r.role)));
      const isSysAdmin = availableRoles.includes('system_admin');
      let chosen = pickPrimaryRole(matched.roles);
      if (expectedRole) {
        const matchedExpected = matched.roles.find((r) => r.role === expectedRole);
        if (matchedExpected) {
          chosen = matchedExpected;
        } else if (isSysAdmin) {
          chosen = matched.roles.find((r) => r.role === 'system_admin') || chosen;
        } else {
          return {
            ok: false,
            availableRoles,
            message: `This account is registered as ${availableRoles.map(formatRoleDisplay).join(', ')}, not ${formatRoleDisplay(expectedRole)}. Select ${formatRoleDisplay(availableRoles[0])} above to sign in.`,
          };
        }
      }
      setSession({ userId: matched.id, activeRole: chosen.role, activeOrgId: chosen.orgId });
      return {
        ok: true,
        role: chosen.role,
        dashboardRoute: getDashboardRouteForRole(chosen.role),
        availableRoles,
        message: `Verified as ${matched.fullName}.`,
      };
    },
    [hydrateFromSupabaseUser, state.profiles]
  );

  const signUpWithRole = useCallback(
    async (input: RoleSignUpInput): Promise<AuthActionResult> => {
      // Defensive runtime guard against privilege escalation
      if ((input as { role?: string }).role === 'system_admin') {
        return {
          ok: false,
          message: 'System Admin accounts can only be created by an existing System Admin.',
        };
      }

      const parsed = roleSignUpSchema.safeParse(input);
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Check all required fields.',
        };
      }

      const data = parsed.data;
      let userId = `usr-${Date.now()}`;
      let needsEmailConfirm = false;
      let resolvedOrgId = state.organizations[0]?.id || 'org-1';

      if (supabase && isSupabaseConfigured()) {
        // STRICT ORDER:
        // Step 1: Create Supabase Auth user FIRST (never touch profiles/memberships if this fails).
        const pendingPayload = buildPendingSignUpPayload(data);
        const signUpRes = await supabase.auth.signUp({
          email: data.email,
          password: data.password,
          options: {
            emailRedirectTo: `${window.location.origin}/dashboard/${data.role.replace('_', '-')}`,
            data: {
              full_name: data.fullName,
              phone: data.phone,
              // Transient onboarding payload only — never trusted for authorization.
              pending_signup: pendingPayload,
            },
          },
        });

        if (signUpRes.error) {
          return {
            ok: false,
            message: mapSupabaseAuthError(signUpRes.error.message, 'signup'),
          };
        }

        const authUser = signUpRes.data.user;
        if (!authUser) {
          return {
            ok: false,
            message: 'Account creation did not complete in Supabase Auth. Please try again.',
          };
        }

        // Catch Supabase's silent duplicate-email response when email confirmation is enabled
        if (Array.isArray(authUser.identities) && authUser.identities.length === 0) {
          return {
            ok: false,
            message: 'An account with this email already exists. Switch to Sign in instead.',
          };
        }

        userId = authUser.id;
        needsEmailConfirm = !signUpRes.data.session;

        // If email confirmation is required, do NOT write fake local profile/membership state.
        // `finalizePendingSignUpIfNeeded` completes profiles -> memberships on first confirmed login.
        if (needsEmailConfirm) {
          return {
            ok: true,
            role: data.role,
            needsEmailConfirm: true,
            message: `Account created! We sent a confirmation link to ${data.email}. Click it first, then sign in here to finish setting up your ${data.role.replace('_', ' ')} workspace.`,
          };
        }

        // Step 2 & 3: Auth succeeded WITH a live session -> create profiles & memberships atomically
        const onboarding = await completeRoleOnboarding(userId, pendingPayload, data.email);
        if (!onboarding.ok) {
          return {
            ok: false,
            message:
              onboarding.error ||
              'Your login was created, but role setup failed. Please sign in again to retry.',
          };
        }

        if (onboarding.orgId) resolvedOrgId = onboarding.orgId;
        const chosen = await hydrateFromSupabaseUser(authUser);
        const activeRole = chosen?.role || onboarding.role || data.role;

        return {
          ok: true,
          role: activeRole,
          dashboardRoute: getDashboardRouteForRole(activeRole),
          message:
            data.role === 'school_admin'
              ? `${data.schoolName} has been submitted for System Admin approval.`
              : data.role === 'student'
                ? 'Account created. Your enrollment request is queued for teacher approval.'
                : 'Account created. Opening your dashboard…',
        };
      }

      const initials = data.fullName
        .split(/\s+/)
        .filter(Boolean)
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

      let linkedChildIds: string[] | undefined;
      if (data.role === 'parent') {
        if (data.childAdmissionNo) {
          const matchedChild = state.profiles.find(
            (p) =>
              p.admissionNo &&
              p.admissionNo.toUpperCase() === data.childAdmissionNo!.toUpperCase()
          );
          linkedChildIds = matchedChild ? [matchedChild.id] : [];
        } else {
          linkedChildIds = [];
        }
      }

      let newOrg: Organization | null = null;
      if (data.role === 'school_admin') {
        const newOrgId = `org-${Date.now()}`;
        resolvedOrgId = newOrgId;
        newOrg = {
          id: newOrgId,
          name: data.schoolName.trim(),
          county: data.county?.trim() || 'Nairobi',
          shortCode: 'PENDING',
          shortCodeType: 'Paybill',
          status: 'pending',
          brandLabel: data.schoolName.trim(),
          accentHex: '#0B3D91',
          commissionPct: 5,
          smsBudgetKES: 10000,
          smsSpentKES: 0,
          whatsappEnabled: false,
          createdAt: new Date().toISOString(),
          applicantUserId: userId,
          applicantName: data.fullName.trim(),
          applicantEmail: data.email.trim().toLowerCase(),
          applicantPhone: data.phone.trim(),
        };
      } else if (data.role === 'parent') {
        if (data.schoolOrgId) {
          const matchById = state.organizations.find((o) => o.id === data.schoolOrgId);
          if (matchById) resolvedOrgId = matchById.id;
        } else if (data.schoolName?.trim()) {
          const existingByName = state.organizations.find(
            (o) => o.name.toLowerCase() === data.schoolName!.trim().toLowerCase()
          );
          if (existingByName) {
            resolvedOrgId = existingByName.id;
          } else {
            const newOrgId = `org-${Date.now()}`;
            resolvedOrgId = newOrgId;
            newOrg = {
              id: newOrgId,
              name: data.schoolName.trim(),
              county: data.county?.trim() || 'Nairobi',
              shortCode: 'PENDING',
              shortCodeType: 'Paybill',
              status: 'pending',
              brandLabel: data.schoolName.trim(),
              accentHex: '#0B3D91',
              commissionPct: 4.5,
              smsBudgetKES: 6000,
              smsSpentKES: 0,
              whatsappEnabled: false,
              createdAt: new Date().toISOString(),
            };
          }
        }
      }

      const profile: Profile = {
        id: userId,
        fullName: data.fullName,
        email: data.email,
        phone: data.phone,
        admissionNo:
          data.role === 'student'
            ? data.admissionNo
            : data.role === 'parent'
              ? data.childAdmissionNo
              : undefined,
        guardianName: data.role === 'student' ? data.guardianName : undefined,
        guardianPhone: data.role === 'student' ? data.guardianPhone : undefined,
        guardianConsentAt:
          data.role === 'student' && data.isMinor ? new Date().toISOString() : undefined,
        isMinor: data.role === 'student' ? data.isMinor : false,
        linkedChildIds,
        roles: [{ orgId: resolvedOrgId, role: data.role }],
        registeredDevice: 'Current Browser Device',
        deviceId: `dev-${Date.now()}`,
        avatarInitials: initials || 'EQ',
        approved: data.role !== 'student',
        notificationsEnabled: { push: true, email: true, sms: true, whatsapp: false },
      };

      setState((prev) => ({
        ...prev,
        organizations: newOrg ? [...prev.organizations, newOrg] : prev.organizations,
        profiles: [
          ...prev.profiles.filter((p) => p.id !== profile.id),
          profile,
        ],
        reviews:
          data.role === 'student'
            ? [
                {
                  id: `rev-${Date.now()}`,
                  orgId: resolvedOrgId,
                  classId: prev.classes[0]?.id || 'cls-math-9e',
                  classTitle: prev.classes[0]?.title || 'Class enrollment',
                  studentId: userId,
                  studentName: profile.fullName,
                  type: 'join_request',
                  detail: `Student sign-up using code ${data.schoolCode} · ADM ${data.admissionNo}. Awaiting teacher approval before payment.`,
                  status: 'pending',
                  createdAt: new Date().toISOString(),
                },
                ...prev.reviews,
              ]
            : prev.reviews,
        auditLog: appendAudit(prev, {
          orgId: resolvedOrgId,
          actorName: profile.fullName,
          actorRole: data.role,
          action: 'account.registered',
          target:
            data.role === 'school_admin'
              ? `${profile.fullName} · ${data.schoolName}`
              : `${profile.fullName} (${data.role})`,
          newValue: data.role === 'school_admin' ? 'school pending approval' : 'membership created',
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      if (needsEmailConfirm) {
        return {
          ok: true,
          role: data.role,
          needsEmailConfirm: true,
          message: 'Account created. Check your email to confirm your address before signing in.',
        };
      }

      setSession({ userId, activeRole: data.role, activeOrgId: resolvedOrgId });
      return {
        ok: true,
        role: data.role,
        dashboardRoute: getDashboardRouteForRole(data.role),
        message:
          data.role === 'school_admin'
            ? `${data.schoolName} application submitted — pending System Admin approval before access is unlocked.`
            : data.role === 'student'
              ? 'Local preview account created (connect Supabase env vars to save to Supabase Auth). Your enrollment request is queued locally.'
              : 'Local preview account created (connect Supabase env vars to save to Supabase Auth). Opening your dashboard…',
      };
    },
    [hydrateFromSupabaseUser, state.organizations, state.profiles]
  );

  const createTeacherAccount = useCallback(
    async (
      input: CreateTeacherInput
    ): Promise<
      ActionResult & {
        teacher?: {
          id: string;
          orgId: string;
          fullName: string;
          email: string;
          phone: string;
          subject: string;
          teacherLoginCode: string;
          passcode: string;
        };
        mode?: 'live' | 'preview';
      }
    > => {
      if (!session || !currentUser) {
        return { ok: false, message: 'Sign in required.' };
      }
      if (session.activeRole !== 'school_admin' && session.activeRole !== 'system_admin') {
        return { ok: false, message: 'Only School Admins can create teacher accounts.' };
      }
      const org = state.organizations.find((o) => o.id === session.activeOrgId) ?? state.organizations[0];
      if (!org) return { ok: false, message: 'School organization not found.' };
      if (session.activeRole !== 'system_admin' && org.status !== 'approved') {
        return {
          ok: false,
          message: 'Your school account must be approved before creating teacher accounts.',
        };
      }

      const parsed = createTeacherSchema.safeParse(input);
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Enter valid teacher details.',
        };
      }

      // Live Supabase path via secure server endpoint
      if (supabase && isSupabaseConfigured()) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const accessToken = sessionData.session?.access_token;
          if (!accessToken) {
            return { ok: false, message: 'Session expired. Please sign in again.' };
          }
          const resp = await fetch('/api/admin/create-teacher', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ ...parsed.data, orgId: org.id }),
          });
          const isJson = (resp.headers.get('content-type') || '').includes('application/json');
          if (!isJson && (resp.status === 404 || resp.status === 405)) {
            return {
              ok: false,
              message:
                'Teacher registration API route (/api/admin/create-teacher) is unavailable on this host. Deploy the serverless API routes with SUPABASE_SERVICE_ROLE_KEY configured.',
            };
          }
          const payload = (await resp.json().catch(() => ({}))) as {
            ok?: boolean;
            message?: string;
            code?: string;
            teacher?: {
              id: string;
              orgId: string;
              fullName: string;
              email: string;
              phone: string;
              subject: string;
              teacherLoginCode: string;
              passcode: string;
            };
          };
          if (!resp.ok || !payload.ok || !payload.teacher) {
            if (payload.code === 'service_role_missing') {
              return {
                ok: false,
                message:
                  'Teacher registration requires SUPABASE_SERVICE_ROLE_KEY to be set in your server / Vercel environment variables so accounts can be saved to Supabase.',
              };
            }
            return {
              ok: false,
              message:
                payload.message ||
                `Unable to create teacher account (HTTP ${resp.status}).`,
            };
          }
          const t = payload.teacher;
          const initials = t.fullName
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() || '')
            .join('');
          setState((prev) => ({
            ...prev,
            profiles: [
              ...prev.profiles.filter((p) => p.id !== t.id),
              {
                id: t.id,
                fullName: t.fullName,
                email: t.email,
                phone: t.phone,
                teacherLoginCode: t.teacherLoginCode,
                teacherSubject: t.subject || undefined,
                createdByAdminId: currentUser.id,
                roles: [{ orgId: t.orgId, role: 'teacher' }],
                avatarInitials: initials || 'TR',
                approved: true,
                notificationsEnabled: { push: true, email: true, sms: true, whatsapp: false },
              },
            ],
            auditLog: appendAudit(prev, {
              orgId: t.orgId,
              actorName: currentUser.fullName,
              actorRole: session.activeRole,
              action: 'teacher.created',
              target: `${t.fullName} (${t.teacherLoginCode})`,
              newValue: t.subject || 'teacher',
            }),
            lastUpdatedAt: new Date().toISOString(),
          }));
          broadcastLocalSync(`eduquench-workspace:${t.orgId}`, 'memberships');
          void refreshWorkspaceData('memberships');
          return {
            ok: true,
            mode: 'live',
            teacher: t,
            message: payload.message || `Teacher created with code ${t.teacherLoginCode}.`,
          };
        } catch (err) {
          return {
            ok: false,
            message: err instanceof Error ? err.message : 'Unable to reach teacher creation server.',
          };
        }
      }

      // Local preview fallback
      const existingCodes = new Set(
        state.profiles.map((p) => p.teacherLoginCode?.toUpperCase()).filter(Boolean)
      );
      let teacherCode = generateTeacherLoginCode();
      while (existingCodes.has(teacherCode)) {
        teacherCode = generateTeacherLoginCode();
      }
      const effectivePasscode =
        parsed.data.passcode?.trim() || parsed.data.phone.replace(/\D/g, '').slice(-6);
      const teacherId = `usr-teacher-${Date.now()}`;
      const contactEmail =
        parsed.data.email?.trim().toLowerCase() ||
        `${teacherCode.toLowerCase()}@teachers.eduquench.local`;
      const initials = parsed.data.fullName
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || '')
        .join('');

      const newTeacher = {
        id: teacherId,
        orgId: org.id,
        fullName: parsed.data.fullName,
        email: contactEmail,
        phone: parsed.data.phone,
        subject: parsed.data.subject?.trim() || '',
        teacherLoginCode: teacherCode,
        passcode: effectivePasscode,
      };

      setState((prev) => ({
        ...prev,
        profiles: [
          ...prev.profiles,
          {
            id: teacherId,
            fullName: newTeacher.fullName,
            email: newTeacher.email,
            phone: newTeacher.phone,
            teacherLoginCode: teacherCode,
            teacherSubject: newTeacher.subject || undefined,
            createdByAdminId: currentUser.id,
            admissionNo: effectivePasscode,
            roles: [{ orgId: org.id, role: 'teacher' }],
            avatarInitials: initials || 'TR',
            approved: true,
            notificationsEnabled: { push: true, email: true, sms: true, whatsapp: false },
          },
        ],
        auditLog: appendAudit(prev, {
          orgId: org.id,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'teacher.created',
          target: `${newTeacher.fullName} (${teacherCode})`,
          newValue: newTeacher.subject || 'teacher',
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      return {
        ok: true,
        mode: 'preview',
        teacher: newTeacher,
        message: `Teacher ${newTeacher.fullName} created with login code ${teacherCode}.`,
      };
    },
    [currentUser, session, state.organizations, state.profiles]
  );

  const signInTeacherByCode = useCallback(
    async (teacherCode: string, passcode: string): Promise<AuthActionResult> => {
      const parsed = teacherCodeLoginSchema.safeParse({ teacherCode, passcode });
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Enter your teacher code and passcode.',
        };
      }

      const cleanCode = parsed.data.teacherCode;
      const cleanPass = parsed.data.passcode.trim();

      if (supabase && isSupabaseConfigured()) {
        try {
          const resp = await fetch('/api/auth/teacher-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ teacherCode: cleanCode, passcode: cleanPass }),
          });
          const isJson = (resp.headers.get('content-type') || '').includes('application/json');
          if (!isJson && (resp.status === 404 || resp.status === 405)) {
            // Fall through to local preview check
          } else {
            const payload = (await resp.json().catch(() => ({}))) as {
              ok?: boolean;
              access_token?: string;
              refresh_token?: string;
              message?: string;
              code?: string;
            };
            if (resp.ok && payload.ok && payload.access_token && payload.refresh_token) {
              const setRes = await supabase.auth.setSession({
                access_token: payload.access_token,
                refresh_token: payload.refresh_token,
              });
              if (setRes.data.user) {
                await hydrateFromSupabaseUser(setRes.data.user, 'teacher');
                return {
                  ok: true,
                  role: 'teacher',
                  dashboardRoute: getDashboardRouteForRole('teacher'),
                  message: `Signed in with teacher code ${cleanCode}.`,
                };
              }
            } else if (payload.code !== 'supabase_unconfigured') {
              return {
                ok: false,
                message:
                  payload.message ||
                  `Invalid teacher code or passcode (HTTP ${resp.status}). Check with your School Admin.`,
              };
            }
          }
        } catch {
          // Fall through to local preview check
        }
      }

      const normDigits = cleanPass.replace(/\D/g, '');
      const matched = state.profiles.find((p) => {
        if (!p.roles.some((r) => r.role === 'teacher')) return false;
        if (p.teacherLoginCode?.toUpperCase() !== cleanCode) return false;
        const storedPass = p.admissionNo?.trim().toUpperCase() || '';
        const phoneTail = p.phone.replace(/\D/g, '').slice(-6);
        return (
          (storedPass && storedPass === cleanPass.toUpperCase()) ||
          (normDigits.length >= 6 && phoneTail && normDigits.endsWith(phoneTail))
        );
      });

      if (!matched) {
        return {
          ok: false,
          message:
            'No teacher account matched that code and passcode. Double-check the credentials issued by your School Admin.',
        };
      }

      const teacherRole = matched.roles.find((r) => r.role === 'teacher') || matched.roles[0];
      setSession({
        userId: matched.id,
        activeRole: 'teacher',
        activeOrgId: teacherRole?.orgId || state.organizations[0]?.id || 'org-1',
      });
      return {
        ok: true,
        role: 'teacher',
        dashboardRoute: getDashboardRouteForRole('teacher'),
        message: `Welcome back, ${matched.fullName}.`,
      };
    },
    [hydrateFromSupabaseUser, state.organizations, state.profiles]
  );

  const signInStudentByCode = useCallback(
    async (inviteCode: string, admissionNo: string): Promise<AuthActionResult> => {
      const parsed = studentCodeLoginSchema.safeParse({ inviteCode, admissionNo });
      if (!parsed.success) {
        return {
          ok: false,
          message:
            parsed.error.issues[0]?.message || 'Enter your invitation code and admission number.',
        };
      }

      const cleanCode = parsed.data.inviteCode;
      const cleanAdm = parsed.data.admissionNo;

      // Live Supabase Auth login via backend endpoint (never exposes server pepper)
      if (supabase && isSupabaseConfigured()) {
        try {
          const resp = await fetch('/api/auth/student-login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ inviteCode: cleanCode, admissionNo: cleanAdm }),
          });
          const isJson = (resp.headers.get('content-type') || '').includes('application/json');
          if (!isJson && (resp.status === 404 || resp.status === 405)) {
            // Backend route not mounted on this static host — fall through to local preview check
          } else {
            const payload = (await resp.json().catch(() => ({}))) as {
              ok?: boolean;
              access_token?: string;
              refresh_token?: string;
              message?: string;
              code?: string;
            };
            if (resp.ok && payload.ok && payload.access_token && payload.refresh_token) {
              const setRes = await supabase.auth.setSession({
                access_token: payload.access_token,
                refresh_token: payload.refresh_token,
              });
              if (setRes.data.user) {
                await hydrateFromSupabaseUser(setRes.data.user);
                return {
                  ok: true,
                  role: 'student',
                  dashboardRoute: getDashboardRouteForRole('student'),
                  message: `Signed in with code ${cleanCode}.`,
                };
              }
            } else if (payload.code !== 'supabase_unconfigured') {
              return {
                ok: false,
                message:
                  payload.message ||
                  `Invalid invitation code or admission number (HTTP ${resp.status}). Double-check the credentials from your parent.`,
              };
            }
          }
        } catch {
          // Fall through to local preview check if backend route is unreachable
        }
      }

      // Local preview fallback: match studentInviteCode + admissionNo
      const matched = state.profiles.find(
        (p) =>
          p.studentInviteCode?.toUpperCase() === cleanCode &&
          p.admissionNo?.toUpperCase() === cleanAdm &&
          p.roles.some((r) => r.role === 'student')
      );

      if (!matched) {
        return {
          ok: false,
          message:
            'No student account matched that invitation code and admission number. Check the credentials shared by your parent.',
        };
      }

      const studentRole = matched.roles.find((r) => r.role === 'student') || matched.roles[0];
      setSession({
        userId: matched.id,
        activeRole: 'student',
        activeOrgId: studentRole.orgId,
      });

      return {
        ok: true,
        role: 'student',
        dashboardRoute: getDashboardRouteForRole('student'),
        message: `Welcome, ${matched.fullName.split(' ')[0]}!`,
      };
    },
    [hydrateFromSupabaseUser, state.profiles]
  );

  const enrollChildByParent = useCallback(
    async (input: EnrollChildInput) => {
      if (!session || !currentUser) {
        return { ok: false, message: 'Sign in as a parent to enroll a student.' };
      }

      const parsed = enrollChildSchema.safeParse(input);
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Check student enrollment details.',
        };
      }

      const clean = parsed.data;

      // Live Supabase mode via server-side Admin provisioning endpoint
      if (isLiveAuth && supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(clean.orgId)) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData.session?.access_token;
          if (token) {
            const resp = await fetch('/api/parent/enroll-student', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(clean),
            });
            const isJson = (resp.headers.get('content-type') || '').includes('application/json');
            if (!isJson && (resp.status === 404 || resp.status === 405)) {
              // Backend route not mounted yet on this host — fall through gracefully
            } else {
              const out = (await resp.json().catch(() => ({}))) as {
                ok?: boolean;
                code?: string;
                message?: string;
                student?: {
                  id: string;
                  fullName: string;
                  admissionNo: string;
                  classLevel: string;
                  orgId: string;
                  inviteCode: string;
                };
                availableClassIds?: string[];
              };
              if (resp.ok && out.ok && out.student) {
                const s = out.student;
                const nowIso = new Date().toISOString();
                const initials = s.fullName
                  .split(/\s+/)
                  .filter(Boolean)
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')
                  .toUpperCase();
                const childProfile: Profile = {
                  id: s.id,
                  fullName: s.fullName,
                  email: `${s.inviteCode.toLowerCase()}@students.eduquench.local`,
                  phone: currentUser.phone,
                  admissionNo: s.admissionNo,
                  studentInviteCode: s.inviteCode,
                  classLevel: s.classLevel,
                  createdByParentId: currentUser.id,
                  guardianName: currentUser.fullName,
                  guardianPhone: currentUser.phone,
                  guardianConsentAt: nowIso,
                  isMinor: true,
                  roles: [{ orgId: s.orgId, role: 'student' }],
                  avatarInitials: initials || 'ST',
                  approved: true,
                  notificationsEnabled: { push: true, email: true, sms: true, whatsapp: false },
                };
                setState((prev) => ({
                  ...prev,
                  profiles: [
                    ...prev.profiles.filter((p) => p.id !== s.id),
                    childProfile,
                  ].map((p) =>
                    p.id === currentUser.id
                      ? {
                          ...p,
                          linkedChildIds: Array.from(new Set([...(p.linkedChildIds || []), s.id])),
                        }
                      : p
                  ),
                  lastUpdatedAt: nowIso,
                }));
                void refreshWorkspaceData('*');
                return {
                  ok: true,
                  student: s,
                  availableClassIds: out.availableClassIds || [],
                  mode: 'live' as const,
                  message: out.message || 'Student account created in Supabase Auth.',
                };
              }
              if (out.code !== 'service_role_missing') {
                return {
                  ok: false,
                  message:
                    out.message ||
                    `Unable to enroll student on server (HTTP ${resp.status}). Check that the API route is deployed and database migrations have been run.`,
                };
              }
            }
          }
        } catch {
          // Fall through to local preview mode if API is unreachable
        }
      }

      // Local preview mode: auto-generate unique invitation code & seed unpaid class enrollments
      const existingCodes = new Set(
        state.profiles.map((p) => (p.studentInviteCode || '').toUpperCase()).filter(Boolean)
      );
      let inviteCode = generateStudentInviteCode('EQ');
      for (let i = 0; i < 6 && existingCodes.has(inviteCode); i += 1) {
        inviteCode = generateStudentInviteCode('EQ');
      }

      const duplicateAdm = state.profiles.some(
        (p) =>
          p.admissionNo?.toUpperCase() === clean.admissionNo &&
          p.roles.some((r) => r.orgId === clean.orgId && r.role === 'student')
      );
      if (duplicateAdm) {
        return {
          ok: false,
          message: `A student with admission number ${clean.admissionNo} is already registered at this school.`,
        };
      }

      const studentId = `usr-stu-${Date.now()}`;
      const nowIso = new Date().toISOString();
      const initials = clean.fullName
        .split(/\s+/)
        .filter(Boolean)
        .map((n) => n[0])
        .slice(0, 2)
        .join('')
        .toUpperCase();

      const orgClasses = state.classes.filter((c) => c.orgId === clean.orgId);
      const availableClasses = orgClasses.filter((c) => isStrictClassLevelMatch(c, clean.classLevel));

      const childProfile: Profile = {
        id: studentId,
        fullName: clean.fullName,
        email: `${inviteCode.toLowerCase()}@students.eduquench.local`,
        phone: currentUser.phone,
        admissionNo: clean.admissionNo,
        studentInviteCode: inviteCode,
        classLevel: clean.classLevel,
        createdByParentId: currentUser.id,
        guardianName: currentUser.fullName,
        guardianPhone: currentUser.phone,
        guardianConsentAt: nowIso,
        isMinor: true,
        roles: [{ orgId: clean.orgId, role: 'student' }],
        avatarInitials: initials || 'ST',
        approved: true,
        notificationsEnabled: { push: true, email: true, sms: true, whatsapp: false },
      };

      const seededEnrollments: Enrollment[] = availableClasses.map((cls, idx) => ({
        id: `enr-${Date.now()}-${idx}`,
        orgId: clean.orgId,
        classId: cls.id,
        studentId,
        studentName: clean.fullName,
        phone: currentUser.phone,
        email: childProfile.email,
        admissionNo: clean.admissionNo,
        classLevel: clean.classLevel,
        enrolledByParentId: currentUser.id,
        status: 'approved',
        requestedAt: nowIso,
        entitlementStatus: 'unpaid',
      }));

      setState((prev) => ({
        ...prev,
        profiles: [
          ...prev.profiles.map((p) =>
            p.id === currentUser.id
              ? {
                  ...p,
                  linkedChildIds: Array.from(new Set([...(p.linkedChildIds || []), studentId])),
                }
              : p
          ),
          childProfile,
        ],
        enrollments: [...prev.enrollments, ...seededEnrollments],
        notifications: [
          {
            id: `ntf-enr-${Date.now()}`,
            orgId: clean.orgId,
            userId: studentId,
            title: `Welcome to ${clean.classLevel}`,
            body: `Your parent enrolled you in ${seededEnrollments.length} lesson(s). Lessons unlock once fees are paid.`,
            channel: 'in_app',
            category: 'classes',
            critical: false,
            read: false,
            createdAt: nowIso,
          },
          ...prev.notifications,
        ],
        auditLog: appendAudit(prev, {
          orgId: clean.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'student.enrolled_by_parent',
          target: `${clean.fullName} (${clean.admissionNo}) · ${clean.classLevel}`,
          newValue: `Invite code ${inviteCode}`,
        }),
        lastUpdatedAt: nowIso,
      }));

      return {
        ok: true,
        student: {
          id: studentId,
          fullName: clean.fullName,
          admissionNo: clean.admissionNo,
          classLevel: clean.classLevel,
          orgId: clean.orgId,
          inviteCode,
        },
        availableClassIds: availableClasses.map((c) => c.id),
        mode: 'preview' as const,
        message: `Enrolled ${clean.fullName}! Student username: ${inviteCode}, Password: ${clean.admissionNo}`,
      };
    },
    [currentUser, isLiveAuth, refreshWorkspaceData, session, state.classes, state.profiles]
  );

  const payCoursesForChild = useCallback(
    async (input: ParentCoursePaymentInput) => {
      if (!session || !currentUser) {
        return { ok: false, message: 'Sign in as a parent to pay for lessons.' };
      }

      const parsed = parentCoursePaymentSchema.safeParse(input);
      if (!parsed.success) {
        return {
          ok: false,
          message:
            parsed.error.issues[0]?.message || 'Check your course selection and M-Pesa phone number.',
        };
      }

      const clean = parsed.data;
      const child = state.profiles.find((p) => p.id === clean.studentId);
      if (!child) {
        return { ok: false, message: 'Student profile not found.' };
      }

      const isLinked =
        (currentUser.linkedChildIds || []).includes(child.id) ||
        child.createdByParentId === currentUser.id;
      if (!isLinked) {
        return {
          ok: false,
          message: 'You can only pay for students linked to your parent account.',
        };
      }

      // Live Supabase mode via server endpoint
      if (isLiveAuth && supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(child.id)) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData.session?.access_token;
          if (token) {
            const resp = await fetch('/api/parent/pay-courses', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(clean),
            });
            const isJson = (resp.headers.get('content-type') || '').includes('application/json');
            if (!isJson && (resp.status === 404 || resp.status === 405)) {
              return {
                ok: false,
                message:
                  'Course payment API route (/api/parent/pay-courses) is unavailable on this host. Deploy the serverless API routes with SUPABASE_SERVICE_ROLE_KEY so payments sync to both Parent and Student dashboards.',
              };
            }
            {
              const out = (await resp.json().catch(() => ({}))) as {
                ok?: boolean;
                code?: string;
                message?: string;
                receipt?: string;
                totalAmountKES?: number;
                items?: Array<{
                  id?: string;
                  enrollmentId?: string;
                  orgId?: string;
                  classId: string;
                  classTitle?: string;
                  studentId?: string;
                  studentName?: string;
                  admissionNo?: string;
                  payerName?: string;
                  payerPhone?: string;
                  paidForOther?: boolean;
                  planType?: FeePlanType;
                  receipt: string;
                  accessCode: string;
                  accessLink?: string;
                  amountKES: number;
                  commissionKES?: number;
                  schoolShareKES?: number;
                  isPartial?: boolean;
                  expiresAt?: string | null;
                  createdAt?: string;
                }>;
              };
              if (resp.ok && out.ok) {
                const nowIso = new Date().toISOString();
                const liveItems = out.items || [];
                if (liveItems.length > 0) {
                  const newPayments: PaymentRecord[] = liveItems.map((it, idx) => ({
                    id: it.id || `pay-srv-${Date.now()}-${idx}`,
                    orgId: it.orgId || session.activeOrgId,
                    classId: it.classId,
                    classTitle:
                      it.classTitle ||
                      state.classes.find((c) => c.id === it.classId)?.title ||
                      'Lesson',
                    payerName: it.payerName || currentUser.fullName,
                    payerPhone: it.payerPhone || clean.phone,
                    studentId: it.studentId || child.id,
                    studentName: it.studentName || child.fullName,
                    paidForOther: true,
                    planType: it.planType || clean.planType,
                    amountKES: it.amountKES,
                    commissionKES: it.commissionKES ?? 0,
                    schoolShareKES: it.schoolShareKES ?? it.amountKES,
                    mpesaReceipt: it.receipt,
                    status: 'confirmed',
                    accessCode: it.accessCode,
                    accessLink: it.accessLink || '',
                    createdAt: it.createdAt || nowIso,
                    expiresAt: it.expiresAt || undefined,
                  }));
                  setState((prev) => {
                    const updatedMap = new Map<string, Enrollment>();
                    for (const e of prev.enrollments) {
                      updatedMap.set(`${e.classId}:${e.studentId}`, e);
                    }
                    for (const it of liveItems) {
                      const sid = it.studentId || child.id;
                      const key = `${it.classId}:${sid}`;
                      const existing = updatedMap.get(key);
                      updatedMap.set(key, {
                        ...(existing || {
                          id: it.enrollmentId || `enr-srv-${it.classId}-${sid}`,
                          orgId: it.orgId || session.activeOrgId,
                          classId: it.classId,
                          studentId: sid,
                          studentName: it.studentName || child.fullName,
                          admissionNo: it.admissionNo || child.admissionNo || '',
                          requestedAt: it.createdAt || nowIso,
                        }),
                        status: 'approved',
                        entitlementStatus: it.isPartial ? 'partial' : 'paid',
                        entitlementExpiresAt: it.expiresAt || undefined,
                        accessCode: it.accessCode,
                      });
                    }
                    return {
                      ...prev,
                      payments: [...newPayments, ...prev.payments],
                      enrollments: Array.from(updatedMap.values()),
                      lastUpdatedAt: nowIso,
                    };
                  });
                }
                const broadcastOrg = liveItems[0]?.orgId || session.activeOrgId;
                broadcastLocalSync(`eduquench-workspace:${broadcastOrg}`, 'payments');
                broadcastLocalSync(`eduquench-workspace:${broadcastOrg}`, 'enrollments');
                broadcastLocalSync(`eduquench-workspace:${broadcastOrg}`, 'notifications');
                void refreshWorkspaceData('*');
                return {
                  ok: true,
                  receipt: out.receipt,
                  totalAmountKES: out.totalAmountKES,
                  unlockedCount: liveItems.length || clean.classIds.length,
                  mode: 'live' as const,
                  message: out.message || 'Payment confirmed and lessons unlocked.',
                };
              }
              if (out.code === 'service_role_missing') {
                return {
                  ok: false,
                  message:
                    'Course payment requires SUPABASE_SERVICE_ROLE_KEY on your server / Vercel environment so payments link to both Parent and Student dashboards.',
                };
              }
              return {
                ok: false,
                message:
                  out.message || `Payment failed on server (HTTP ${resp.status}).`,
              };
            }
          }
          return { ok: false, message: 'Session expired. Please sign in again before paying.' };
        } catch (err) {
          return {
            ok: false,
            message:
              err instanceof Error
                ? `Unable to reach payment server: ${err.message}`
                : 'Unable to reach payment server. Check your connection and try again.',
          };
        }
      }

      // Simulated Daraja STK Push callback delay
      await new Promise((resolve) => setTimeout(resolve, 1100));

      const selectedClasses = state.classes.filter((c) => clean.classIds.includes(c.id));
      if (selectedClasses.length === 0) {
        return { ok: false, message: 'No valid lessons selected.' };
      }

      const nowIso = new Date().toISOString();
      const baseReceipt = `UB${generateToken(8)}`;
      const newPayments: PaymentRecord[] = [];
      const unlockedIds = new Set<string>();
      const accessCodeMap = new Map<
        string,
        { code: string; hash: string; isPartial: boolean; expiresAt?: string }
      >();
      let totalAmountKES = 0;

      for (let i = 0; i < selectedClasses.length; i += 1) {
        const cls = selectedClasses[i];
        const org = state.organizations.find((o) => o.id === cls.orgId);
        const amountKES =
          clean.planType === 'per_session'
            ? cls.feePerSessionKES
            : clean.planType === 'monthly'
              ? cls.feeMonthlyKES
              : clean.planType === 'installment'
                ? cls.feeInstallmentKES
                : cls.feeFullKES;
        const commissionPct = org?.commissionPct ?? 4.5;
        const commissionKES = Math.round(amountKES * (commissionPct / 100));
        const schoolShareKES = amountKES - commissionKES;
        const isPartial = amountKES < cls.feeFullKES && clean.planType !== 'per_session';
        const expiresAt = isPartial
          ? new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString()
          : undefined;
        const receipt = selectedClasses.length === 1 ? baseReceipt : `${baseReceipt}-${i + 1}`;
        const accessCode = `EQ-${generateToken(6)}`;
        const tokenHash = (await sha256Hex(`${receipt}:${cls.id}`)).slice(0, 12);

        totalAmountKES += amountKES;
        unlockedIds.add(cls.id);
        accessCodeMap.set(cls.id, { code: accessCode, hash: tokenHash, isPartial, expiresAt });

        newPayments.push({
          id: `pay-${Date.now()}-${i}`,
          orgId: cls.orgId,
          classId: cls.id,
          classTitle: cls.title,
          payerName: currentUser.fullName,
          payerPhone: clean.phone,
          studentId: child.id,
          studentName: child.fullName,
          paidForOther: true,
          planType: clean.planType,
          amountKES,
          commissionKES,
          schoolShareKES,
          mpesaReceipt: receipt,
          status: 'confirmed',
          accessCode,
          accessLink: `https://eduquench.app/join/${tokenHash}`,
          createdAt: nowIso,
          expiresAt,
        });
      }

      setState((prev) => {
        const updatedEnrollments = prev.enrollments.map((enr) => {
          if (enr.studentId !== child.id || !unlockedIds.has(enr.classId)) return enr;
          const info = accessCodeMap.get(enr.classId)!;
          return {
            ...enr,
            status: 'approved' as const,
            entitlementStatus: info.isPartial ? ('partial' as const) : ('paid' as const),
            entitlementExpiresAt: info.expiresAt,
            accessCode: info.code,
            joinTokenHash: info.hash,
          };
        });

        const existingSet = new Set(
          updatedEnrollments.filter((e) => e.studentId === child.id).map((e) => e.classId)
        );
        const addedEnrollments: Enrollment[] = selectedClasses
          .filter((c) => !existingSet.has(c.id))
          .map((cls, idx) => {
            const info = accessCodeMap.get(cls.id)!;
            return {
              id: `enr-pay-${Date.now()}-${idx}`,
              orgId: cls.orgId,
              classId: cls.id,
              studentId: child.id,
              studentName: child.fullName,
              phone: currentUser.phone,
              email: child.email,
              admissionNo: child.admissionNo || 'ADM',
              classLevel: child.classLevel,
              enrolledByParentId: currentUser.id,
              status: 'approved',
              requestedAt: nowIso,
              entitlementStatus: info.isPartial ? ('partial' as const) : ('paid' as const),
              entitlementExpiresAt: info.expiresAt,
              accessCode: info.code,
              joinTokenHash: info.hash,
            };
          });

        return {
          ...prev,
          payments: [...newPayments, ...prev.payments],
          enrollments: [...updatedEnrollments, ...addedEnrollments],
          notifications: [
            {
              id: `ntf-pay-${Date.now()}`,
              orgId: selectedClasses[0].orgId,
              userId: child.id,
              title: 'Lessons unlocked!',
              body: `${currentUser.fullName} paid M-Pesa receipt ${baseReceipt}. You now have access to ${selectedClasses.length} lesson(s).`,
              channel: 'in_app',
              category: 'payments',
              critical: true,
              read: false,
              createdAt: nowIso,
            },
            ...prev.notifications,
          ],
          auditLog: appendAudit(prev, {
            orgId: selectedClasses[0].orgId,
            actorName: currentUser.fullName,
            actorRole: session.activeRole,
            action: 'payment.parent_courses_confirmed',
            target: `${child.fullName} · ${selectedClasses.length} lesson(s)`,
            newValue: `${baseReceipt} · KES ${totalAmountKES.toLocaleString()}`,
          }),
          lastUpdatedAt: nowIso,
        };
      });
      broadcastLocalSync(`eduquench-workspace:${selectedClasses[0].orgId}`, 'payments');
      broadcastLocalSync(`eduquench-workspace:${selectedClasses[0].orgId}`, 'enrollments');

      return {
        ok: true,
        receipt: baseReceipt,
        totalAmountKES,
        unlockedCount: selectedClasses.length,
        mode: 'preview' as const,
        message: `Payment confirmed (${baseReceipt})! ${child.fullName} now has full access to ${selectedClasses.length} lesson(s).`,
      };
    },
    [
      currentUser,
      isLiveAuth,
      refreshWorkspaceData,
      session,
      state.classes,
      state.organizations,
      state.profiles,
    ]
  );

  const signOut = useCallback(async () => {
    hydratedUserIdRef.current = null;
    hydrateInFlightRef.current = null;
    setIsLiveAuth(false);
    setSyncStatus('local');
    setSession(null);
    setLastSyncedAt(null);
    setAccountContextSource('local');
    setAccountContextError(null);
    setDeviceStatus({ status: 'none' });
    // Clear user-specific local caches so shared devices never expose another user's records
    // (IndexedDB device token is intentionally preserved to keep student device binding intact).
    clearUserSessionCaches({ storageKey: STORAGE_KEY, sessionKey: SESSION_KEY });
    setState(INITIAL_STATE);
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard')) {
      try {
        window.history.replaceState({}, '', '/');
      } catch {
        // Ignore history API restrictions in sandboxed previews
      }
    }
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } catch {
          // Ignore local sign-out fallback errors
        }
      }
    }
  }, []);

  const switchRole = useCallback(
    (role: UserRole) => {
      if (!session || !currentUser) return;
      const isSysAdmin = currentUser.roles.some((r) => r.role === 'system_admin');
      const membership = currentUser.roles.find((r) => r.role === role);
      if (membership || isSysAdmin) {
        const orgId = membership?.orgId ?? session.activeOrgId;
        setSession({ ...session, activeRole: role, activeOrgId: orgId });
        if (isLiveAuth) {
          void saveAccountPreferences({ activeRole: role, activeOrgId: orgId });
        }
        return;
      }
      // Only allow switching between roles the authenticated user legitimately holds
      if (isLiveAuth || !membership) return;
    },
    [currentUser, isLiveAuth, session]
  );

  const appendAttendanceEvent = (
    prevState: AppState,
    event: Omit<AttendanceEvent, 'id' | 'createdAt'> & { createdAt?: string }
  ): AttendanceEvent[] => {
    const newEvt: AttendanceEvent = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: event.createdAt || new Date().toISOString(),
      ...event,
    };
    return [newEvt, ...(prevState.attendanceEvents || [])].slice(0, 300);
  };

  const toggleSessionWindow = useCallback(
    (sessionId: string, open: boolean) => {
      const nowIso = new Date().toISOString();
      const targetSes = state.sessions.find((s) => s.id === sessionId);
      setState((prev) => {
        const ses = prev.sessions.find((s) => s.id === sessionId);
        if (!ses) return prev;
        const cls = prev.classes.find((c) => c.id === ses.classId);
        const updatedSessions = prev.sessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                status: open ? ('live' as const) : ('closed' as const),
                windowOpen: open,
                windowOpenedAt: open ? nowIso : s.windowOpenedAt,
              }
            : s
        );
        const updatedAttendance = !open && cls
          ? prev.attendance.map((rec) => {
              if (rec.sessionId !== sessionId || rec.overrideStatus) return rec;
              const computed = computeAttendanceStatus({
                joined: Boolean(rec.joinedAt),
                minutesPresent: rec.minutesPresent,
                durationMinutes: ses.durationMinutes,
                lateMinutes: rec.lateMinutes,
                leftEarlyMinutes: rec.leftEarlyMinutes,
                checksSent: rec.checksSent,
                checksPassed: rec.checksPassed,
                hasPendingClaim: prev.reviews.some(
                  (r) =>
                    r.sessionId === sessionId &&
                    r.studentId === rec.studentId &&
                    r.type === 'connection_issue' &&
                    r.status === 'pending'
                ),
                rule: cls.rules,
              });
              return { ...rec, computedStatus: computed, status: computed };
            })
          : prev.attendance;
        const eventType: AttendanceEventType = open ? 'window_opened' : 'window_closed';
        return {
          ...prev,
          sessions: updatedSessions,
          attendance: updatedAttendance,
          attendanceEvents: appendAttendanceEvent(prev, {
            orgId: cls?.orgId || 'org-1',
            classId: ses.classId,
            sessionId: ses.id,
            studentName: currentUser?.fullName || 'Teacher',
            eventType,
            success: true,
            reason: open
              ? 'Attendance window opened; rotating 6-digit code active.'
              : 'Attendance window closed; statuses recalculated from evidence.',
            createdAt: nowIso,
          }),
          auditLog: appendAudit(prev, {
            orgId: cls?.orgId || 'org-1',
            actorName: currentUser?.fullName || 'Teacher',
            actorRole: session?.activeRole || 'teacher',
            action: open ? 'attendance_window.opened' : 'attendance_window.closed',
            target: ses.title,
            oldValue: ses.windowOpen ? 'open' : 'closed',
            newValue: open ? 'open' : 'closed',
          }),
          lastUpdatedAt: nowIso,
        };
      });
      if (targetSes) {
        broadcastLiveSessionEvent({
          type: 'window:updated',
          sessionId,
          eventId: `win-${Date.now()}`,
          at: nowIso,
          data: { open },
        });
      }
    },
    [currentUser, session, state.sessions]
  );

  const getLiveSessionCode = useCallback(
    async (sessionId: string) => {
      const roundInfo = getCodeRound();
      const ses = state.sessions.find((s) => s.id === sessionId);
      if (!ses) {
        return {
          ok: false,
          windowOpen: false,
          ...roundInfo,
          roundSubmissions: 0,
        };
      }

      // Use server-side Postgres RPC when Supabase is connected and migration applied
      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(sessionId)) {
        const { data, error } = await supabase.rpc('get_live_session_code', {
          p_session_id: sessionId,
        });
        if (!error && data && typeof data === 'object') {
          const payload = data as {
            ok?: boolean;
            window_open?: boolean;
            code?: string;
            round?: number;
            seconds_remaining?: number;
            round_submissions?: number;
          };
          if (payload.ok) {
            const secs = Number(payload.seconds_remaining ?? roundInfo.secondsRemaining);
            return {
              ok: true,
              windowOpen: Boolean(payload.window_open),
              code: payload.code,
              round: Number(payload.round ?? roundInfo.round),
              secondsRemaining: secs,
              progressPct: (secs / 30) * 100,
              roundSubmissions: Number(payload.round_submissions ?? 0),
            };
          }
        }
      }

      const roundSubmissions = (state.attendanceEvents || []).filter(
        (evt) =>
          evt.sessionId === sessionId &&
          evt.eventType === 'code_submitted' &&
          evt.success &&
          evt.roundNumber === roundInfo.round
      ).length;

      if (!ses.windowOpen) {
        return {
          ok: true,
          windowOpen: false,
          ...roundInfo,
          roundSubmissions,
        };
      }

      const derived = await deriveLiveCode(ses.sessionSecret, roundInfo.round);
      return {
        ok: true,
        windowOpen: true,
        code: derived,
        ...roundInfo,
        roundSubmissions,
      };
    },
    [state.attendanceEvents, state.sessions]
  );

  const dispatchRandomChallenge = useCallback(
    async (
      sessionId: string,
      prompt: string,
      type: 'tap' | 'question' | 'optional_selfie',
      options?: { correctAnswer?: string; durationSeconds?: number }
    ): Promise<ActionResult> => {
      const parsed = createChallengeSchema.safeParse({
        sessionId,
        type,
        prompt,
        correctAnswer: options?.correctAnswer,
        durationSeconds: options?.durationSeconds ?? 60,
      });
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Check challenge details and try again.',
        };
      }

      const ses = state.sessions.find((s) => s.id === parsed.data.sessionId);
      const cls = state.classes.find((c) => c.id === ses?.classId);
      if (!ses || !cls) return { ok: false, message: 'Session not found.' };

      const durationSeconds = parsed.data.durationSeconds;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expIso = new Date(nowMs + durationSeconds * 1000).toISOString();
      let id = `chl-${nowMs}`;

      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(sessionId)) {
        const { data, error } = await supabase.rpc('create_random_challenge', {
          p_session_id: sessionId,
          p_type: parsed.data.type,
          p_prompt: parsed.data.prompt,
          p_correct_answer: parsed.data.correctAnswer || null,
          p_duration_seconds: durationSeconds,
        });
        if (!error && data && typeof data === 'object' && 'id' in data) {
          id = String((data as { id: string }).id);
        }
      }

      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === sessionId ? { ...s, checksSent: s.checksSent + 1 } : s
        ),
        challenges: [
          {
            id,
            sessionId,
            prompt: parsed.data.prompt,
            type: parsed.data.type,
            issuedAt: nowIso,
            dueAt: nowIso,
            expiresAt: expIso,
            durationSeconds,
            correctAnswer:
              parsed.data.type === 'question' ? parsed.data.correctAnswer?.trim() : undefined,
            answeredByStudentIds: [],
            incorrectByStudentIds: [],
            missedByStudentIds: [],
            retriedStudentIds: [],
          },
          ...prev.challenges,
        ],
        attendance: prev.attendance.map((r) =>
          r.sessionId === sessionId ? { ...r, checksSent: r.checksSent + 1 } : r
        ),
        attendanceEvents: appendAttendanceEvent(prev, {
          orgId: cls.orgId,
          classId: cls.id,
          sessionId,
          studentName: currentUser?.fullName || 'Teacher',
          eventType: 'challenge_sent',
          success: true,
          reason: `${parsed.data.type.replace('_', ' ')} check sent (${durationSeconds}s window): ${parsed.data.prompt.slice(0, 72)}`,
          createdAt: nowIso,
        }),
        notifications: [
          {
            id: `ntf-${nowMs}`,
            userId: currentUser?.id || '',
            title: 'Pop-up attendance check',
            body: parsed.data.prompt,
            channel: 'push',
            critical: true,
            read: false,
            createdAt: nowIso,
          },
          ...prev.notifications,
        ],
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorName: currentUser?.fullName || 'Teacher',
          actorRole: session?.activeRole || 'teacher',
          action: 'challenge.dispatched',
          target: ses.title,
          newValue: `${parsed.data.type} (${durationSeconds}s): ${parsed.data.prompt.slice(0, 60)}`,
        }),
        lastUpdatedAt: nowIso,
      }));

      broadcastLiveSessionEvent({
        type: 'challenge:sent',
        sessionId,
        eventId: `chl-evt-${nowMs}`,
        at: nowIso,
        data: { challengeId: id, type: parsed.data.type, durationSeconds },
      });

      return {
        ok: true,
        message: `Check sent to connected students (${durationSeconds}s response window).`,
        code: id,
      };
    },
    [currentUser, session, state.classes, state.sessions]
  );

  const submitRotatingCode = useCallback(
    async (sessionId: string, code: string): Promise<ActionResult> => {
      const deviceId = getBrowserDeviceId();
      const parsed = submitCodeSchema.safeParse({ sessionId, code, deviceId });
      if (!parsed.success) {
        return {
          ok: false,
          code: 'invalid_input',
          message: parsed.error.issues[0]?.message || 'Enter a valid 6-digit code.',
        };
      }

      const ses = state.sessions.find((s) => s.id === parsed.data.sessionId);
      const cls = state.classes.find((c) => c.id === ses?.classId);
      if (!ses || !cls || !ses.windowOpen) {
        return {
          ok: false,
          code: 'window_closed',
          message: 'This attendance window is currently closed.',
        };
      }

      const studentId = currentUser?.id || '';
      const studentName = currentUser?.fullName || 'Student';
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const { round } = getCodeRound(nowMs);

      // Server-side RPC path when Supabase is connected and session uses a UUID
      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(sessionId)) {
        const { data, error } = await supabase.rpc('submit_rotating_code', {
          p_session_id: sessionId,
          p_code: parsed.data.code,
          p_device_id: deviceId,
        });
        if (!error && data && typeof data === 'object') {
          const res = data as { ok?: boolean; code?: string; message?: string };
          if (res.ok) {
            broadcastLiveSessionEvent({
              type: 'code:submitted',
              sessionId,
              eventId: `code-ok-${nowMs}`,
              at: nowIso,
              data: { studentId, round, success: true },
            });
          }
          return {
            ok: Boolean(res.ok),
            code: res.code,
            message: res.message || (res.ok ? 'Code verified.' : 'Could not verify code.'),
          };
        }
      }

      // Check approved enrollment and active paid entitlement
      const enrollment = state.enrollments.find(
        (e) => e.classId === ses.classId && e.studentId === studentId
      );
      if (!enrollment || enrollment.status !== 'approved') {
        return {
          ok: false,
          code: 'not_enrolled',
          message: 'Approved class enrollment is required before submitting live codes.',
        };
      }
      if (!hasActiveClassAccess(enrollment)) {
        return {
          ok: false,
          code: 'payment_required',
          message: 'This lesson is locked until your parent completes M-Pesa payment.',
        };
      }

      // Rate limit: max 5 attempts per 60 seconds per student per session
      const recentAttempts = (state.attendanceEvents || []).filter(
        (evt) =>
          evt.sessionId === sessionId &&
          evt.studentId === studentId &&
          evt.eventType === 'code_submitted' &&
          nowMs - new Date(evt.createdAt).getTime() <= CODE_RATE_LIMIT_WINDOW_MS
      );
      if (recentAttempts.length >= CODE_RATE_LIMIT_MAX) {
        setState((prev) => ({
          ...prev,
          attendanceEvents: appendAttendanceEvent(prev, {
            orgId: cls.orgId,
            classId: cls.id,
            sessionId,
            studentId,
            studentName,
            deviceId,
            eventType: 'rate_limited',
            roundNumber: round,
            success: false,
            reason: `Exceeded ${CODE_RATE_LIMIT_MAX} attempts in 60 seconds.`,
            createdAt: nowIso,
          }),
          lastUpdatedAt: nowIso,
        }));
        broadcastLiveSessionEvent({
          type: 'code:submitted',
          sessionId,
          eventId: `code-rl-${nowMs}`,
          at: nowIso,
          data: { studentId, round, success: false, status: 'rate_limited' },
        });
        return {
          ok: false,
          code: 'rate_limited',
          message: 'Too many attempts. Wait 60 seconds before trying again.',
        };
      }

      // Strict CSPRNG device binding check against registered primary device hash
      const deviceCheck = await verifyCurrentDeviceForAction('submit_rotating_code', sessionId);
      if (!deviceCheck.ok) {
        broadcastLiveSessionEvent({
          type: 'code:submitted',
          sessionId,
          eventId: `code-dev-${nowMs}`,
          at: nowIso,
          data: { studentId, round, success: false, status: 'device_mismatch' },
        });
        return deviceCheck;
      }

      // Derive valid codes for current round ± 1
      const validRounds = [round, round - 1, round + 1];
      const derivedCodes = await Promise.all(
        validRounds.map((r) => deriveLiveCode(ses.sessionSecret, r))
      );
      const matchedIdx = derivedCodes.indexOf(parsed.data.code);

      if (matchedIdx === -1) {
        setState((prev) => ({
          ...prev,
          attendanceEvents: appendAttendanceEvent(prev, {
            orgId: cls.orgId,
            classId: cls.id,
            sessionId,
            studentId,
            studentName,
            deviceId,
            eventType: 'code_submitted',
            roundNumber: round,
            success: false,
            reason: 'Code expired or did not match current round (±1).',
            createdAt: nowIso,
          }),
          lastUpdatedAt: nowIso,
        }));
        broadcastLiveSessionEvent({
          type: 'code:submitted',
          sessionId,
          eventId: `code-bad-${nowMs}`,
          at: nowIso,
          data: { studentId, round, success: false, status: 'invalid' },
        });
        return {
          ok: false,
          code: 'invalid_code',
          message: 'Code expired or incorrect. Check your teacher’s screen and try again.',
        };
      }

      const matchedRound = validRounds[matchedIdx];

      // Once-per-round constraint per student
      const alreadyVerifiedRound = (state.attendanceEvents || []).some(
        (evt) =>
          evt.sessionId === sessionId &&
          evt.studentId === studentId &&
          evt.eventType === 'code_submitted' &&
          evt.success &&
          evt.roundNumber === matchedRound
      );
      if (alreadyVerifiedRound) {
        return {
          ok: false,
          code: 'already_submitted',
          message: 'Already submitted for this 30-second round. Wait for the next code to rotate.',
        };
      }

      setState((prev) => ({
        ...prev,
        attendance: prev.attendance.map((rec) => {
          if (rec.sessionId !== sessionId || rec.studentId !== studentId) return rec;
          const nextChecks = Math.max(rec.checksPassed, 1);
          const nextStatus: AttendanceStatus = nextChecks >= 2 ? 'verified_present' : rec.status;
          return {
            ...rec,
            joinedAt: rec.joinedAt || nowIso,
            minutesPresent: Math.max(rec.minutesPresent, 22),
            codeVerified: true,
            deviceMatched: true,
            checksPassed: nextChecks,
            computedStatus: nextStatus,
            status: rec.overrideStatus ? 'overridden' : nextStatus,
            confidence: 'high',
          };
        }),
        attendanceEvents: appendAttendanceEvent(prev, {
          orgId: cls.orgId,
          classId: cls.id,
          sessionId,
          studentId,
          studentName,
          deviceId,
          eventType: 'code_submitted',
          roundNumber: matchedRound,
          success: true,
          reason: `Round #${matchedRound} verified on bound device.`,
          createdAt: nowIso,
        }),
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorName: studentName,
          actorRole: 'student',
          action: 'code.verified',
          target: ses.title,
          newValue: `round ${matchedRound} verified on bound device`,
        }),
        lastUpdatedAt: nowIso,
      }));

      broadcastLiveSessionEvent({
        type: 'code:submitted',
        sessionId,
        eventId: `code-ok-${nowMs}`,
        at: nowIso,
        data: { studentId, round: matchedRound, success: true },
      });

      return {
        ok: true,
        code: 'verified',
        message: 'Verified. Rotating code accepted and linked to your registered device.',
      };
    },
    [
      currentUser,
      state.attendanceEvents,
      state.classes,
      state.enrollments,
      state.sessions,
      verifyCurrentDeviceForAction,
    ]
  );

  const markChallengeMissed = useCallback(
    (challengeId: string) => {
      const studentId = currentUser?.id || '';
      const studentName = currentUser?.fullName || 'Student';
      const chl = state.challenges.find((c) => c.id === challengeId);
      if (!chl) return;
      if (
        chl.answeredByStudentIds.includes(studentId) ||
        chl.missedByStudentIds?.includes(studentId)
      ) {
        return;
      }
      const ses = state.sessions.find((s) => s.id === chl.sessionId);
      const cls = state.classes.find((c) => c.id === ses?.classId);
      const nowIso = new Date().toISOString();

      setState((prev) => ({
        ...prev,
        challenges: prev.challenges.map((c) =>
          c.id === challengeId
            ? {
                ...c,
                missedByStudentIds: Array.from(
                  new Set([...(c.missedByStudentIds || []), studentId])
                ),
              }
            : c
        ),
        attendanceEvents: appendAttendanceEvent(prev, {
          orgId: cls?.orgId || 'org-1',
          classId: cls?.id || ses?.classId || 'cls-math-9e',
          sessionId: chl.sessionId,
          studentId,
          studentName,
          eventType: 'challenge_missed',
          success: false,
          reason: `Time expired without response: ${chl.prompt.slice(0, 64)}`,
          createdAt: nowIso,
        }),
        auditLog: appendAudit(prev, {
          orgId: cls?.orgId || 'org-1',
          actorName: studentName,
          actorRole: 'student',
          action: 'challenge.missed',
          target: chl.prompt.slice(0, 48),
          newValue: 'window expired',
        }),
        lastUpdatedAt: nowIso,
      }));

      broadcastLiveSessionEvent({
        type: 'challenge:missed',
        sessionId: chl.sessionId,
        eventId: `chl-miss-${Date.now()}`,
        at: nowIso,
        data: { challengeId, studentId },
      });
    },
    [currentUser, state.challenges, state.classes, state.sessions]
  );

  const answerChallenge = useCallback(
    async (
      challengeId: string,
      options?: { answerText?: string; selfieConsent?: boolean }
    ): Promise<ActionResult> => {
      const parsed = answerChallengeSchema.safeParse({
        challengeId,
        answerText: options?.answerText,
        selfieConsent: options?.selfieConsent,
      });
      if (!parsed.success) {
        return { ok: false, code: 'invalid_input', message: 'Invalid response format.' };
      }

      const studentId = currentUser?.id || '';
      const studentName = currentUser?.fullName || 'Student';
      const chl = state.challenges.find((c) => c.id === challengeId);
      if (!chl) return { ok: false, code: 'not_found', message: 'Check not found.' };

      const ses = state.sessions.find((s) => s.id === chl.sessionId);
      const cls = state.classes.find((c) => c.id === ses?.classId);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      // Strict device binding check before answering random pop-up checks
      const deviceCheck = await verifyCurrentDeviceForAction('answer_challenge', chl.sessionId);
      if (!deviceCheck.ok) {
        return deviceCheck;
      }

      // Supabase RPC path when connected and UUID challenge
      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(challengeId)) {
        const { data, error } = await supabase.rpc('answer_challenge', {
          p_challenge_id: challengeId,
          p_answer_text: parsed.data.answerText || null,
          p_device_id: getBrowserDeviceId(),
        });
        if (!error && data && typeof data === 'object') {
          const res = data as { ok?: boolean; code?: string; message?: string };
          broadcastLiveSessionEvent({
            type: res.code === 'too_late' ? 'challenge:missed' : 'challenge:answered',
            sessionId: chl.sessionId,
            eventId: `chl-ans-${nowMs}`,
            at: nowIso,
            data: { challengeId, studentId, ok: Boolean(res.ok) },
          });
          return {
            ok: Boolean(res.ok),
            code: res.code,
            message: res.message || (res.ok ? 'Presence confirmed.' : 'Response rejected.'),
          };
        }
      }

      if (chl.answeredByStudentIds.includes(studentId)) {
        return {
          ok: true,
          code: 'already_submitted',
          message: 'Already confirmed. Your response is already recorded.',
        };
      }

      const latencyMs = Math.max(0, nowMs - new Date(chl.issuedAt).getTime());
      const expiresMs = new Date(chl.expiresAt).getTime();

      if (nowMs > expiresMs) {
        markChallengeMissed(challengeId);
        return {
          ok: false,
          code: 'too_late',
          message: 'Too late — this check expired and has been recorded as missed.',
        };
      }

      if (chl.type === 'question') {
        const submitted = (parsed.data.answerText || '').trim().toLowerCase();
        if (!submitted) {
          return {
            ok: false,
            code: 'invalid_input',
            message: 'Enter your answer before submitting.',
          };
        }
        const expected = (chl.correctAnswer || '').trim().toLowerCase();
        const isCorrect = expected.length === 0 || submitted === expected;
        if (!isCorrect) {
          setState((prev) => ({
            ...prev,
            challenges: prev.challenges.map((c) =>
              c.id === challengeId
                ? {
                    ...c,
                    incorrectByStudentIds: Array.from(
                      new Set([...(c.incorrectByStudentIds || []), studentId])
                    ),
                  }
                : c
            ),
            attendanceEvents: appendAttendanceEvent(prev, {
              orgId: cls?.orgId || 'org-1',
              classId: cls?.id || ses?.classId || 'cls-math-9e',
              sessionId: chl.sessionId,
              studentId,
              studentName,
              eventType: 'challenge_answered',
              success: false,
              latencyMs,
              reason: 'Incorrect short-question answer submitted.',
              createdAt: nowIso,
            }),
            lastUpdatedAt: nowIso,
          }));
          return {
            ok: false,
            code: 'incorrect',
            message: 'Incorrect answer. Try again before the timer runs out.',
          };
        }
      }

      const selfieConsent = Boolean(parsed.data.selfieConsent);
      setState((prev) => ({
        ...prev,
        challenges: prev.challenges.map((c) =>
          c.id === challengeId
            ? { ...c, answeredByStudentIds: [...c.answeredByStudentIds, studentId] }
            : c
        ),
        attendance: prev.attendance.map((rec) => {
          if (rec.sessionId !== chl.sessionId || rec.studentId !== studentId) return rec;
          const checksPassed = rec.checksPassed + 1;
          const nextStatus: AttendanceStatus =
            rec.codeVerified && checksPassed >= 2 ? 'verified_present' : rec.status;
          return {
            ...rec,
            checksPassed,
            selfieStatus:
              chl.type === 'optional_selfie'
                ? selfieConsent
                  ? 'verified'
                  : 'declined'
                : rec.selfieStatus,
            computedStatus: nextStatus,
            status: rec.overrideStatus ? 'overridden' : nextStatus,
            confidence: rec.codeVerified ? 'high' : 'medium',
          };
        }),
        attendanceEvents: appendAttendanceEvent(prev, {
          orgId: cls?.orgId || 'org-1',
          classId: cls?.id || ses?.classId || 'cls-math-9e',
          sessionId: chl.sessionId,
          studentId,
          studentName,
          eventType: 'challenge_answered',
          success: true,
          latencyMs,
          reason:
            chl.type === 'optional_selfie'
              ? selfieConsent
                ? 'Presence confirmed with optional selfie consent.'
                : 'Presence confirmed (selfie declined).'
              : `Presence check passed in ${Math.round(latencyMs / 1000)}s.`,
          createdAt: nowIso,
        }),
        auditLog: appendAudit(prev, {
          orgId: cls?.orgId || 'org-1',
          actorName: studentName,
          actorRole: 'student',
          action: 'challenge.answered',
          target: chl.prompt.slice(0, 48),
          newValue: selfieConsent ? 'confirmed with optional selfie' : `confirmed (${Math.round(latencyMs / 1000)}s)`,
        }),
        lastUpdatedAt: nowIso,
      }));

      broadcastLiveSessionEvent({
        type: 'challenge:answered',
        sessionId: chl.sessionId,
        eventId: `chl-ans-${nowMs}`,
        at: nowIso,
        data: { challengeId, studentId, latencyMs },
      });

      return {
        ok: true,
        code: 'passed',
        message: 'Presence confirmed. Your response has been logged.',
      };
    },
    [
      currentUser,
      markChallengeMissed,
      state.challenges,
      state.classes,
      state.sessions,
      verifyCurrentDeviceForAction,
    ]
  );

  const recordStudentJoin = useCallback(
    async (sessionId: string): Promise<JoinSessionResult> => {
      const ses = state.sessions.find((s) => s.id === sessionId);
      if (!ses) return { ok: false, message: 'Session not found.' };
      const studentId = currentUser?.id || '';
      const enrollment = state.enrollments.find(
        (e) => e.classId === ses.classId && e.studentId === studentId
      );
      if (!enrollment || enrollment.status !== 'approved') {
        return {
          ok: false,
          message:
            enrollment?.status === 'pending'
              ? 'Your enrollment request is still pending approval. You cannot join until a teacher or admin approves you.'
              : 'Approved class enrollment is required before joining this lesson.',
        };
      }
      if (!hasActiveClassAccess(enrollment)) {
        return {
          ok: false,
          code: 'payment_required',
          message:
            enrollment.entitlementExpiresAt &&
            new Date(enrollment.entitlementExpiresAt).getTime() < Date.now()
              ? 'Payment expired. Ask your parent to renew M-Pesa payment to unlock this lesson.'
              : 'This lesson is locked until your parent completes M-Pesa payment.',
        };
      }

      // Enforce device binding before issuing join token
      const deviceCheck = await verifyCurrentDeviceForAction('join_session', sessionId);
      if (!deviceCheck.ok) {
        return deviceCheck;
      }

      const token = generateToken(10);
      setState((prev) => {
        const exists = prev.attendance.some(
          (r) => r.sessionId === sessionId && r.studentId === studentId
        );
        const updated = exists
          ? prev.attendance.map((r) =>
              r.sessionId === sessionId && r.studentId === studentId
                ? { ...r, joinedAt: r.joinedAt || new Date().toISOString(), deviceMatched: true }
                : r
            )
          : [
              ...prev.attendance,
              {
                id: `att-${Date.now()}`,
                sessionId,
                classId: ses.classId,
                studentId,
                studentName: currentUser?.fullName || 'Student',
                admissionNo: currentUser?.admissionNo || 'ADM-NEW',
                joinedAt: new Date().toISOString(),
                minutesPresent: 1,
                lateMinutes: 0,
                leftEarlyMinutes: 0,
                codeVerified: false,
                checksSent: ses.checksSent,
                checksPassed: 0,
                deviceMatched: true,
                platformMatched: 'pending' as const,
                computedStatus: 'partial' as const,
                status: 'partial' as const,
                confidence: 'medium' as const,
              },
            ];
        return {
          ...prev,
          attendance: updated,
          auditLog: appendAudit(prev, {
            orgId: 'org-1',
            actorName: currentUser?.fullName || 'Student',
            actorRole: 'student',
            action: 'session.joined_gateway',
            target: ses.title,
            newValue: `single-use token ${token}`,
          }),
          lastUpdatedAt: new Date().toISOString(),
        };
      });
      return {
        ok: true,
        message: 'Join event logged with your bound device. Single-use token issued.',
        code: token,
        joinToken: token,
        meetingUrl: ses.meetingUrl,
      };
    },
    [currentUser, state.enrollments, state.sessions, verifyCurrentDeviceForAction]
  );

  const submitConnectionClaim = useCallback(
    (sessionId: string, note: string) => {
      const ses = state.sessions.find((s) => s.id === sessionId);
      const cls = state.classes.find((c) => c.id === ses?.classId);
      if (!ses || !cls) return;
      setState((prev) => ({
        ...prev,
        reviews: [
          {
            id: `rev-${Date.now()}`,
            orgId: cls.orgId,
            classId: cls.id,
            classTitle: cls.title,
            sessionId,
            studentId: currentUser?.id || '',
            studentName: currentUser?.fullName || 'Student',
            type: 'connection_issue',
            detail: note.trim() || 'Experienced intermittent mobile data drop during the lesson.',
            status: 'pending',
            createdAt: new Date().toISOString(),
          },
          ...prev.reviews,
        ],
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorName: currentUser?.fullName || 'Student',
          actorRole: 'student',
          action: 'claim.submitted',
          target: ses.title,
          reason: note.trim() || 'Connection drop reported',
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));
    },
    [currentUser, state.classes, state.sessions]
  );

  const requestDeviceChange = useCallback(
    (classId: string, newDevice: string, reason: string) => {
      const cls = state.classes.find((c) => c.id === classId);
      if (!cls) return;
      setState((prev) => ({
        ...prev,
        reviews: [
          {
            id: `rev-${Date.now()}`,
            orgId: cls.orgId,
            classId,
            classTitle: cls.title,
            studentId: currentUser?.id || '',
            studentName: currentUser?.fullName || 'Student',
            type: 'device_change',
            detail: reason.trim() || 'Switching to backup family device for this week.',
            metaValue: newDevice.trim() || 'Android Phone · Chrome',
            status: 'pending',
            createdAt: new Date().toISOString(),
          },
          ...prev.reviews,
        ],
        lastUpdatedAt: new Date().toISOString(),
      }));
    },
    [currentUser, state.classes]
  );

  const initiateDarajaPayment = useCallback(
    async (input: {
      classId: string;
      planType: FeePlanType;
      phone: string;
      amountKES: number;
      beneficiaryName?: string;
    }): Promise<ActionResult> => {
      const cls = state.classes.find((c) => c.id === input.classId);
      const org = state.organizations.find((o) => o.id === cls?.orgId);
      if (!cls || !org) return { ok: false, message: 'Class not found.' };

      const requesterId = currentUser?.id || '';
      const existingEnrollment = state.enrollments.find(
        (e) => e.classId === cls.id && e.studentId === requesterId
      );
      if (existingEnrollment && existingEnrollment.status !== 'approved') {
        return {
          ok: false,
          message:
            existingEnrollment.status === 'pending'
              ? 'Your request to join this class is awaiting teacher approval. M-Pesa payment unlocks after approval.'
              : 'Your request to join this class was rejected. Contact your teacher before attempting payment.',
        };
      }

      if (!/^\+?254\d{9}$/.test(input.phone.replace(/\s+/g, '')) && !/^0\d{9}$/.test(input.phone.replace(/\s+/g, ''))) {
        return { ok: false, message: 'Enter a valid Kenyan M-Pesa number (e.g. +254712345678).' };
      }

      // Live Supabase path via unified /api/payments/pay-course endpoint so paying
      // from Student OR Parent links to BOTH dashboards immediately.
      if (isLiveAuth && supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(cls.id)) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const token = sessionData.session?.access_token;
          if (token) {
            const resp = await fetch('/api/payments/pay-course', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                classId: cls.id,
                studentId: currentUser?.id,
                planType: input.planType,
                phone: input.phone.trim(),
                beneficiaryName: input.beneficiaryName?.trim() || undefined,
              }),
            });
            const isJson = (resp.headers.get('content-type') || '').includes('application/json');
            if (isJson) {
              const out = (await resp.json().catch(() => ({}))) as {
                ok?: boolean;
                code?: string;
                message?: string;
                receipt?: string;
                accessCode?: string;
                payment?: {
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
                  planType: FeePlanType;
                  receipt: string;
                  accessCode: string;
                  accessLink: string;
                  amountKES: number;
                  commissionKES: number;
                  schoolShareKES: number;
                  isPartial: boolean;
                  expiresAt: string | null;
                  createdAt: string;
                };
              };
              if (resp.ok && out.ok && out.payment) {
                const p = out.payment;
                const livePay: PaymentRecord = {
                  id: p.id,
                  orgId: p.orgId,
                  classId: p.classId,
                  classTitle: p.classTitle,
                  payerName: p.payerName,
                  payerPhone: p.payerPhone,
                  studentId: p.studentId,
                  studentName: p.studentName,
                  paidForOther: p.paidForOther,
                  planType: p.planType,
                  amountKES: p.amountKES,
                  commissionKES: p.commissionKES,
                  schoolShareKES: p.schoolShareKES,
                  mpesaReceipt: p.receipt,
                  status: 'confirmed',
                  accessCode: p.accessCode,
                  accessLink: p.accessLink,
                  createdAt: p.createdAt,
                  expiresAt: p.expiresAt || undefined,
                };
                setState((prev) => {
                  const byKey = new Map<string, Enrollment>();
                  for (const e of prev.enrollments) {
                    byKey.set(`${e.classId}:${e.studentId}`, e);
                  }
                  const key = `${p.classId}:${p.studentId}`;
                  const existing = byKey.get(key);
                  byKey.set(key, {
                    ...(existing || {
                      id: p.enrollmentId,
                      orgId: p.orgId,
                      classId: p.classId,
                      studentId: p.studentId,
                      studentName: p.studentName,
                      admissionNo: p.admissionNo || '',
                      requestedAt: p.createdAt,
                    }),
                    status: 'approved',
                    entitlementStatus: p.isPartial ? 'partial' : 'paid',
                    entitlementExpiresAt: p.expiresAt || undefined,
                    accessCode: p.accessCode,
                  });
                  return {
                    ...prev,
                    payments: [livePay, ...prev.payments],
                    enrollments: Array.from(byKey.values()),
                    lastUpdatedAt: p.createdAt,
                  };
                });
                broadcastLocalSync(`eduquench-workspace:${p.orgId}`, 'payments');
                broadcastLocalSync(`eduquench-workspace:${p.orgId}`, 'enrollments');
                broadcastLocalSync(`eduquench-workspace:${p.orgId}`, 'notifications');
                void refreshWorkspaceData('*');
                return {
                  ok: true,
                  message:
                    out.message ||
                    `Confirmed (${p.receipt}). ${p.classTitle} is unlocked on both Student and Parent dashboards!`,
                  code: p.accessCode,
                };
              }
              if (out.code === 'service_role_missing') {
                return {
                  ok: false,
                  message:
                    'Course payment requires SUPABASE_SERVICE_ROLE_KEY on your server / Vercel environment so payments link to both Student and Parent dashboards.',
                };
              }
              return {
                ok: false,
                message: out.message || `Payment failed (HTTP ${resp.status}).`,
              };
            }
            return {
              ok: false,
              message:
                'Course payment API route (/api/payments/pay-course) is unavailable on this host. Deploy the serverless API routes with SUPABASE_SERVICE_ROLE_KEY so payments sync to both accounts.',
            };
          }
          return { ok: false, message: 'Session expired. Please sign in again before paying.' };
        } catch (err) {
          return {
            ok: false,
            message:
              err instanceof Error
                ? `Unable to reach payment server: ${err.message}`
                : 'Unable to reach payment server. Check your connection and try again.',
          };
        }
      }

      // Simulate Daraja STK Push callback confirmation delay
      await new Promise((resolve) => setTimeout(resolve, 1400));

      const receipt = `UB${generateToken(8)}`;
      const accessCode = `EQ-${generateToken(6)}`;
      const tokenHash = (await sha256Hex(`${receipt}:${Date.now()}`)).slice(0, 12);
      const commissionKES = Math.round(input.amountKES * (org.commissionPct / 100));
      const schoolShareKES = input.amountKES - commissionKES;
      const isPartial = input.amountKES < cls.feeFullKES && input.planType !== 'per_session';
      const studentId = currentUser?.id || '';
      const beneficiary = input.beneficiaryName?.trim() || currentUser?.fullName || 'Student';
      const paidForOther = Boolean(input.beneficiaryName?.trim() && input.beneficiaryName.trim() !== currentUser?.fullName);

      const newPayment: PaymentRecord = {
        id: `pay-${Date.now()}`,
        orgId: org.id,
        classId: cls.id,
        classTitle: cls.title,
        payerName: currentUser?.fullName || 'Guardian',
        payerPhone: input.phone.trim(),
        studentId,
        studentName: beneficiary,
        paidForOther,
        planType: input.planType,
        amountKES: input.amountKES,
        commissionKES,
        schoolShareKES,
        mpesaReceipt: receipt,
        status: 'confirmed',
        accessCode,
        accessLink: `https://eduquench.app/join/${tokenHash}`,
        createdAt: new Date().toISOString(),
        expiresAt: isPartial ? new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString() : undefined,
      };

      setState((prev) => {
        const hasEnrollment = prev.enrollments.some(
          (e) => e.classId === cls.id && e.studentId === studentId
        );
        const enrollments = hasEnrollment
          ? prev.enrollments.map((e) =>
              e.classId === cls.id && e.studentId === studentId
                ? {
                    ...e,
                    status: 'approved' as const,
                    entitlementStatus: isPartial ? ('partial' as const) : ('paid' as const),
                    entitlementExpiresAt: newPayment.expiresAt,
                    accessCode,
                    joinTokenHash: tokenHash,
                  }
                : e
            )
          : [
              ...prev.enrollments,
              {
                id: `enr-${Date.now()}`,
                orgId: org.id,
                classId: cls.id,
                studentId,
                studentName: beneficiary,
                admissionNo: currentUser?.admissionNo || '',
                status: 'approved' as const,
                requestedAt: new Date().toISOString(),
                entitlementStatus: isPartial ? ('partial' as const) : ('paid' as const),
                entitlementExpiresAt: newPayment.expiresAt,
                accessCode,
                joinTokenHash: tokenHash,
              },
            ];

        const linkedParents = prev.profiles.filter(
          (p) =>
            p.roles.some((r) => r.role === 'parent') &&
            ((p.linkedChildIds || []).includes(studentId) ||
              currentUser?.createdByParentId === p.id)
        );
        const nowIso = new Date().toISOString();
        const parentNotifs: NotificationItem[] = linkedParents.map((parent) => ({
          id: `ntf-parent-${Date.now()}-${parent.id}`,
          orgId: org.id,
          userId: parent.id,
          title: 'Lesson paid',
          body: `${beneficiary} paid M-Pesa receipt ${receipt} for ${cls.title}. Lesson is now unlocked.`,
          channel: 'in_app',
          category: 'payments',
          eventType: 'payment_confirmed',
          actionLabel: 'View receipts',
          actionTarget: 'dashboard',
          classId: cls.id,
          paymentId: newPayment.id,
          critical: true,
          read: false,
          createdAt: nowIso,
        }));

        return {
          ...prev,
          payments: [newPayment, ...prev.payments],
          enrollments,
          notifications: [
            {
              id: `ntf-${Date.now()}`,
              orgId: org.id,
              userId: studentId,
              title: 'M-Pesa payment confirmed',
              body: `Receipt ${receipt} · Access code ${accessCode} issued for ${cls.title}.`,
              channel: 'in_app',
              category: 'payments',
              eventType: 'payment_confirmed',
              actionLabel: 'View reports',
              actionTarget: 'reports',
              classId: cls.id,
              paymentId: newPayment.id,
              idempotencyKey: buildNotificationIdempotencyKey(['payment_confirmed', receipt]),
              critical: true,
              read: false,
              createdAt: nowIso,
            },
            ...parentNotifs,
            ...prev.notifications,
          ],
          auditLog: appendAudit(prev, {
            orgId: org.id,
            actorName: 'Safaricom Daraja',
            actorRole: 'system',
            action: 'payment.confirmed',
            target: `${receipt} · ${beneficiary}`,
            newValue: `KES ${input.amountKES.toLocaleString('en-KE')} · ${paidForOther ? 'beneficiary declared' : input.planType}`,
            reason: `STK Push matched Paybill ${org.shortCode}; access credential issued`,
          }),
          lastUpdatedAt: nowIso,
        };
      });
      broadcastLocalSync(`eduquench-workspace:${org.id}`, 'payments');
      broadcastLocalSync(`eduquench-workspace:${org.id}`, 'enrollments');

      return {
        ok: true,
        message: `Confirmed via Daraja (${receipt}). Access code ${accessCode} is ready.`,
        code: accessCode,
      };
    },
    [currentUser, isLiveAuth, refreshWorkspaceData, state.classes, state.enrollments, state.organizations]
  );

  const lookupPastedSms = useCallback(
    (rawText: string): ActionResult => {
      const code = extractMpesaReceipt(rawText);
      if (!code) {
        return {
          ok: false,
          message: 'No valid 10-character M-Pesa receipt code found in the pasted message.',
        };
      }
      const match = state.payments.find((p) => p.mpesaReceipt.toUpperCase() === code);
      if (!match) {
        return {
          ok: false,
          message: `Receipt ${code} was not confirmed by Safaricom Daraja. Pasted SMS text alone cannot grant class access.`,
        };
      }
      return {
        ok: true,
        message: `Matched confirmed payment ${match.mpesaReceipt} for ${match.studentName} (${match.classTitle}). Access code: ${match.accessCode}.`,
        code: match.accessCode,
      };
    },
    [state.payments]
  );

  const requestRefund = useCallback(
    (paymentId: string, reason: string) => {
      setState((prev) => {
        const pay = prev.payments.find((p) => p.id === paymentId);
        if (!pay) return prev;
        return {
          ...prev,
          payments: prev.payments.map((p) =>
            p.id === paymentId ? { ...p, status: 'refund_requested', refundReason: reason } : p
          ),
          auditLog: appendAudit(prev, {
            orgId: pay.orgId,
            actorName: currentUser?.fullName || 'Student',
            actorRole: session?.activeRole || 'student',
            action: 'refund.requested',
            target: pay.mpesaReceipt,
            oldValue: 'confirmed',
            newValue: 'refund_requested',
            reason,
          }),
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [currentUser, session]
  );

  const approveRefundStage = useCallback(
    (paymentId: string, stage: 'teacher' | 'system_admin') => {
      setState((prev) => {
        const pay = prev.payments.find((p) => p.id === paymentId);
        if (!pay) return prev;
        const nextStatus = stage === 'teacher' ? 'refund_teacher_approved' : 'refunded';
        return {
          ...prev,
          payments: prev.payments.map((p) =>
            p.id === paymentId ? { ...p, status: nextStatus } : p
          ),
          auditLog: appendAudit(prev, {
            orgId: pay.orgId,
            actorName: currentUser?.fullName || stage,
            actorRole: session?.activeRole || stage,
            action: stage === 'teacher' ? 'refund.teacher_approved' : 'refund.final_approved',
            target: pay.mpesaReceipt,
            oldValue: pay.status,
            newValue: nextStatus,
            reason: pay.refundReason || 'Approved per two-stage refund policy',
          }),
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [currentUser, session]
  );

  const overrideAttendance = useCallback(
    async (
      recordId: string,
      status: AttendanceStatus,
      reason: string
    ): Promise<ActionResult> => {
      const parsed = createOverrideSchema.safeParse({
        attendanceRecordId: recordId,
        newStatus: status,
        reason,
      });
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Please check the override details.',
        };
      }

      const activeRole = session?.activeRole;
      if (
        !activeRole ||
        (activeRole !== 'teacher' &&
          activeRole !== 'school_admin' &&
          activeRole !== 'system_admin')
      ) {
        return {
          ok: false,
          message: 'Only assigned teachers, school admins, or system admins may override attendance.',
        };
      }

      const rec = state.attendance.find((r) => r.id === parsed.data.attendanceRecordId);
      if (!rec) {
        return { ok: false, message: 'Attendance record could not be found.' };
      }

      const cls = state.classes.find((c) => c.id === rec.classId);
      const actorId = currentUser?.id || 'usr-teacher-1';
      const actorName = currentUser?.fullName || 'Teacher';

      // Enforce class assignment for teachers
      if (
        activeRole === 'teacher' &&
        cls &&
        cls.teacherId !== actorId &&
        !(cls.teacherIds || []).includes(actorId)
      ) {
        return {
          ok: false,
          message: 'You are not assigned as a teacher for this class.',
        };
      }

      const orgId = cls?.orgId || 'org-1';
      const oldEffectiveStatus = getEffectiveAttendanceStatus(rec, state.overrides);
      const nowIso = new Date().toISOString();

      // Call Supabase security-definer RPC when configured with UUID records
      const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (isSupabaseConfigured() && supabase && uuidPattern.test(rec.id)) {
        try {
          const { error } = await supabase.rpc('create_attendance_override', {
            p_attendance_record_id: rec.id,
            p_new_status: parsed.data.newStatus,
            p_reason: parsed.data.reason,
          });
          if (error) {
            return {
              ok: false,
              message: error.message || 'Unable to save override on the server.',
            };
          }
        } catch {
          return {
            ok: false,
            message: 'Network error while saving override. Please try again.',
          };
        }
      }

      const newOverride: AttendanceOverride = {
        id: `ovr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        orgId,
        classId: rec.classId,
        sessionId: rec.sessionId,
        attendanceRecordId: rec.id,
        studentId: rec.studentId,
        studentName: rec.studentName,
        admissionNo: rec.admissionNo,
        // Original computedStatus is NEVER modified
        computedStatus: rec.computedStatus,
        oldStatus: oldEffectiveStatus,
        newStatus: parsed.data.newStatus,
        reason: parsed.data.reason,
        createdBy: actorId,
        createdByName: actorName,
        createdByRole: activeRole,
        createdAt: nowIso,
      };

      setState((prev) => {
        const currentRec = prev.attendance.find((r) => r.id === rec.id);
        if (!currentRec) return prev;
        return {
          ...prev,
          // Keep original computedStatus untouched; mirror latest override summary for legacy views
          attendance: prev.attendance.map((r) =>
            r.id === rec.id
              ? {
                  ...r,
                  overrideStatus: parsed.data.newStatus,
                  overrideReason: parsed.data.reason,
                  overrideBy: actorName,
                  overrideAt: nowIso,
                  status: 'overridden',
                }
              : r
          ),
          // Append-only overrides layer
          overrides: [...(prev.overrides || []), newOverride],
          // Append-only hash-chained audit entry
          auditLog: appendAudit(prev, {
            orgId,
            actorId,
            actorName,
            actorRole: activeRole,
            action: 'attendance.override',
            target: `${currentRec.studentName} (${currentRec.admissionNo})`,
            classId: currentRec.classId,
            sessionId: currentRec.sessionId,
            studentId: currentRec.studentId,
            oldValue: oldEffectiveStatus,
            newValue: parsed.data.newStatus,
            reason: parsed.data.reason,
          }),
          notifications: [
            {
              id: `ntf-ovr-${Date.now()}`,
              orgId,
              userId: currentRec.studentId,
              title: 'Attendance status updated',
              body: `Your attendance for ${cls?.title || 'a class session'} was updated from ${oldEffectiveStatus.replace(/_/g, ' ')} to ${parsed.data.newStatus.replace(/_/g, ' ')} by ${actorName}. Reason: ${parsed.data.reason}`,
              channel: 'in_app',
              category: 'attendance',
              eventType: 'attendance_override',
              actionLabel: 'View attendance',
              actionTarget: 'reports',
              classId: currentRec.classId,
              sessionId: currentRec.sessionId,
              critical: true,
              read: false,
              createdAt: nowIso,
            },
            ...prev.notifications,
          ],
          lastUpdatedAt: nowIso,
        };
      });

      return {
        ok: true,
        message: `Override saved for ${rec.studentName}. Original computed status remains preserved in the immutable audit log.`,
      };
    },
    [currentUser, session, state.attendance, state.classes, state.overrides]
  );

  const resolveReview = useCallback(
    (reviewId: string, decision: 'approved' | 'rejected', note: string) => {
      setState((prev) => {
        const rev = prev.reviews.find((r) => r.id === reviewId);
        if (!rev) return prev;
        const updatedProfiles =
          rev.type === 'device_change' && decision === 'approved' && rev.metaValue
            ? prev.profiles.map((p) =>
                p.id === rev.studentId ? { ...p, registeredDevice: rev.metaValue } : p
              )
            : rev.type === 'join_request' && decision === 'approved'
              ? prev.profiles.map((p) =>
                  p.id === rev.studentId ? { ...p, approved: true } : p
                )
              : prev.profiles;
        return {
          ...prev,
          profiles: updatedProfiles,
          reviews: prev.reviews.map((r) =>
            r.id === reviewId
              ? {
                  ...r,
                  status: decision,
                  resolvedBy: currentUser?.fullName || 'Reviewer',
                  resolvedAt: new Date().toISOString(),
                  resolutionNote: note.trim() || decision,
                }
              : r
          ),
          auditLog: appendAudit(prev, {
            orgId: rev.orgId,
            actorName: currentUser?.fullName || 'Reviewer',
            actorRole: session?.activeRole || 'teacher',
            action: `review.${decision}`,
            target: `${rev.type.replace('_', ' ')} · ${rev.studentName}`,
            newValue: decision,
            reason: note.trim() || undefined,
          }),
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [currentUser, session]
  );

  const updateClassRules = useCallback(
    (classId: string, patch: Partial<AttendanceRule>) => {
      setState((prev) => ({
        ...prev,
        classes: prev.classes.map((c) =>
          c.id === classId ? { ...c, rules: { ...c.rules, ...patch } } : c
        ),
        auditLog: appendAudit(prev, {
          orgId: 'org-1',
          actorName: currentUser?.fullName || 'Teacher',
          actorRole: session?.activeRole || 'teacher',
          action: 'class.rules_updated',
          target: classId,
          newValue: JSON.stringify(patch),
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));
    },
    [currentUser, session]
  );

  const grantExemption = useCallback(
    (classId: string, studentName: string, admissionNo: string, reason: string) => {
      if (!studentName.trim() || !reason.trim()) return;
      const accessCode = `EQ-EX${generateToken(4)}`;
      setState((prev) => ({
        ...prev,
        enrollments: [
          {
            id: `enr-${Date.now()}`,
            classId,
            studentId: `usr-ex-${Date.now()}`,
            studentName: studentName.trim(),
            admissionNo: admissionNo.trim().toUpperCase() || 'ADM-SCH',
            status: 'approved',
            requestedAt: new Date().toISOString(),
            entitlementStatus: 'exempt',
            exemptionReason: reason.trim(),
            accessCode,
          },
          ...prev.enrollments,
        ],
        auditLog: appendAudit(prev, {
          orgId: 'org-1',
          actorName: currentUser?.fullName || 'School Admin',
          actorRole: session?.activeRole || 'school_admin',
          action: 'exemption.granted',
          target: `${studentName.trim()} (${admissionNo || 'SCH'})`,
          newValue: `exempt · ${accessCode}`,
          reason: reason.trim(),
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));
    },
    [currentUser, session]
  );

  const approveOrganization = useCallback(
    async (
      orgId: string,
      status: 'approved' | 'suspended',
      reason?: string
    ): Promise<ActionResult> => {
      if (!session || !currentUser || session.activeRole !== 'system_admin') {
        return {
          ok: false,
          message: 'Only a System Admin can approve or decline school account applications.',
        };
      }
      const org = state.organizations.find((o) => o.id === orgId);
      if (!org) {
        return { ok: false, message: 'School organization not found.' };
      }
      const cleanReason = reason?.trim() || undefined;
      const nowIso = new Date().toISOString();

      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(orgId)) {
        const rpcRes = await supabase.rpc('review_school_application', {
          p_org_id: orgId,
          p_decision: status,
          p_reason: cleanReason ?? null,
        });
        if (rpcRes.error) {
          const msg = rpcRes.error.message.toLowerCase();
          const missing = msg.includes('could not find the function') || msg.includes('does not exist');
          if (!missing) {
            return { ok: false, message: rpcRes.error.message };
          }
          const { error: updErr } = await supabase
            .from('organizations')
            .update({ status })
            .eq('id', orgId);
          if (updErr) {
            return { ok: false, message: updErr.message };
          }
        }
      }

      setState((prev) => {
        const applicantIds = new Set<string>();
        if (org.applicantUserId) applicantIds.add(org.applicantUserId);
        for (const p of prev.profiles) {
          if (p.roles.some((r) => r.orgId === orgId && r.role === 'school_admin')) {
            applicantIds.add(p.id);
          }
        }
        const addedNotifications = Array.from(applicantIds).map((uid) => ({
          id: `ntf-org-${Date.now()}-${uid}`,
          orgId,
          userId: uid,
          title:
            status === 'approved'
              ? 'School account approved!'
              : 'School account application declined',
          body:
            status === 'approved'
              ? `${org.name} has been approved. You now have full School Admin access.`
              : `${org.name} was not approved.${cleanReason ? ` Reason: ${cleanReason}` : ''}`,
          channel: 'in_app' as const,
          category: 'security' as const,
          critical: true,
          read: false,
          createdAt: nowIso,
        }));

        const targetAdminIds = new Set(
          prev.profiles
            .filter(
              (p) =>
                p.id === org.applicantUserId ||
                p.roles.some((r) => r.orgId === orgId && r.role === 'school_admin')
            )
            .map((p) => p.id)
        );

        return {
          ...prev,
          profiles: prev.profiles.map((p) =>
            targetAdminIds.has(p.id)
              ? { ...p, approved: status === 'approved' }
              : p
          ),
          organizations: prev.organizations.map((o) =>
            o.id === orgId
              ? {
                  ...o,
                  status,
                  approvedBy: status === 'approved' ? currentUser.id : o.approvedBy,
                  approvedAt: status === 'approved' ? nowIso : o.approvedAt,
                  rejectionReason: status === 'suspended' ? cleanReason : undefined,
                }
              : o
          ),
          notifications: [...addedNotifications, ...prev.notifications],
          auditLog: appendAudit(prev, {
            orgId,
            actorName: currentUser.fullName || 'System Admin',
            actorRole: 'system_admin',
            action: `school.${status}`,
            target: org.name,
            oldValue: org.status,
            newValue: status,
            reason: cleanReason,
          }),
          lastUpdatedAt: nowIso,
        };
      });

      return {
        ok: true,
        message:
          status === 'approved'
            ? `${org.name} approved. The applicant now has School Admin access.`
            : `${org.name} declined / suspended.`,
      };
    },
    [currentUser, session, state.organizations]
  );

  useEffect(() => {
    const onLocalDemoCreated = (event: Event) => {
      const detail = (event as CustomEvent<Partial<SchoolDemoRequest>>).detail;
      if (!detail || !detail.schoolName) return;
      const demoId = detail.id || `inq-${Date.now()}`;
      const createdAt = detail.createdAt || new Date().toISOString();
      const record: SchoolDemoRequest = {
        id: demoId,
        schoolName: detail.schoolName,
        contactName: detail.contactName || 'Unknown contact',
        role: detail.role || 'Principal / Deputy',
        phone: detail.phone || '',
        email: detail.email || '',
        studentCount: detail.studentCount || '150–400',
        model: detail.model || 'School term subscription',
        notes: detail.notes,
        status: 'new',
        createdAt,
      };
      setState((prev) => {
        const sysAdmins = prev.profiles.filter((p) =>
          p.roles.some((r) => r.role === 'system_admin')
        );
        const newNotifications: NotificationItem[] = sysAdmins.map((admin) => ({
          id: `notif-demo-${demoId}-${admin.id}`,
          orgId: admin.roles.find((r) => r.role === 'system_admin')?.orgId || prev.organizations[0]?.id,
          userId: admin.id,
          title: 'New school demo request',
          body: `${record.schoolName} — ${record.contactName} (${record.role}) requested a walkthrough (${record.studentCount} learners · ${record.model}). Phone: ${record.phone} · Email: ${record.email}.`,
          channel: 'in_app',
          category: 'general',
          eventType: 'demo.requested',
          actionLabel: 'Review demo',
          actionTarget: 'dashboard',
          critical: true,
          read: false,
          createdAt,
        }));
        const existingDemo = prev.demoRequests || [];
        return {
          ...prev,
          demoRequests: [record, ...existingDemo.filter((d) => d.id !== record.id)],
          notifications: [...newNotifications, ...prev.notifications],
          lastUpdatedAt: createdAt,
        };
      });
    };
    window.addEventListener('eduquench:demo-request-created', onLocalDemoCreated);
    return () => window.removeEventListener('eduquench:demo-request-created', onLocalDemoCreated);
  }, []);

  const updateDemoRequestStatus = useCallback(
    async (
      demoId: string,
      status: DemoRequestStatus,
      adminNotes?: string
    ): Promise<ActionResult> => {
      if (!session || !currentUser || session.activeRole !== 'system_admin') {
        return { ok: false, message: 'Only a System Admin can update demo requests.' };
      }
      const cleanNotes = (adminNotes ?? '').trim() || undefined;
      const nowIso = new Date().toISOString();

      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(demoId)) {
        const { error } = await supabase
          .from('demo_requests')
          .update({
            status,
            admin_notes: cleanNotes ?? null,
            reviewed_by: currentUser.id,
            reviewed_at: nowIso,
          })
          .eq('id', demoId);
        if (error) {
          return { ok: false, message: error.message || 'Could not update demo request status.' };
        }
      }

      setState((prev) => ({
        ...prev,
        demoRequests: (prev.demoRequests || []).map((d) =>
          d.id === demoId
            ? {
                ...d,
                status,
                adminNotes: cleanNotes ?? d.adminNotes,
                reviewedBy: currentUser.id,
                reviewedAt: nowIso,
                updatedAt: nowIso,
              }
            : d
        ),
        lastUpdatedAt: nowIso,
      }));

      return { ok: true, message: `Demo request marked as ${status}.` };
    },
    [currentUser, session]
  );

  const updateOrgSettings = useCallback(
    (
      orgId: string,
      patch: { smsBudgetKES?: number; brandLabel?: string; whatsappEnabled?: boolean }
    ) => {
      setState((prev) => ({
        ...prev,
        organizations: prev.organizations.map((o) => (o.id === orgId ? { ...o, ...patch } : o)),
        auditLog: appendAudit(prev, {
          orgId,
          actorName: currentUser?.fullName || 'School Admin',
          actorRole: session?.activeRole || 'school_admin',
          action: 'school.settings_updated',
          target: orgId,
          newValue: JSON.stringify(patch),
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));
    },
    [currentUser, session]
  );

  const sendChatMessage = useCallback(
    (input: {
      classId: string;
      channel: ChatMessage['channel'];
      body: string;
      attachmentName?: string;
    }): ActionResult => {
      if (!input.body.trim()) return { ok: false, message: 'Write a message first.' };
      const role = session?.activeRole || 'student';
      if (input.channel === 'announcements' && role !== 'teacher' && role !== 'assistant' && role !== 'school_admin' && role !== 'system_admin') {
        return { ok: false, message: 'Only teachers and admins can post in announcements.' };
      }
      const msg: ChatMessage = {
        id: `msg-${Date.now()}`,
        classId: input.classId,
        channel: input.channel,
        authorId: currentUser?.id || '',
        authorName: currentUser?.fullName || 'Student',
        authorRole: role,
        recipientTeacherId:
          input.channel === 'private_teacher'
            ? state.classes.find((c) => c.id === input.classId)?.teacherId
            : undefined,
        body: input.body.trim(),
        attachmentName: input.attachmentName,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        messages: [...prev.messages, msg],
        lastUpdatedAt: new Date().toISOString(),
      }));
      return { ok: true, message: 'Message sent.' };
    },
    [currentUser, session]
  );

  const togglePinMessage = useCallback((messageId: string) => {
    setState((prev) => ({
      ...prev,
      messages: prev.messages.map((m) =>
        m.id === messageId ? { ...m, pinned: !m.pinned } : m
      ),
    }));
  }, []);

  const deleteMessage = useCallback(
    (messageId: string) => {
      setState((prev) => ({
        ...prev,
        messages: prev.messages.filter((m) => m.id !== messageId),
        auditLog: appendAudit(prev, {
          orgId: 'org-1',
          actorName: currentUser?.fullName || 'Moderator',
          actorRole: session?.activeRole || 'teacher',
          action: 'chat.message_deleted',
          target: messageId,
        }),
      }));
    },
    [currentUser, session]
  );

  const issueCertificate = useCallback(
    (studentId: string, classId: string): ActionResult => {
      const student = state.profiles.find((p) => p.id === studentId);
      const cls = state.classes.find((c) => c.id === classId);
      if (!student || !cls) return { ok: false, message: 'Student or class not found.' };
      if (student.isMinor && !student.guardianConsentAt) {
        return {
          ok: false,
          message: 'Guardian consent must be recorded before issuing a public certificate for a minor.',
        };
      }
      const code = `EQ-2027-${generateToken(4)}`;
      const records = state.attendance.filter(
        (r) => r.classId === classId && r.studentId === studentId
      );
      const verified = records.filter((r) =>
        ['verified_present', 'excused', 'overridden'].includes(r.status)
      ).length;
      const pct = records.length ? Math.round((verified / records.length) * 100) : 95;
      setState((prev) => ({
        ...prev,
        certificates: [
          {
            id: `cert-${Date.now()}`,
            code,
            orgName: prev.organizations[0].name,
            studentId,
            studentName: student.fullName,
            classTitle: cls.title,
            periodLabel: cls.periodName,
            issuedAt: new Date().toISOString(),
            status: 'valid',
            guardianConsented: true,
            attendancePct: pct,
          },
          ...prev.certificates,
        ],
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorName: currentUser?.fullName || 'Admin',
          actorRole: session?.activeRole || 'school_admin',
          action: 'certificate.issued',
          target: `${code} · ${student.fullName}`,
          newValue: 'valid',
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));
      return { ok: true, message: `Issued verifiable certificate ${code}.`, code };
    },
    [currentUser, session, state.attendance, state.classes, state.profiles]
  );

  const revokeCertificate = useCallback(
    (certId: string) => {
      setState((prev) => {
        const cert = prev.certificates.find((c) => c.id === certId);
        if (!cert) return prev;
        return {
          ...prev,
          certificates: prev.certificates.map((c) =>
            c.id === certId ? { ...c, status: 'revoked' } : c
          ),
          auditLog: appendAudit(prev, {
            orgId: 'org-1',
            actorName: currentUser?.fullName || 'Admin',
            actorRole: session?.activeRole || 'school_admin',
            action: 'certificate.revoked',
            target: cert.code,
            oldValue: 'valid',
            newValue: 'revoked',
          }),
        };
      });
    },
    [currentUser, session]
  );

  const logExport = useCallback(
    (reportName: string, format: 'CSV' | 'PDF') => {
      setState((prev) => ({
        ...prev,
        auditLog: appendAudit(prev, {
          orgId: session?.activeOrgId || 'org-1',
          actorName: currentUser?.fullName || 'Staff',
          actorRole: session?.activeRole || 'teacher',
          action: `report.exported_${format.toLowerCase()}`,
          target: reportName,
          newValue: format,
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));
    },
    [currentUser, session]
  );

  const recordReportExport = useCallback(
    async (input: {
      reportType: string;
      reportName: string;
      format: 'CSV' | 'PDF';
      classId?: string;
      classTitle?: string;
      programName?: string;
      periodLabel?: string;
      rowCount: number;
      filename: string;
    }) => {
      const nowIso = new Date().toISOString();
      const orgId = session?.activeOrgId || 'org-1';
      const actorId = currentUser?.id || 'usr-staff';
      const actorName = currentUser?.fullName || 'Staff';
      const actorRole = session?.activeRole || 'teacher';

      const exportRecord: ReportExportRecord = {
        id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        orgId,
        reportType: input.reportType,
        reportName: input.reportName,
        classId: input.classId,
        classTitle: input.classTitle,
        programName: input.programName,
        periodLabel: input.periodLabel,
        format: input.format,
        rowCount: input.rowCount,
        filename: input.filename,
        generatedBy: actorId,
        generatedByName: actorName,
        generatedByRole: actorRole,
        createdAt: nowIso,
      };

      const uuidPattern =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (isSupabaseConfigured() && supabase && uuidPattern.test(orgId) && uuidPattern.test(actorId)) {
        await supabase.from('report_exports').insert({
          org_id: orgId,
          report_type: input.reportType,
          report_name: input.reportName,
          class_id: input.classId && uuidPattern.test(input.classId) ? input.classId : null,
          format: input.format,
          row_count: input.rowCount,
          filename: input.filename,
          generated_by: actorId,
          generated_by_name: actorName,
          generated_by_role: actorRole,
          filters: { periodLabel: input.periodLabel || '', programName: input.programName || '' },
        });
      }

      setState((prev) => ({
        ...prev,
        reportExports: [exportRecord, ...(prev.reportExports || [])].slice(0, 100),
        auditLog: appendAudit(prev, {
          orgId,
          actorId,
          actorName,
          actorRole,
          action: `report.exported_${input.format.toLowerCase()}`,
          target: `${input.reportName} (${input.rowCount} rows)`,
          classId: input.classId,
          newValue: `${input.format} · ${input.filename}`,
        }),
        lastUpdatedAt: nowIso,
      }));
    },
    [currentUser, session]
  );

  const verifyAuditChain = useCallback(async () => {
    let expectedPrev = '000000000000000000000000';
    for (const entry of state.auditLog) {
      if (entry.prevHash !== expectedPrev) {
        return { valid: false, checked: entry.seq, brokenAtSeq: entry.seq };
      }
      const payload = JSON.stringify({
        seq: entry.seq,
        action: entry.action,
        target: entry.target,
        actorName: entry.actorName,
        newValue: entry.newValue || '',
        timestamp: entry.timestamp,
        prev: entry.prevHash,
      });
      const computed = syncHash(payload);
      if (computed !== entry.hash) {
        return { valid: false, checked: entry.seq, brokenAtSeq: entry.seq };
      }
      expectedPrev = entry.hash;
    }
    return { valid: true, checked: state.auditLog.length };
  }, [state.auditLog]);

  const toggleNotificationPref = useCallback(
    (channel: keyof Profile['notificationsEnabled']) => {
      if (!currentUser) return;
      setState((prev) => {
        const nextProfiles = prev.profiles.map((p) =>
          p.id === currentUser.id
            ? {
                ...p,
                notificationsEnabled: {
                  ...p.notificationsEnabled,
                  [channel]: !p.notificationsEnabled[channel],
                },
              }
            : p
        );
        const existingPrefs =
          prev.notificationPreferences?.[currentUser.id] || DEFAULT_NOTIFICATION_PREFERENCES;
        const mappedKey: keyof NotificationPreferences =
          channel === 'push'
            ? 'pushEnabled'
            : channel === 'email'
              ? 'emailEnabled'
              : channel === 'sms'
                ? 'smsEnabled'
                : 'whatsappEnabled';
        return {
          ...prev,
          profiles: nextProfiles,
          notificationPreferences: {
            ...(prev.notificationPreferences || {}),
            [currentUser.id]: {
              ...existingPrefs,
              [mappedKey]: !existingPrefs[mappedKey],
            },
          },
        };
      });
    },
    [currentUser]
  );

  const updateNotificationPreferences = useCallback(
    (patch: Partial<NotificationPreferences>) => {
      if (!currentUser) return;
      setState((prev) => {
        const currentPrefs =
          prev.notificationPreferences?.[currentUser.id] || {
            ...DEFAULT_NOTIFICATION_PREFERENCES,
            pushEnabled: currentUser.notificationsEnabled.push,
            emailEnabled: currentUser.notificationsEnabled.email,
            smsEnabled: currentUser.notificationsEnabled.sms,
            whatsappEnabled: currentUser.notificationsEnabled.whatsapp,
          };
        const merged: NotificationPreferences = { ...currentPrefs, ...patch };
        return {
          ...prev,
          notificationPreferences: {
            ...(prev.notificationPreferences || {}),
            [currentUser.id]: merged,
          },
          profiles: prev.profiles.map((p) =>
            p.id === currentUser.id
              ? {
                  ...p,
                  notificationsEnabled: {
                    push: merged.pushEnabled,
                    email: merged.emailEnabled,
                    sms: merged.smsEnabled,
                    whatsapp: merged.whatsappEnabled,
                  },
                }
              : p
          ),
          lastUpdatedAt: new Date().toISOString(),
        };
      });
    },
    [currentUser]
  );

  const markNotificationRead = useCallback(
    (notificationId: string) => {
      if (!currentUser) return;
      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === notificationId && n.userId === currentUser.id
            ? { ...n, read: true, readAt: n.readAt || nowIso }
            : n
        ),
      }));
      if (isLiveAuth && isSupabaseConfigured()) {
        void markNotificationReadRemote(notificationId, currentUser.id).then((res) => {
          if (!res.ok) void refreshWorkspaceData('notifications');
        });
      }
    },
    [currentUser, isLiveAuth, refreshWorkspaceData]
  );

  const markNotificationsRead = useCallback(() => {
    if (!currentUser) return;
    const nowIso = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.userId === currentUser.id ? { ...n, read: true, readAt: n.readAt || nowIso } : n
      ),
    }));
    if (isLiveAuth && isSupabaseConfigured()) {
      void markAllNotificationsReadRemote(currentUser.id).then((res) => {
        if (!res.ok) void refreshWorkspaceData('notifications');
      });
    }
  }, [currentUser, isLiveAuth, refreshWorkspaceData]);

  const sendAnnouncement = useCallback(
    async (input: AnnouncementInput): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const parsed = announcementSchema.safeParse(input);
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Check your announcement details.',
        };
      }
      const data = parsed.data;
      const role = session.activeRole;
      if (role !== 'teacher' && role !== 'school_admin' && role !== 'system_admin') {
        return { ok: false, message: 'Only teachers and administrators can send announcements.' };
      }
      if (data.scope === 'institution' && role === 'teacher') {
        return {
          ok: false,
          message: 'Teachers may announce to assigned classes or students. Only admins can send institution-wide notices.',
        };
      }

      const orgId = session.activeOrgId || 'org-1';
      let recipientProfiles: Profile[] = [];

      if (data.scope === 'institution') {
        recipientProfiles = state.profiles.filter((p) =>
          p.roles.some((r) => r.orgId === orgId)
        );
      } else if (data.scope === 'program') {
        const progClassIds = new Set(
          state.classes
            .filter((c) => c.orgId === orgId && c.programName === data.programName)
            .map((c) => c.id)
        );
        const studentIds = new Set(
          state.enrollments.filter((e) => progClassIds.has(e.classId)).map((e) => e.studentId)
        );
        recipientProfiles = state.profiles.filter((p) => studentIds.has(p.id));
      } else if (data.scope === 'class') {
        const cls = state.classes.find((c) => c.id === data.classId);
        if (!cls) return { ok: false, message: 'Select a valid class.' };
        if (
          role === 'teacher' &&
          cls.teacherId !== currentUser.id &&
          !(cls.teacherIds || []).includes(currentUser.id)
        ) {
          return { ok: false, message: 'You can only announce to classes assigned to you.' };
        }
        const classEnrollments = state.enrollments.filter((e) => e.classId === cls.id);
        const approvedEnrollments = classEnrollments.filter((e) => e.status === 'approved');
        const activeEnrollments =
          approvedEnrollments.length > 0
            ? approvedEnrollments
            : classEnrollments.filter((e) => e.status !== 'rejected');

        const studentIds = new Set(activeEnrollments.map((e) => e.studentId));
        const matchedById = new Map<string, Profile>();

        for (const enr of activeEnrollments) {
          const prof = state.profiles.find((p) => p.id === enr.studentId);
          if (prof) {
            matchedById.set(prof.id, prof);
            if (prof.createdByParentId) {
              const parent = state.profiles.find((p) => p.id === prof.createdByParentId);
              if (parent) matchedById.set(parent.id, parent);
            }
          } else if (enr.studentId) {
            matchedById.set(enr.studentId, {
              id: enr.studentId,
              fullName: enr.studentName || 'Student',
              email: '',
              phone: '',
              admissionNo: enr.admissionNo,
              isMinor: false,
              roles: [{ orgId: enr.orgId || orgId, role: 'student' }],
              avatarInitials: (enr.studentName || 'ST').slice(0, 2).toUpperCase(),
              approved: true,
              notificationsEnabled: { push: true, email: false, sms: false, whatsapp: false },
            });
          }
        }

        for (const p of state.profiles) {
          if (p.linkedChildIds?.some((cid) => studentIds.has(cid))) {
            matchedById.set(p.id, p);
          }
        }

        recipientProfiles = Array.from(matchedById.values());
      } else if (data.scope === 'parents') {
        recipientProfiles = state.profiles.filter(
          (p) =>
            p.roles.some((r) => r.orgId === orgId && r.role === 'parent') &&
            (!data.recipientIds?.length || data.recipientIds.includes(p.id))
        );
      } else if (data.scope === 'students') {
        const chosen = new Set(data.recipientIds || []);
        recipientProfiles = state.profiles.filter((p) => chosen.has(p.id));
      }

      if (recipientProfiles.length === 0) {
        return {
          ok: false,
          message: 'No matching recipients found for the selected audience.',
        };
      }

      const nowIso = new Date().toISOString();
      const createdInApp: NotificationItem[] = [];
      const deliveryLogs: NotificationDeliveryLog[] = [];
      let emailSentCount = 0;
      let emailNotConfiguredCount = 0;
      let emailFailedCount = 0;

      for (const recipient of recipientProfiles) {
        const prefs = state.notificationPreferences?.[recipient.id];
        const allowInApp = shouldDeliverInApp('general', false, prefs);
        const idemKey = buildNotificationIdempotencyKey([
          'announcement',
          orgId,
          data.scope,
          data.classId || data.programName || 'all',
          recipient.id,
          data.title.slice(0, 40),
          nowIso.slice(0, 13),
        ]);

        const alreadyExists = state.notifications.some((n) => n.idempotencyKey === idemKey);
        if (allowInApp && !alreadyExists) {
          const ntfId = `ntf-ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          createdInApp.push({
            id: ntfId,
            orgId,
            userId: recipient.id,
            title: data.title,
            body: data.body,
            channel: 'in_app',
            category: 'general',
            eventType: 'announcement',
            actionLabel: data.actionLabel || 'Open notifications',
            actionTarget: data.actionTarget || 'notifications',
            classId: data.classId,
            idempotencyKey: idemKey,
            critical: false,
            read: false,
            createdAt: nowIso,
          });
          deliveryLogs.push({
            id: `log-inapp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            orgId,
            notificationId: ntfId,
            userId: recipient.id,
            channel: 'in_app',
            provider: 'eduquench_app',
            status: 'delivered',
            subject: data.title,
            createdAt: nowIso,
          });
        }

        if (data.sendEmail && recipient.email) {
          const emailAllowed = prefs?.emailEnabled !== false && recipient.notificationsEnabled.email;
          if (!emailAllowed) continue;
          const res = await sendEmailViaBackend({
            to: recipient.email,
            recipientName: recipient.fullName,
            subject: data.title,
            body: data.body,
            category: 'general',
            actionLabel: data.actionLabel || 'Open Eduquench',
          });
          if (res.status === 'sent') emailSentCount += 1;
          else if (res.status === 'not_configured') emailNotConfiguredCount += 1;
          else emailFailedCount += 1;

          deliveryLogs.push({
            id: `log-email-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            orgId,
            userId: recipient.id,
            recipientEmail: recipient.email,
            channel: 'email',
            provider: res.provider,
            status: res.status,
            subject: data.title,
            providerMessageId: res.providerMessageId,
            errorMessage: res.ok ? undefined : res.message,
            createdAt: nowIso,
          });
        }
      }

      const isUuidVal = (val?: string | null) =>
        Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

      let remoteNotifiedCount: number | null = null;
      let remoteErrorMessage: string | null = null;

      if (isLiveAuth && supabase && isSupabaseConfigured() && isUuidVal(orgId)) {
        const rpcScope = data.scope === 'program' ? 'students' : data.scope;
        const rpcRecipientIds =
          data.scope === 'institution' || data.scope === 'class'
            ? null
            : recipientProfiles.map((p) => p.id).filter((id) => isUuidVal(id));
        const rpcClassId = isUuidVal(data.classId) ? data.classId : null;

        const { data: rpcRes, error: rpcErr } = await supabase.rpc('send_scoped_announcement', {
          p_org_id: orgId,
          p_scope: rpcScope,
          p_class_id: rpcClassId,
          p_recipient_ids: rpcRecipientIds,
          p_title: data.title,
          p_body: data.body,
          p_action_label: data.actionLabel || (data.actionTarget === 'chat' ? 'Open lesson' : 'View announcement'),
          p_action_target: data.actionTarget || 'notifications',
        });

        if (rpcErr) {
          remoteErrorMessage = rpcErr.message;
        } else if (rpcRes && typeof rpcRes === 'object' && 'recipients_notified' in rpcRes) {
          const count = Number((rpcRes as { recipients_notified?: unknown }).recipients_notified);
          if (Number.isFinite(count)) remoteNotifiedCount = count;
        }
      }

      const deliveredCount =
        remoteNotifiedCount !== null ? remoteNotifiedCount : createdInApp.length;

      setState((prev) => ({
        ...prev,
        notifications: [...createdInApp, ...prev.notifications],
        notificationDeliveryLogs: [
          ...deliveryLogs,
          ...(prev.notificationDeliveryLogs || []),
        ].slice(0, 200),
        auditLog: appendAudit(prev, {
          orgId,
          actorId: currentUser.id,
          actorName: currentUser.fullName,
          actorRole: role,
          action: 'announcement.sent',
          target: `${data.title} (${data.scope})`,
          classId: data.classId,
          newValue: `${deliveredCount} in-app${data.sendEmail ? ` · ${emailSentCount} emails sent` : ''}`,
        }),
        lastUpdatedAt: nowIso,
      }));

      if (remoteErrorMessage) {
        return {
          ok: true,
          message: `Saved locally for ${createdInApp.length} recipient(s), but cross-device dashboard sync failed: ${remoteErrorMessage}`,
        };
      }
      if (data.sendEmail && emailNotConfiguredCount > 0 && emailSentCount === 0) {
        return {
          ok: true,
          message: `Sent ${deliveredCount} in-app announcement(s). Email was NOT sent because the email provider (RESEND_API_KEY) is not configured on the backend.`,
        };
      }
      if (data.sendEmail && emailFailedCount > 0) {
        return {
          ok: true,
          message: `Sent ${deliveredCount} in-app announcement(s). ${emailSentCount} email(s) sent; ${emailFailedCount} failed (see Delivery log).`,
        };
      }
      return {
        ok: true,
        message: `Announcement sent — ${deliveredCount} recipient(s) notified on their dashboard${data.sendEmail ? ` (${emailSentCount} email(s) delivered)` : ''}.`,
      };
    },
    [currentUser, isLiveAuth, session, state.classes, state.enrollments, state.notificationPreferences, state.notifications, state.profiles]
  );

  const scheduleSessionReminders = useCallback(
    async (
      sessionId: string,
      offsets: number[],
      includeEmail: boolean
    ): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      if (!['teacher', 'school_admin', 'system_admin'].includes(session.activeRole)) {
        return { ok: false, message: 'Only teachers or administrators can configure reminders.' };
      }
      const parsed = reminderScheduleSchema.safeParse({ offsets, includeEmail });
      if (!parsed.success) {
        return {
          ok: false,
          message: parsed.error.issues[0]?.message || 'Select at least one reminder offset.',
        };
      }
      const ses = state.sessions.find((s) => s.id === sessionId);
      if (!ses) return { ok: false, message: 'Session not found.' };
      if (ses.status === 'cancelled') {
        return {
          ok: false,
          message: 'Reminders cannot be scheduled for a cancelled session.',
        };
      }
      const cls = state.classes.find((c) => c.id === ses.classId);
      if (!cls) return { ok: false, message: 'Class not found.' };

      const nowIso = new Date().toISOString();
      const startMs = new Date(ses.startsAt).getTime();
      const newSchedules: NotificationSchedule[] = [];
      let skippedDuplicates = 0;

      for (const offset of parsed.data.offsets) {
        const key = buildNotificationIdempotencyKey(['session_reminder', ses.id, offset]);
        const exists = (state.notificationSchedules || []).some(
          (sc) => sc.idempotencyKey === key && sc.status !== 'cancelled'
        );
        if (exists) {
          skippedDuplicates += 1;
          continue;
        }
        newSchedules.push({
          id: `sch-${Date.now()}-${offset}-${Math.random().toString(36).slice(2, 5)}`,
          orgId: cls.orgId,
          classId: cls.id,
          sessionId: ses.id,
          sessionTitle: ses.title,
          offsetMinutes: offset,
          scheduledFor: new Date(startMs - offset * 60 * 1000).toISOString(),
          includeEmail: parsed.data.includeEmail,
          status: 'scheduled',
          idempotencyKey: key,
          createdByName: currentUser.fullName,
          createdAt: nowIso,
        });
      }

      if (newSchedules.length === 0) {
        return {
          ok: false,
          message: 'Those reminder schedules already exist for this session (duplicates prevented).',
        };
      }

      setState((prev) => ({
        ...prev,
        notificationSchedules: [...newSchedules, ...(prev.notificationSchedules || [])],
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorId: currentUser.id,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'reminders.scheduled',
          target: ses.title,
          classId: cls.id,
          sessionId: ses.id,
          newValue: parsed.data.offsets.map((m) => `${m}m`).join(', '),
        }),
        lastUpdatedAt: nowIso,
      }));

      return {
        ok: true,
        message: `Scheduled ${newSchedules.length} reminder(s) for “${ses.title}”${skippedDuplicates ? ` (${skippedDuplicates} duplicate skipped)` : ''}.`,
      };
    },
    [currentUser, session, state.classes, state.notificationSchedules, state.sessions]
  );

  const resetDemoData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(INITIAL_STATE);
  }, []);

  const switchActiveOrg = useCallback(
    (orgId: string) => {
      setSession((prev) => {
        if (!prev) return prev;
        if (isLiveAuth && currentUser) {
          const isSysAdmin = currentUser.roles.some((r) => r.role === 'system_admin');
          const allowed = isSysAdmin || currentUser.roles.some((r) => r.orgId === orgId);
          if (!allowed) return prev;
          void saveAccountPreferences({ activeOrgId: orgId });
        }
        return { ...prev, activeOrgId: orgId };
      });
    },
    [currentUser, isLiveAuth]
  );

  const createSchool = useCallback(
    async (input: SchoolSetupInput): Promise<ActionResult> => {
      if (!session || !currentUser) {
        return { ok: false, message: 'Sign in before creating a school.' };
      }
      const isSystemAdmin =
        session.activeRole === 'system_admin' ||
        currentUser.roles.some((r) => r.role === 'system_admin');
      const isFirstSchool = state.organizations.length === 0;

      if (!isSystemAdmin && !isFirstSchool) {
        return {
          ok: false,
          message: 'Only a System Admin or the very first user can create a new school.',
        };
      }

      const duplicate = state.organizations.some(
        (o) => o.shortCode === input.shortCode.trim()
      );
      if (duplicate) {
        return {
          ok: false,
          message: `Paybill / Till ${input.shortCode.trim()} is already registered.`,
        };
      }

      let newId = `org-${Date.now()}`;
      let status: Organization['status'] = isSystemAdmin ? 'approved' : 'pending';

      // Attempt real Supabase atomic RPC when connected; fall back gracefully if migration is pending
      if (supabase && isSupabaseConfigured()) {
        const { data, error } = await supabase.rpc('create_school_with_admin', {
          p_name: input.name.trim(),
          p_county: input.county.trim(),
          p_short_code: input.shortCode.trim(),
          p_short_code_type: input.shortCodeType,
          p_logo_url: input.logoUrl?.trim() || null,
          p_brand_label: input.brandLabel?.trim() || input.name.trim(),
        });
        if (!error && data && typeof data === 'object' && 'id' in data) {
          const row = data as { id: string; status?: Organization['status'] };
          newId = row.id;
          if (row.status) status = row.status;
        }
      }

      const newOrg: Organization = {
        id: newId,
        name: input.name.trim(),
        county: input.county.trim(),
        shortCode: input.shortCode.trim(),
        shortCodeType: input.shortCodeType,
        status,
        brandLabel: input.brandLabel?.trim() || input.name.trim(),
        logoUrl: input.logoUrl?.trim() || undefined,
        accentHex: '#0B3D91',
        commissionPct: 4.5,
        smsBudgetKES: 12000,
        smsSpentKES: 0,
        whatsappEnabled: false,
        createdAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        organizations: [...prev.organizations, newOrg],
        profiles: prev.profiles.map((p) =>
          p.id === currentUser.id
            ? {
                ...p,
                roles: p.roles.some((r) => r.orgId === newOrg.id && r.role === 'school_admin')
                  ? p.roles
                  : [...p.roles, { orgId: newOrg.id, role: 'school_admin' }],
              }
            : p
        ),
        auditLog: appendAudit(prev, {
          orgId: newOrg.id,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'school.created',
          target: `${newOrg.name} (${newOrg.shortCodeType} ${newOrg.shortCode})`,
          newValue: `${status}; creator granted school_admin`,
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      setSession((prev) =>
        prev
          ? {
              ...prev,
              activeOrgId: newOrg.id,
              activeRole: isSystemAdmin ? 'system_admin' : 'school_admin',
            }
          : prev
      );

      return {
        ok: true,
        message: `${newOrg.name} created. You are assigned as School Admin.`,
      };
    },
    [currentUser, session, state.organizations]
  );

  const updateSchool = useCallback(
    async (orgId: string, input: SchoolSetupInput): Promise<ActionResult> => {
      if (!session || !currentUser) {
        return { ok: false, message: 'Sign in required.' };
      }
      const canManage =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      if (!canManage) {
        return { ok: false, message: 'Only School Admins can update school details.' };
      }
      const existing = state.organizations.find((o) => o.id === orgId);
      if (!existing) return { ok: false, message: 'School not found.' };
      if (session.activeRole !== 'system_admin' && existing.status !== 'approved') {
        return {
          ok: false,
          message: 'Your school account must be approved before updating school details.',
        };
      }

      const duplicate = state.organizations.some(
        (o) => o.id !== orgId && o.shortCode === input.shortCode.trim()
      );
      if (duplicate) {
        return {
          ok: false,
          message: `Paybill / Till ${input.shortCode.trim()} is already used by another school.`,
        };
      }

      if (supabase && isSupabaseConfigured()) {
        await supabase
          .from('organizations')
          .update({
            name: input.name.trim(),
            county: input.county.trim(),
            short_code: input.shortCode.trim(),
            short_code_type: input.shortCodeType,
            brand_label: input.brandLabel?.trim() || input.name.trim(),
            logo_url: input.logoUrl?.trim() || null,
          })
          .eq('id', orgId);
      }

      setState((prev) => ({
        ...prev,
        organizations: prev.organizations.map((o) =>
          o.id === orgId
            ? {
                ...o,
                name: input.name.trim(),
                county: input.county.trim(),
                shortCode: input.shortCode.trim(),
                shortCodeType: input.shortCodeType,
                brandLabel: input.brandLabel?.trim() || input.name.trim(),
                logoUrl: input.logoUrl?.trim() || undefined,
              }
            : o
        ),
        auditLog: appendAudit(prev, {
          orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'school.updated',
          target: input.name.trim(),
          oldValue: `${existing.name} (${existing.shortCode})`,
          newValue: `${input.name.trim()} (${input.shortCode.trim()})`,
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      return { ok: true, message: 'School details saved.' };
    },
    [currentUser, session, state.organizations]
  );

  const createClass = useCallback(
    async (input: ClassSetupInput): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const canCreate =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      if (!canCreate) {
        return { ok: false, message: 'Only School Admins can create new classes.' };
      }
      const org = state.organizations.find((o) => o.id === session.activeOrgId) ?? state.organizations[0];
      if (!org) return { ok: false, message: 'Create a school before adding classes.' };
      if (session.activeRole !== 'system_admin' && org.status !== 'approved') {
        return {
          ok: false,
          message: 'Your school account must be approved before creating classes.',
        };
      }

      const prefix = org.shortCode.slice(0, 3) || 'EDU';
      const inviteCode = `${prefix}-${generateToken(4)}`;
      const fullTitle = input.title.includes('—')
        ? input.title.trim()
        : `${input.title.trim()} — ${input.subject.trim()}`;

      let newId = `cls-${Date.now()}`;

      const isUuid = (val?: string | null) =>
        Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

      if (supabase && isSupabaseConfigured()) {
        if (!isUuid(org.id)) {
          return {
            ok: false,
            message: 'School organization ID is not synced to Supabase yet. Refresh and try again.',
          };
        }

        const primaryTeacherId = isUuid(input.teacherIds[0]) ? input.teacherIds[0] : null;
        const baseInsert = {
          org_id: org.id,
          period_name: input.periodName.trim(),
          program_name: input.programName?.trim() || null,
          title: fullTitle,
          cohort: `${input.academicLevel.trim()} · ${input.subject.trim()}`,
          type: input.type,
          teacher_id: primaryTeacherId,
          schedule_summary: input.scheduleSummary?.trim() || 'Schedule sessions in EAT',
          fee_full_kes: input.feeFullKES,
          fee_per_session_kes:
            input.feePerSessionKES !== undefined
              ? Math.max(0, Math.round(input.feePerSessionKES))
              : Math.round(input.feeFullKES / 10),
          fee_monthly_kes:
            input.feeMonthlyKES !== undefined
              ? Math.max(0, Math.round(input.feeMonthlyKES))
              : Math.round(input.feeFullKES / 3),
          fee_installment_kes:
            input.feeInstallmentKES !== undefined
              ? Math.max(0, Math.round(input.feeInstallmentKES))
              : Math.round(input.feeFullKES / 2),
          invite_code: inviteCode,
          meeting_platform: input.meetingPlatform,
          meeting_url: input.meetingUrl?.trim() || null,
        };

        let insertRes = await supabase
          .from('classes')
          .insert({
            ...baseInsert,
            subject: input.subject.trim(),
            academic_level: input.academicLevel.trim(),
          })
          .select('id')
          .single();

        // Fallback cleanly if optional subject/academic_level columns are not migrated yet
        if (
          insertRes.error &&
          (insertRes.error.code === '42703' ||
            /subject|academic_level|stream_label/i.test(insertRes.error.message || ''))
        ) {
          insertRes = await supabase
            .from('classes')
            .insert(baseInsert)
            .select('id')
            .single();
        }

        if (insertRes.error || !insertRes.data?.id) {
          const msg = insertRes.error?.message || 'Unable to save class to Supabase.';
          const hint = /row-level security|permission denied/i.test(msg)
            ? ' Run supabase/migrations/20261231_fix_classes_and_teachers.sql in Supabase SQL Editor and verify your School Admin account is approved.'
            : '';
          return { ok: false, message: `Class not saved: ${msg}${hint}` };
        }

        newId = insertRes.data.id;
        const staffRows = [...new Set(input.teacherIds)]
          .filter((uid) => isUuid(uid))
          .map((uid) => ({
            org_id: org.id,
            class_id: newId,
            user_id: uid,
            staff_role: 'teacher',
          }));
        if (staffRows.length > 0) {
          const { error: staffErr } = await supabase.from('class_staff').upsert(staffRows, {
            onConflict: 'class_id,user_id',
          });
          if (
            staffErr &&
            staffErr.code !== 'PGRST205' &&
            !/class_staff|does not exist/i.test(staffErr.message || '')
          ) {
            console.warn('[createClass] class_staff upsert warning:', staffErr.message);
          }
        }
      }

      const newClass: ClassCourse = {
        id: newId,
        orgId: org.id,
        periodName: input.periodName.trim(),
        programName: input.programName?.trim() || '',
        title: fullTitle,
        subject: input.subject.trim(),
        academicLevel: input.academicLevel.trim(),
        cohort: `${input.academicLevel.trim()} · ${input.subject.trim()}`,
        type: input.type,
        teacherId: input.teacherIds[0],
        teacherIds: [...new Set(input.teacherIds)],
        scheduleSummary: input.scheduleSummary?.trim() || 'Schedule sessions in EAT',
        feeFullKES: input.feeFullKES,
        feePerSessionKES:
          input.feePerSessionKES !== undefined
            ? Math.max(0, Math.round(input.feePerSessionKES))
            : Math.round(input.feeFullKES / 10),
        feeMonthlyKES:
          input.feeMonthlyKES !== undefined
            ? Math.max(0, Math.round(input.feeMonthlyKES))
            : Math.round(input.feeFullKES / 3),
        feeInstallmentKES:
          input.feeInstallmentKES !== undefined
            ? Math.max(0, Math.round(input.feeInstallmentKES))
            : Math.round(input.feeFullKES / 2),
        inviteCode,
        meetingPlatform: input.meetingPlatform,
        meetingUrl: input.meetingUrl?.trim() || '',
        rules: {
          minPresencePct: 75,
          lateThresholdMinutes: 20,
          earlyDepartureMinutes: 20,
          disconnectGraceMinutes: 10,
          requiredChecksPassed: 2,
          rotatingCodeSeconds: 30,
          strictMode: true,
          optionalSelfieCheck: false,
          recordingCountsAsAttendance: true,
        },
      };

      setState((prev) => ({
        ...prev,
        classes: [newClass, ...prev.classes],
        auditLog: appendAudit(prev, {
          orgId: org.id,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'class.created',
          target: `${newClass.title} (${newClass.inviteCode})`,
          newValue: `${newClass.teacherIds.length} teacher(s) assigned`,
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));
      if (supabase && isSupabaseConfigured() && isUuid(org.id)) {
        broadcastLocalSync(`eduquench-workspace:${org.id}`, 'classes');
        void refreshWorkspaceData('classes');
      }

      return { ok: true, message: `Class “${newClass.title}” created.`, code: inviteCode };
    },
    [currentUser, refreshWorkspaceData, session, state.organizations]
  );

  const updateClass = useCallback(
    async (classId: string, input: ClassSetupInput): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const existing = state.classes.find((c) => c.id === classId);
      if (!existing) return { ok: false, message: 'Class not found.' };

      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      const isAssignedTeacher =
        session.activeRole === 'teacher' &&
        (existing.teacherId === currentUser.id ||
          (existing.teacherIds ?? []).includes(currentUser.id));

      if (!isAdmin && !isAssignedTeacher) {
        return { ok: false, message: 'You can only edit classes assigned to you.' };
      }

      const fullTitle = input.title.trim();
      const uniqueTeachers = [...new Set(input.teacherIds)];

      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(classId)) {
        const candidateTeacherId = uniqueTeachers[0] || existing.teacherId;
        const baseUpdate = {
          period_name: input.periodName.trim(),
          program_name: input.programName?.trim() || null,
          title: fullTitle,
          cohort: `${input.academicLevel.trim()} · ${input.subject.trim()}`,
          type: input.type,
          teacher_id:
            candidateTeacherId && /^[0-9a-f-]{36}$/i.test(candidateTeacherId)
              ? candidateTeacherId
              : null,
          schedule_summary: input.scheduleSummary?.trim() || existing.scheduleSummary,
          fee_full_kes: input.feeFullKES,
          fee_per_session_kes:
            input.feePerSessionKES !== undefined
              ? Math.max(0, Math.round(input.feePerSessionKES))
              : existing.feePerSessionKES,
          fee_monthly_kes:
            input.feeMonthlyKES !== undefined
              ? Math.max(0, Math.round(input.feeMonthlyKES))
              : existing.feeMonthlyKES,
          fee_installment_kes:
            input.feeInstallmentKES !== undefined
              ? Math.max(0, Math.round(input.feeInstallmentKES))
              : existing.feeInstallmentKES,
          meeting_platform: input.meetingPlatform,
          meeting_url: input.meetingUrl?.trim() || null,
        };
        let { error: updErr } = await supabase
          .from('classes')
          .update({
            ...baseUpdate,
            subject: input.subject.trim(),
            academic_level: input.academicLevel.trim(),
          })
          .eq('id', classId);
        if (
          updErr &&
          (updErr.code === '42703' ||
            /subject|academic_level/i.test(updErr.message || ''))
        ) {
          const fallback = await supabase
            .from('classes')
            .update(baseUpdate)
            .eq('id', classId);
          updErr = fallback.error;
        }
        if (updErr) {
          return { ok: false, message: `Could not update class: ${updErr.message}` };
        }
        // Keep class_staff synced with assigned teachers
        const validTeacherIds = uniqueTeachers.filter((tid) => /^[0-9a-f-]{36}$/i.test(tid));
        if (validTeacherIds.length > 0) {
          const { error: delStaffErr } = await supabase
            .from('class_staff')
            .delete()
            .eq('class_id', classId)
            .eq('staff_role', 'teacher');
          if (!delStaffErr) {
            await supabase.from('class_staff').upsert(
              validTeacherIds.map((uid) => ({
                class_id: classId,
                user_id: uid,
                staff_role: 'teacher',
              })),
              { onConflict: 'class_id,user_id' }
            );
          }
        }
      }

      setState((prev) => ({
        ...prev,
        classes: prev.classes.map((c) =>
          c.id === classId
            ? {
                ...c,
                periodName: input.periodName.trim(),
                programName: input.programName?.trim() || '',
                title: fullTitle,
                subject: input.subject.trim(),
                academicLevel: input.academicLevel.trim(),
                cohort: `${input.academicLevel.trim()} · ${input.subject.trim()}`,
                type: input.type,
                teacherId: uniqueTeachers[0] || c.teacherId,
                teacherIds: uniqueTeachers,
                scheduleSummary: input.scheduleSummary?.trim() || c.scheduleSummary,
                feeFullKES: input.feeFullKES,
                feePerSessionKES:
                  input.feePerSessionKES !== undefined
                    ? Math.max(0, Math.round(input.feePerSessionKES))
                    : c.feePerSessionKES,
                feeMonthlyKES:
                  input.feeMonthlyKES !== undefined
                    ? Math.max(0, Math.round(input.feeMonthlyKES))
                    : c.feeMonthlyKES,
                feeInstallmentKES:
                  input.feeInstallmentKES !== undefined
                    ? Math.max(0, Math.round(input.feeInstallmentKES))
                    : c.feeInstallmentKES,
                meetingPlatform: input.meetingPlatform,
                meetingUrl: input.meetingUrl?.trim() || '',
              }
            : c
        ),
        auditLog: appendAudit(prev, {
          orgId: existing.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'class.updated',
          target: fullTitle,
          oldValue: existing.title,
          newValue: `${fullTitle} · ${uniqueTeachers.length} teacher(s)`,
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));
      broadcastLocalSync(`eduquench-workspace:${existing.orgId}`, 'classes');

      return { ok: true, message: `Saved changes to “${fullTitle}”.` };
    },
    [currentUser, session, state.classes]
  );

  const updateLessonDetails = useCallback(
    async (
      classId: string,
      patch: {
        title: string;
        subject: string;
        scheduleSummary: string;
        meetingPlatform: ClassCourse['meetingPlatform'];
        meetingUrl: string;
      }
    ): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const existing = state.classes.find((c) => c.id === classId);
      if (!existing) return { ok: false, message: 'Lesson not found.' };

      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      const isAssignedTeacher =
        (session.activeRole === 'teacher' || session.activeRole === 'assistant') &&
        (existing.teacherId === currentUser.id ||
          (existing.teacherIds ?? []).includes(currentUser.id));

      if (!isAdmin && !isAssignedTeacher) {
        return { ok: false, message: 'You can only edit lessons assigned to you.' };
      }

      const cleanTitle = patch.title.trim();
      const cleanSubject = patch.subject.trim();
      const cleanSchedule = patch.scheduleSummary.trim();
      const cleanUrl = patch.meetingUrl.trim();
      if (cleanTitle.length < 2) {
        return { ok: false, message: 'Enter a lesson title.' };
      }
      if (cleanUrl) {
        try {
          const parsedUrl = new URL(cleanUrl);
          if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
            return { ok: false, message: 'Joining link must start with https:// or http://.' };
          }
        } catch {
          return { ok: false, message: 'Enter a valid joining link URL (e.g. https://meet.google.com/...).' };
        }
      }

      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(classId)) {
        const baseLessonUpdate = {
          title: cleanTitle,
          schedule_summary: cleanSchedule || existing.scheduleSummary,
          meeting_platform: patch.meetingPlatform,
          meeting_url: cleanUrl || null,
        };
        let { error: clsErr } = await supabase
          .from('classes')
          .update({
            ...baseLessonUpdate,
            subject: cleanSubject || existing.subject,
          })
          .eq('id', classId);
        if (
          clsErr &&
          (clsErr.code === '42703' || /subject/i.test(clsErr.message || ''))
        ) {
          const fallback = await supabase
            .from('classes')
            .update(baseLessonUpdate)
            .eq('id', classId);
          clsErr = fallback.error;
        }
        if (clsErr) {
          return { ok: false, message: clsErr.message };
        }
        if (cleanUrl) {
          await supabase
            .from('sessions')
            .update({
              meeting_platform: patch.meetingPlatform,
              meeting_url: cleanUrl,
            })
            .eq('class_id', classId)
            .in('status', ['scheduled', 'live', 'rescheduled']);
        }
      }

      setState((prev) => ({
        ...prev,
        classes: prev.classes.map((c) =>
          c.id === classId
            ? {
                ...c,
                title: cleanTitle,
                subject: cleanSubject || c.subject,
                scheduleSummary: cleanSchedule || c.scheduleSummary,
                meetingPlatform: patch.meetingPlatform,
                meetingUrl: cleanUrl,
              }
            : c
        ),
        sessions: cleanUrl
          ? prev.sessions.map((s) =>
              s.classId === classId &&
              (s.status === 'scheduled' || s.status === 'live' || s.status === 'rescheduled')
                ? {
                    ...s,
                    meetingPlatform: patch.meetingPlatform,
                    meetingUrl: cleanUrl,
                  }
                : s
            )
          : prev.sessions,
        auditLog: appendAudit(prev, {
          orgId: existing.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'lesson.updated',
          target: cleanTitle,
          newValue: cleanUrl ? `Joining link updated` : 'Lesson details updated',
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      return { ok: true, message: `Updated “${cleanTitle}”${cleanUrl ? ' and joining link' : ''}.` };
    },
    [currentUser, session, state.classes]
  );

  const archiveClass = useCallback(
    async (classId: string): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const existing = state.classes.find((c) => c.id === classId);
      if (!existing) return { ok: false, message: 'Class not found.' };

      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      if (!isAdmin) {
        return { ok: false, message: 'Only School Admins can archive classes.' };
      }

      const archivedAt = new Date().toISOString();
      if (supabase && isSupabaseConfigured()) {
        await supabase.from('classes').update({ archived_at: archivedAt }).eq('id', classId);
      }

      setState((prev) => ({
        ...prev,
        classes: prev.classes.map((c) => (c.id === classId ? { ...c, archivedAt } : c)),
        auditLog: appendAudit(prev, {
          orgId: existing.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'class.archived',
          target: existing.title,
          oldValue: 'active',
          newValue: 'archived',
        }),
        lastUpdatedAt: archivedAt,
      }));

      return { ok: true, message: `“${existing.title}” moved to archive.` };
    },
    [currentUser, session, state.classes]
  );

  const restoreClass = useCallback(
    async (classId: string): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const existing = state.classes.find((c) => c.id === classId);
      if (!existing) return { ok: false, message: 'Class not found.' };

      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      if (!isAdmin) {
        return { ok: false, message: 'Only School Admins can restore archived classes.' };
      }

      if (supabase && isSupabaseConfigured()) {
        await supabase.from('classes').update({ archived_at: null }).eq('id', classId);
      }

      setState((prev) => ({
        ...prev,
        classes: prev.classes.map((c) =>
          c.id === classId ? { ...c, archivedAt: undefined } : c
        ),
        auditLog: appendAudit(prev, {
          orgId: existing.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'class.restored',
          target: existing.title,
          oldValue: 'archived',
          newValue: 'active',
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      return { ok: true, message: `“${existing.title}” restored.` };
    },
    [currentUser, session, state.classes]
  );

  const deleteClass = useCallback(
    async (classId: string): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const existing = state.classes.find((c) => c.id === classId);
      if (!existing) return { ok: false, message: 'Class or lesson not found.' };

      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      if (!isAdmin) {
        return { ok: false, message: 'Only School Admins can delete classes or lessons.' };
      }

      if (isLiveAuth && supabase && /^[0-9a-f-]{36}$/i.test(classId)) {
        const { data: sessData } = await supabase.auth.getSession();
        const accessToken = sessData.session?.access_token;
        if (!accessToken) {
          return { ok: false, message: 'Session expired. Please sign in again.' };
        }
        try {
          const res = await fetch('/api/admin/delete-class', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ classId, orgId: existing.orgId }),
          });
          const payload = (await res.json().catch(() => null)) as
            | { ok?: boolean; message?: string }
            | null;
          if (!res.ok || !payload?.ok) {
            return {
              ok: false,
              message: payload?.message || 'Could not delete class on the server.',
            };
          }
        } catch (err) {
          return {
            ok: false,
            message: err instanceof Error ? err.message : 'Network error deleting class.',
          };
        }
      }

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        classes: prev.classes.filter((c) => c.id !== classId),
        sessions: prev.sessions.filter((s) => s.classId !== classId),
        enrollments: prev.enrollments.filter((e) => e.classId !== classId),
        messages: prev.messages.filter((m) => m.classId !== classId),
        auditLog: appendAudit(prev, {
          orgId: existing.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'class.deleted',
          target: existing.title,
          oldValue: 'active',
          newValue: 'deleted',
        }),
        lastUpdatedAt: nowIso,
      }));
      broadcastLocalSync(`eduquench-workspace:${existing.orgId}`, 'classes');
      if (isLiveAuth) {
        void refreshWorkspaceData('classes');
      }

      return { ok: true, message: `Deleted “${existing.title}”.` };
    },
    [currentUser, isLiveAuth, refreshWorkspaceData, session, state.classes]
  );

  const updateTeacherAccount = useCallback(
    async (input: {
      teacherId: string;
      fullName: string;
      phone: string;
      email?: string;
      subject?: string;
    }): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      if (!isAdmin) {
        return { ok: false, message: 'Only School Admins can edit teachers.' };
      }
      const orgId = session.activeOrgId || '';
      const target = state.profiles.find((p) => p.id === input.teacherId);
      if (!target) return { ok: false, message: 'Teacher not found.' };

      const cleanName = input.fullName.trim();
      const cleanPhone = input.phone.trim();
      const cleanEmail = (input.email || '').trim();
      const cleanSubject = (input.subject || '').trim();
      if (cleanName.length < 2) {
        return { ok: false, message: 'Enter the teacher’s full name.' };
      }

      let finalPhone = cleanPhone;
      if (isLiveAuth && supabase && /^[0-9a-f-]{36}$/i.test(input.teacherId)) {
        const { data: sessData } = await supabase.auth.getSession();
        const accessToken = sessData.session?.access_token;
        if (!accessToken) {
          return { ok: false, message: 'Session expired. Please sign in again.' };
        }
        try {
          const res = await fetch('/api/admin/update-teacher', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              teacherId: input.teacherId,
              orgId,
              fullName: cleanName,
              phone: cleanPhone,
              email: cleanEmail,
              subject: cleanSubject,
            }),
          });
          const payload = (await res.json().catch(() => null)) as
            | { ok?: boolean; message?: string; teacher?: { phone?: string } }
            | null;
          if (!res.ok || !payload?.ok) {
            return {
              ok: false,
              message: payload?.message || 'Could not update teacher on the server.',
            };
          }
          if (payload.teacher?.phone) finalPhone = payload.teacher.phone;
        } catch (err) {
          return {
            ok: false,
            message: err instanceof Error ? err.message : 'Network error updating teacher.',
          };
        }
      }

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.id === input.teacherId
            ? {
                ...p,
                fullName: cleanName,
                phone: finalPhone,
                email: cleanEmail,
                teacherSubject: cleanSubject || undefined,
              }
            : p
        ),
        auditLog: appendAudit(prev, {
          orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'teacher.updated',
          target: cleanName,
          oldValue: target.fullName,
          newValue: `${cleanName}${cleanSubject ? ` · ${cleanSubject}` : ''}`,
        }),
        lastUpdatedAt: nowIso,
      }));
      broadcastLocalSync(`eduquench-workspace:${orgId}`, 'memberships');
      if (isLiveAuth) {
        void refreshWorkspaceData('memberships');
      }

      return { ok: true, message: `Saved changes to “${cleanName}”.` };
    },
    [currentUser, isLiveAuth, refreshWorkspaceData, session, state.profiles]
  );

  const deleteTeacherAccount = useCallback(
    async (teacherId: string): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      if (!isAdmin) {
        return { ok: false, message: 'Only School Admins can delete teachers.' };
      }
      if (teacherId === currentUser.id) {
        return { ok: false, message: 'You cannot delete your own account.' };
      }
      const orgId = session.activeOrgId || '';
      const target = state.profiles.find((p) => p.id === teacherId);
      if (!target) return { ok: false, message: 'Teacher not found.' };

      if (isLiveAuth && supabase && /^[0-9a-f-]{36}$/i.test(teacherId)) {
        const { data: sessData } = await supabase.auth.getSession();
        const accessToken = sessData.session?.access_token;
        if (!accessToken) {
          return { ok: false, message: 'Session expired. Please sign in again.' };
        }
        try {
          const res = await fetch('/api/admin/delete-teacher', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ teacherId, orgId }),
          });
          const payload = (await res.json().catch(() => null)) as
            | { ok?: boolean; message?: string }
            | null;
          if (!res.ok || !payload?.ok) {
            return {
              ok: false,
              message: payload?.message || 'Could not delete teacher on the server.',
            };
          }
        } catch (err) {
          return {
            ok: false,
            message: err instanceof Error ? err.message : 'Network error deleting teacher.',
          };
        }
      }

      const nowIso = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        profiles: prev.profiles
          .map((p) =>
            p.id === teacherId
              ? {
                  ...p,
                  roles: p.roles.filter((r) => !(r.orgId === orgId && r.role === 'teacher')),
                }
              : p
          )
          .filter((p) => p.id !== teacherId || p.roles.length > 0),
        classes: prev.classes.map((c) => {
          if (c.orgId !== orgId) return c;
          const nextTeacherIds = (c.teacherIds || []).filter((id) => id !== teacherId);
          return {
            ...c,
            teacherId: c.teacherId === teacherId ? nextTeacherIds[0] || '' : c.teacherId,
            teacherIds: nextTeacherIds,
            assistantId: c.assistantId === teacherId ? undefined : c.assistantId,
          };
        }),
        auditLog: appendAudit(prev, {
          orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'teacher.deleted',
          target: target.fullName,
          oldValue: target.teacherLoginCode || 'teacher',
          newValue: 'removed',
        }),
        lastUpdatedAt: nowIso,
      }));
      broadcastLocalSync(`eduquench-workspace:${orgId}`, 'memberships');
      broadcastLocalSync(`eduquench-workspace:${orgId}`, 'classes');
      if (isLiveAuth) {
        void refreshWorkspaceData('memberships');
        void refreshWorkspaceData('classes');
      }

      return {
        ok: true,
        message: `Removed teacher “${target.fullName}” from this school.`,
      };
    },
    [currentUser, isLiveAuth, refreshWorkspaceData, session, state.profiles]
  );

  const createSessions = useCallback(
    async (classId: string, input: SessionScheduleInput): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const cls = state.classes.find((c) => c.id === classId);
      if (!cls) return { ok: false, message: 'Class not found.' };

      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      const isAssignedTeacher =
        session.activeRole === 'teacher' &&
        (cls.teacherId === currentUser.id || (cls.teacherIds ?? []).includes(currentUser.id));

      if (!isAdmin && !isAssignedTeacher) {
        return { ok: false, message: 'You can only schedule sessions for classes assigned to you.' };
      }

      const slots = generateSessionSlots({
        date: input.date,
        startTime: input.startTime,
        endTime: input.endTime,
        isRecurring: input.isRecurring,
        daysOfWeek: input.daysOfWeek,
        weeksCount: input.weeksCount,
      });

      if (slots.length === 0) {
        return { ok: false, message: 'No matching lesson dates found for the selected weekdays.' };
      }

      const baseTitle = input.title?.trim() || `${cls.subject || cls.title} Lesson`;
      const meetingUrl = input.meetingUrl?.trim() || cls.meetingUrl || '';

      const newSessions: ClassSession[] = slots.map((slot, idx) => ({
        id: `ses-${Date.now()}-${idx}`,
        classId: cls.id,
        title: slots.length > 1 ? `${baseTitle} (${idx + 1})` : baseTitle,
        topic: input.topic?.trim() || '',
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        durationMinutes: slot.durationMinutes,
        status: 'scheduled',
        windowOpen: false,
        sessionSecret: `eduq-${generateToken(16).toLowerCase()}`,
        meetingPlatform: input.meetingPlatform,
        meetingUrl,
        checksSent: 0,
      }));

      if (supabase && isSupabaseConfigured()) {
        const rows = newSessions.map((s) => ({
          org_id: cls.orgId,
          class_id: cls.id,
          title: s.title,
          topic: s.topic || null,
          starts_at: s.startsAt,
          ends_at: s.endsAt,
          duration_minutes: s.durationMinutes,
          status: 'scheduled',
          meeting_platform: s.meetingPlatform,
          meeting_url: s.meetingUrl || null,
        }));
        await supabase.from('sessions').insert(rows);
      }

      setState((prev) => ({
        ...prev,
        sessions: [...newSessions, ...prev.sessions].sort((a, b) =>
          b.startsAt.localeCompare(a.startsAt)
        ),
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: newSessions.length > 1 ? 'sessions.batch_scheduled' : 'session.scheduled',
          target: `${cls.title} · ${baseTitle}`,
          newValue: `${newSessions.length} session(s) scheduled in EAT`,
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      return {
        ok: true,
        message:
          newSessions.length === 1
            ? `Scheduled “${newSessions[0].title}”.`
            : `Scheduled ${newSessions.length} weekly sessions.`,
      };
    },
    [currentUser, session, state.classes]
  );

  const rescheduleSession = useCallback(
    async (sessionId: string, input: SessionRescheduleInput): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const existing = state.sessions.find((s) => s.id === sessionId);
      if (!existing) return { ok: false, message: 'Session not found.' };
      const cls = state.classes.find((c) => c.id === existing.classId);
      if (!cls) return { ok: false, message: 'Class not found.' };

      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      const isAssignedTeacher =
        session.activeRole === 'teacher' &&
        (cls.teacherId === currentUser.id || (cls.teacherIds ?? []).includes(currentUser.id));
      if (!isAdmin && !isAssignedTeacher) {
        return { ok: false, message: 'You can only reschedule sessions for classes assigned to you.' };
      }

      const startsAt = eatDateTimeToIso(input.date, input.startTime);
      const endsAt = eatDateTimeToIso(input.date, input.endTime);
      const durationMinutes = Math.max(
        1,
        Math.round((new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60000)
      );
      const nextTitle = input.title?.trim() || existing.title;

      if (supabase && isSupabaseConfigured()) {
        await supabase
          .from('sessions')
          .update({
            title: nextTitle,
            starts_at: startsAt,
            ends_at: endsAt,
            duration_minutes: durationMinutes,
            status: 'rescheduled',
            meeting_platform: input.meetingPlatform,
            meeting_url: input.meetingUrl?.trim() || null,
          })
          .eq('id', sessionId);
      }

      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === sessionId
            ? {
                ...s,
                title: nextTitle,
                startsAt,
                endsAt,
                durationMinutes,
                status: 'rescheduled',
                meetingPlatform: input.meetingPlatform,
                meetingUrl: input.meetingUrl?.trim() || s.meetingUrl,
              }
            : s
        ),
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'session.rescheduled',
          target: nextTitle,
          oldValue: existing.startsAt,
          newValue: `${input.date} ${input.startTime}–${input.endTime} EAT`,
          reason: input.reason?.trim() || undefined,
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      return { ok: true, message: `Rescheduled “${nextTitle}” to ${input.date} (${input.startTime} EAT).` };
    },
    [currentUser, session, state.classes, state.sessions]
  );

  const cancelSession = useCallback(
    async (sessionId: string, reason: string): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const existing = state.sessions.find((s) => s.id === sessionId);
      if (!existing) return { ok: false, message: 'Session not found.' };
      const cls = state.classes.find((c) => c.id === existing.classId);
      if (!cls) return { ok: false, message: 'Class not found.' };

      const isAdmin =
        session.activeRole === 'school_admin' || session.activeRole === 'system_admin';
      const isAssignedTeacher =
        session.activeRole === 'teacher' &&
        (cls.teacherId === currentUser.id || (cls.teacherIds ?? []).includes(currentUser.id));
      if (!isAdmin && !isAssignedTeacher) {
        return { ok: false, message: 'You can only cancel sessions for classes assigned to you.' };
      }

      if (supabase && isSupabaseConfigured()) {
        await supabase
          .from('sessions')
          .update({ status: 'cancelled', window_open: false })
          .eq('id', sessionId);
      }

      const nowIso = new Date().toISOString();
      setState((prev) => {
        const affectedStudents = prev.enrollments
          .filter((e) => e.classId === cls.id && e.status === 'approved')
          .map((e) => e.studentId);
        const cancelNotifs: NotificationItem[] = affectedStudents.map((sid) => ({
          id: `ntf-cancel-${Date.now()}-${sid}`,
          orgId: cls.orgId,
          userId: sid,
          title: 'Class session cancelled',
          body: `“${existing.title}” (${cls.title}) has been cancelled. ${reason.trim() ? `Note: ${reason.trim()}` : 'Pending reminders have been cancelled.'}`,
          channel: 'in_app',
          category: 'classes',
          eventType: 'session_cancelled',
          actionLabel: 'View schedule',
          actionTarget: 'dashboard',
          classId: cls.id,
          sessionId,
          idempotencyKey: buildNotificationIdempotencyKey(['session_cancelled', sessionId, sid]),
          critical: true,
          read: false,
          createdAt: nowIso,
        }));
        return {
          ...prev,
          sessions: prev.sessions.map((s) =>
            s.id === sessionId ? { ...s, status: 'cancelled', windowOpen: false } : s
          ),
          // Automatically cancel pending reminders for cancelled sessions
          notificationSchedules: (prev.notificationSchedules || []).map((sc) =>
            sc.sessionId === sessionId && sc.status === 'scheduled'
              ? { ...sc, status: 'cancelled' }
              : sc
          ),
          notifications: [...cancelNotifs, ...prev.notifications],
          auditLog: appendAudit(prev, {
            orgId: cls.orgId,
            actorName: currentUser.fullName,
            actorRole: session.activeRole,
            action: 'session.cancelled',
            target: existing.title,
            oldValue: existing.status,
            newValue: 'cancelled',
            reason: reason.trim() || 'Cancelled by staff',
          }),
          lastUpdatedAt: nowIso,
        };
      });

      return {
        ok: true,
        message: `Session “${existing.title}” cancelled. Pending reminders were stopped and students notified.`,
      };
    },
    [currentUser, session, state.classes, state.sessions]
  );

  const restoreSession = useCallback(
    async (sessionId: string): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const existing = state.sessions.find((s) => s.id === sessionId);
      if (!existing) return { ok: false, message: 'Session not found.' };
      const cls = state.classes.find((c) => c.id === existing.classId);
      if (!cls) return { ok: false, message: 'Class not found.' };

      if (supabase && isSupabaseConfigured()) {
        await supabase.from('sessions').update({ status: 'scheduled' }).eq('id', sessionId);
      }

      setState((prev) => ({
        ...prev,
        sessions: prev.sessions.map((s) =>
          s.id === sessionId ? { ...s, status: 'scheduled' } : s
        ),
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'session.restored',
          target: existing.title,
          oldValue: 'cancelled',
          newValue: 'scheduled',
        }),
        lastUpdatedAt: new Date().toISOString(),
      }));

      return { ok: true, message: `Session “${existing.title}” restored.` };
    },
    [currentUser, session, state.classes, state.sessions]
  );

  const canManageClassAccess = useCallback(
    (cls: ClassCourse): boolean => {
      if (!session || !currentUser) return false;
      if (session.activeRole === 'school_admin' || session.activeRole === 'system_admin') {
        return true;
      }
      if (session.activeRole === 'teacher' || session.activeRole === 'assistant') {
        return (
          cls.teacherId === currentUser.id ||
          cls.assistantId === currentUser.id ||
          (cls.teacherIds ?? []).includes(currentUser.id)
        );
      }
      return false;
    },
    [currentUser, session]
  );

  const createInvitationLink = useCallback(
    async (
      classId: string,
      input: InvitationCreateInput
    ): Promise<CreateInvitationResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const cls = state.classes.find((c) => c.id === classId);
      if (!cls) return { ok: false, message: 'Class not found.' };
      if (!canManageClassAccess(cls)) {
        return {
          ok: false,
          message: 'Only School Admins or assigned Teachers can generate invitation links.',
        };
      }

      // Generate cryptographically secure URL-safe token (144 bits of entropy)
      const rawBytes = new Uint8Array(18);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(rawBytes);
      } else {
        for (let i = 0; i < rawBytes.length; i += 1) {
          rawBytes[i] = Math.floor(Math.random() * 256);
        }
      }
      const hex = Array.from(rawBytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const rawToken = `eq_${hex.slice(0, 24)}`;
      const tokenHash = await sha256Hex(rawToken);
      const tokenPreview = `${rawToken.slice(0, 7)}…`;
      const expiresAt = new Date(
        Date.now() + input.expiryDays * 24 * 60 * 60 * 1000
      ).toISOString();
      const createdAt = new Date().toISOString();

      let linkId = `inv-${Date.now()}`;
      if (supabase && isSupabaseConfigured()) {
        const { data, error } = await supabase
          .from('invitation_links')
          .insert({
            org_id: cls.orgId,
            class_id: cls.id,
            token_hash: tokenHash,
            token_preview: tokenPreview,
            label: input.label?.trim() || null,
            expires_at: expiresAt,
            max_uses: input.maxUses ?? null,
            created_by: currentUser.id,
          })
          .select('id')
          .single();
        if (!error && data?.id) {
          linkId = data.id;
        }
      }

      const newLink: InvitationLink = {
        id: linkId,
        orgId: cls.orgId,
        classId: cls.id,
        tokenHash,
        tokenPreview,
        shareToken: rawToken,
        label: input.label?.trim() || undefined,
        expiresAt,
        maxUses: input.maxUses,
        usesCount: 0,
        createdBy: currentUser.id,
        createdByName: currentUser.fullName,
        createdAt,
      };

      const url = `${window.location.origin}/invite/${rawToken}`;

      setState((prev) => ({
        ...prev,
        invitationLinks: [newLink, ...prev.invitationLinks],
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'invitation_link.created',
          target: `${cls.title} (${tokenPreview})`,
          newValue: `expires in ${input.expiryDays}d${input.maxUses ? ` · max ${input.maxUses} uses` : ''}`,
        }),
        lastUpdatedAt: createdAt,
      }));

      return {
        ok: true,
        message: 'Invitation link created. Share it with students so they can request to join.',
        token: rawToken,
        url,
        link: newLink,
      };
    },
    [canManageClassAccess, currentUser, session, state.classes]
  );

  const revokeInvitationLink = useCallback(
    async (linkId: string): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const link = state.invitationLinks.find((l) => l.id === linkId);
      if (!link) return { ok: false, message: 'Invitation link not found.' };
      const cls = state.classes.find((c) => c.id === link.classId);
      if (!cls || !canManageClassAccess(cls)) {
        return {
          ok: false,
          message: 'Only School Admins or assigned Teachers can revoke this invitation link.',
        };
      }

      const revokedAt = new Date().toISOString();
      if (supabase && isSupabaseConfigured()) {
        await supabase
          .from('invitation_links')
          .update({ revoked_at: revokedAt })
          .eq('id', linkId);
      }

      setState((prev) => ({
        ...prev,
        invitationLinks: prev.invitationLinks.map((l) =>
          l.id === linkId ? { ...l, revokedAt } : l
        ),
        auditLog: appendAudit(prev, {
          orgId: link.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: 'invitation_link.revoked',
          target: `${cls.title} (${link.tokenPreview})`,
          oldValue: 'active',
          newValue: 'revoked',
        }),
        lastUpdatedAt: revokedAt,
      }));

      return { ok: true, message: 'Invitation link revoked. It can no longer accept new requests.' };
    },
    [canManageClassAccess, currentUser, session, state.classes, state.invitationLinks]
  );

  const validateInvitationToken = useCallback(
    async (token: string): Promise<InvitationPreview> => {
      const clean = token.trim();
      if (!clean) return { valid: false, reason: 'not_found' };

      if (supabase && isSupabaseConfigured()) {
        const { data, error } = await supabase.rpc('get_invitation_preview', {
          p_token: clean,
        });
        if (!error && data && typeof data === 'object') {
          const payload = data as {
            valid: boolean;
            reason?: InvitationPreview['reason'];
            link_id?: string;
            org_id?: string;
            school_name?: string;
            class_id?: string;
            class_title?: string;
            subject?: string;
            academic_level?: string;
            schedule_summary?: string;
            expires_at?: string;
            uses_remaining?: number | null;
          };
          if (payload.valid) {
            return {
              valid: true,
              linkId: payload.link_id,
              orgId: payload.org_id,
              schoolName: payload.school_name,
              classId: payload.class_id,
              classTitle: payload.class_title,
              subject: payload.subject,
              academicLevel: payload.academic_level,
              scheduleSummary: payload.schedule_summary,
              expiresAt: payload.expires_at,
              usesRemaining: payload.uses_remaining ?? null,
            };
          }
          // Fall through to local lookup only if RPC returned not_found (for local seeded preview)
          if (payload.reason && payload.reason !== 'not_found') {
            return { valid: false, reason: payload.reason };
          }
        }
      }

      const tokenHash = await sha256Hex(clean);
      const link = state.invitationLinks.find(
        (l) => l.tokenHash === tokenHash || (l.tokenHash === 'pending-init' && l.shareToken === clean)
      );
      if (!link) return { valid: false, reason: 'not_found' };
      if (link.revokedAt) return { valid: false, reason: 'revoked' };
      if (new Date(link.expiresAt).getTime() <= Date.now()) {
        return { valid: false, reason: 'expired' };
      }
      if (link.maxUses !== undefined && link.usesCount >= link.maxUses) {
        return { valid: false, reason: 'max_uses_reached' };
      }

      const cls = state.classes.find((c) => c.id === link.classId);
      const org = state.organizations.find((o) => o.id === link.orgId);
      if (!cls || cls.archivedAt || !org) {
        return { valid: false, reason: 'class_unavailable' };
      }

      return {
        valid: true,
        linkId: link.id,
        orgId: org.id,
        schoolName: org.name,
        classId: cls.id,
        classTitle: cls.title,
        subject: cls.subject,
        academicLevel: cls.academicLevel,
        scheduleSummary: cls.scheduleSummary,
        expiresAt: link.expiresAt,
        usesRemaining: link.maxUses !== undefined ? Math.max(0, link.maxUses - link.usesCount) : null,
      };
    },
    [state.classes, state.invitationLinks, state.organizations]
  );

  const submitInvitationRequest = useCallback(
    async (token: string, input: InvitationRequestInput): Promise<ActionResult> => {
      const clean = token.trim();
      const normalizedPhone = normalizeKenyanPhone(input.phone);
      const adm = input.admissionNo.trim().toUpperCase();
      const fullName = input.fullName.trim();
      const email = input.email?.trim().toLowerCase() || undefined;

      if (supabase && isSupabaseConfigured()) {
        const { data, error } = await supabase.rpc('submit_invitation_request', {
          p_token: clean,
          p_full_name: fullName,
          p_phone: normalizedPhone,
          p_email: email || null,
          p_admission_no: adm,
        });
        if (!error && data && typeof data === 'object') {
          const payload = data as { ok: boolean; message: string };
          if (payload.ok) {
            return { ok: true, message: payload.message };
          }
          // Fall back to local state only if Supabase doesn't recognize this local preview link
          if (!payload.message?.toLowerCase().includes('invalid')) {
            return { ok: false, message: payload.message };
          }
        }
      }

      const tokenHash = await sha256Hex(clean);
      const link = state.invitationLinks.find(
        (l) => l.tokenHash === tokenHash || (l.tokenHash === 'pending-init' && l.shareToken === clean)
      );
      if (!link) return { ok: false, message: 'This invitation link is invalid.' };
      if (link.revokedAt) return { ok: false, message: 'This invitation link has been revoked.' };
      if (new Date(link.expiresAt).getTime() <= Date.now()) {
        return { ok: false, message: 'This invitation link has expired.' };
      }
      if (link.maxUses !== undefined && link.usesCount >= link.maxUses) {
        return {
          ok: false,
          message: 'This invitation link has reached its maximum number of uses.',
        };
      }

      const cls = state.classes.find((c) => c.id === link.classId);
      if (!cls || cls.archivedAt) {
        return { ok: false, message: 'This class is no longer accepting join requests.' };
      }

      const duplicate = state.enrollments.some(
        (e) =>
          e.classId === cls.id &&
          (e.phone === normalizedPhone || e.admissionNo.toUpperCase() === adm) &&
          (e.status === 'pending' || e.status === 'approved')
      );
      if (duplicate) {
        return {
          ok: false,
          message: 'A pending or approved request with this phone or admission number already exists for this class.',
        };
      }

      const nowIso = new Date().toISOString();
      const enrollmentId = `enr-${Date.now()}`;
      const newEnrollment: Enrollment = {
        id: enrollmentId,
        orgId: link.orgId,
        classId: cls.id,
        studentId: `usr-req-${Date.now()}`,
        studentName: fullName,
        phone: normalizedPhone,
        email,
        admissionNo: adm,
        status: 'pending',
        requestedAt: nowIso,
        invitationLinkId: link.id,
        entitlementStatus: 'unpaid',
      };

      setState((prev) => ({
        ...prev,
        enrollments: [newEnrollment, ...prev.enrollments],
        invitationLinks: prev.invitationLinks.map((l) =>
          l.id === link.id ? { ...l, usesCount: l.usesCount + 1 } : l
        ),
        reviews: [
          {
            id: `rev-${Date.now()}`,
            orgId: link.orgId,
            classId: cls.id,
            classTitle: cls.title,
            studentId: newEnrollment.studentId,
            studentName: fullName,
            type: 'join_request',
            detail: `Requested via invite link ${link.tokenPreview} · ${normalizedPhone} · ADM ${adm}`,
            metaValue: enrollmentId,
            status: 'pending',
            createdAt: nowIso,
          },
          ...prev.reviews,
        ],
        auditLog: appendAudit(prev, {
          orgId: link.orgId,
          actorName: fullName,
          actorRole: 'student',
          action: 'enrollment.requested',
          target: `${fullName} (${adm}) · ${cls.title}`,
          newValue: 'pending approval',
          reason: `Submitted via invitation link ${link.tokenPreview}`,
        }),
        lastUpdatedAt: nowIso,
      }));

      return {
        ok: true,
        message:
          'Request submitted. Your teacher or School Admin will review it before M-Pesa payment unlocks.',
      };
    },
    [state.classes, state.enrollments, state.invitationLinks]
  );

  const reviewEnrollmentRequest = useCallback(
    async (
      enrollmentId: string,
      decision: 'approved' | 'rejected',
      reason?: string
    ): Promise<ActionResult> => {
      if (!session || !currentUser) return { ok: false, message: 'Sign in required.' };
      const enrollment = state.enrollments.find((e) => e.id === enrollmentId);
      if (!enrollment) return { ok: false, message: 'Enrollment request not found.' };
      const cls = state.classes.find((c) => c.id === enrollment.classId);
      if (!cls || !canManageClassAccess(cls)) {
        return {
          ok: false,
          message: 'Only School Admins or assigned Teachers can approve or reject requests.',
        };
      }

      if (supabase && isSupabaseConfigured()) {
        const { error } = await supabase.rpc('review_enrollment_request', {
          p_enrollment_id: enrollmentId,
          p_decision: decision,
          p_reason: reason?.trim() || null,
        });
        if (error) {
          // Only hard-fail if it's an authorization error
          if (error.message.toLowerCase().includes('only school admins')) {
            return { ok: false, message: error.message };
          }
        }
      }

      const nowIso = new Date().toISOString();
      const cleanReason = reason?.trim() || undefined;

      setState((prev) => ({
        ...prev,
        enrollments: prev.enrollments.map((e) =>
          e.id === enrollmentId
            ? {
                ...e,
                status: decision,
                reviewedBy: currentUser.fullName,
                reviewedAt: nowIso,
                rejectionReason: decision === 'rejected' ? cleanReason : undefined,
              }
            : e
        ),
        reviews: prev.reviews.map((r) =>
          r.metaValue === enrollmentId
            ? {
                ...r,
                status: decision,
                resolvedBy: currentUser.fullName,
                resolvedAt: nowIso,
                resolutionNote: cleanReason || decision,
              }
            : r
        ),
        notifications: [
          {
            id: `ntf-${Date.now()}`,
            userId: enrollment.studentId,
            title: decision === 'approved' ? 'Enrollment approved' : 'Enrollment request declined',
            body:
              decision === 'approved'
                ? `You are approved for ${cls.title}. Proceed to M-Pesa payment to unlock class access.`
                : `Your request to join ${cls.title} was declined.${cleanReason ? ` Reason: ${cleanReason}` : ''}`,
            channel: 'in_app',
            critical: true,
            read: false,
            createdAt: nowIso,
          },
          ...prev.notifications,
        ],
        auditLog: appendAudit(prev, {
          orgId: cls.orgId,
          actorName: currentUser.fullName,
          actorRole: session.activeRole,
          action: `enrollment.${decision}`,
          target: `${enrollment.studentName} (${enrollment.admissionNo}) · ${cls.title}`,
          oldValue: enrollment.status,
          newValue: decision,
          reason: cleanReason,
        }),
        lastUpdatedAt: nowIso,
      }));

      return {
        ok: true,
        message:
          decision === 'approved'
            ? `${enrollment.studentName} approved. They can now proceed to M-Pesa payment.`
            : `${enrollment.studentName}'s request was rejected.`,
      };
    },
    [canManageClassAccess, currentUser, session, state.classes, state.enrollments]
  );

  return (
    <EduquenchContext.Provider
      value={{
        state,
        session,
        currentUser,
        deviceStatus,
        isLiveAuth,
        syncStatus,
        lastSyncedAt,
        accountContextSource,
        accountContextError,
        authorizedRoles,
        authorizedPermissions,
        realtimeStatus,
        refreshAccountContext,
        refreshWorkspaceData,
        signInAsDemo,
        signInWithEmail,
        signInWithIdentifier,
        requestSignInOtp,
        verifySignInOtp,
        signInWithGoogle,
        resetPassword,
        resendConfirmationEmail,
        signUpWithRole,
        signInStudentByCode,
        signInTeacherByCode,
        createTeacherAccount,
        updateTeacherAccount,
        deleteTeacherAccount,
        enrollChildByParent,
        payCoursesForChild,
        signUpStudent,
        signOut,
        switchRole,
        toggleSessionWindow,
        getLiveSessionCode,
        dispatchRandomChallenge,
        submitRotatingCode,
        answerChallenge,
        markChallengeMissed,
        recordStudentJoin,
        ensureStudentDeviceRegistered,
        verifyCurrentDeviceForAction,
        submitManualDeviceChangeRequest,
        reviewDeviceChangeRequest,
        simulateNewDevice,
        submitConnectionClaim,
        requestDeviceChange,
        initiateDarajaPayment,
        lookupPastedSms,
        requestRefund,
        approveRefundStage,
        overrideAttendance,
        resolveReview,
        updateClassRules,
        grantExemption,
        approveOrganization,
        updateDemoRequestStatus,
        updateOrgSettings,
        sendChatMessage,
        togglePinMessage,
        deleteMessage,
        issueCertificate,
        revokeCertificate,
        logExport,
        recordReportExport,
        verifyAuditChain,
        toggleNotificationPref,
        updateNotificationPreferences,
        markNotificationRead,
        markNotificationsRead,
        sendAnnouncement,
        scheduleSessionReminders,
        resetDemoData,
        switchActiveOrg,
        createSchool,
        updateSchool,
        createClass,
        updateClass,
        updateLessonDetails,
        archiveClass,
        restoreClass,
        deleteClass,
        createSessions,
        rescheduleSession,
        cancelSession,
        restoreSession,
        createInvitationLink,
        revokeInvitationLink,
        validateInvitationToken,
        submitInvitationRequest,
        reviewEnrollmentRequest,
      }}
    >
      {children}
    </EduquenchContext.Provider>
  );
};

export function useEduquench() {
  const ctx = useContext(EduquenchContext);
  if (!ctx) throw new Error('useEduquench must be used within EduquenchProvider');
  return ctx;
}
