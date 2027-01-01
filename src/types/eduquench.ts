export type UserRole =
  | 'student'
  | 'teacher'
  | 'assistant'
  | 'school_admin'
  | 'system_admin'
  | 'parent';

export type AttendanceStatus =
  | 'verified_present'
  | 'late'
  | 'left_early'
  | 'partial'
  | 'pending_review'
  | 'excused'
  | 'absent'
  | 'overridden';

export type MeetingPlatform = 'google_meet' | 'microsoft_teams' | 'zoom' | 'custom_link';

export type FeePlanType = 'full_course' | 'per_session' | 'monthly' | 'installment';

export interface Organization {
  id: string;
  name: string;
  county: string;
  shortCode: string; // M-Pesa Paybill or Till
  shortCodeType: 'Paybill' | 'Till';
  status: 'approved' | 'pending' | 'suspended';
  brandLabel: string;
  logoUrl?: string;
  accentHex: string;
  commissionPct: number;
  smsBudgetKES: number;
  smsSpentKES: number;
  whatsappEnabled: boolean;
  createdAt: string;
  applicantUserId?: string;
  applicantName?: string;
  applicantEmail?: string;
  applicantPhone?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
}

export interface Profile {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  admissionNo?: string;
  learnerUpi?: string;
  nationalIdOptional?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianConsentAt?: string;
  isMinor?: boolean;
  /** Unique auto-generated invitation code used as the student's login username */
  studentInviteCode?: string;
  /** Unique auto-generated login code created when School Admin adds a teacher */
  teacherLoginCode?: string;
  teacherSubject?: string;
  createdByAdminId?: string;
  /** Enrolled class/stream label e.g. Grade 9 East, Form 2 West */
  classLevel?: string;
  createdByParentId?: string;
  schoolName?: string;
  roles: { orgId: string; role: UserRole }[];
  linkedChildIds?: string[];
  registeredDevice?: string;
  deviceId?: string;
  avatarInitials: string;
  approved: boolean;
  notificationsEnabled: {
    push: boolean;
    email: boolean;
    sms: boolean;
    whatsapp: boolean;
  };
}

export interface AttendanceRule {
  minPresencePct: number;
  lateThresholdMinutes: number;
  earlyDepartureMinutes: number;
  disconnectGraceMinutes: number;
  requiredChecksPassed: number;
  rotatingCodeSeconds: number;
  strictMode: boolean;
  optionalSelfieCheck: boolean;
  recordingCountsAsAttendance: boolean;
}

export interface ClassCourse {
  id: string;
  orgId: string;
  periodName: string; // e.g., Term 1, 2027
  programName: string;
  title: string;
  subject: string;
  academicLevel: string; // e.g., Grade 9, Form 3
  cohort: string;
  type: 'one_off' | 'weekly' | 'multi_week' | 'bootcamp';
  teacherId: string;
  teacherIds: string[]; // supports multiple teachers via class_staff
  assistantId?: string;
  scheduleSummary: string;
  feeFullKES: number;
  feePerSessionKES: number;
  feeMonthlyKES: number;
  feeInstallmentKES: number;
  inviteCode: string;
  meetingPlatform: MeetingPlatform;
  meetingUrl: string;
  rules: AttendanceRule;
  archivedAt?: string;
}

export interface ClassSession {
  id: string;
  classId: string;
  title: string;
  topic: string;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  status: 'scheduled' | 'live' | 'closed' | 'cancelled' | 'rescheduled';
  windowOpen: boolean;
  windowOpenedAt?: string;
  sessionSecret: string;
  meetingPlatform: MeetingPlatform;
  meetingUrl: string;
  recordingUrl?: string;
  checksSent: number;
}

export interface RandomChallenge {
  id: string;
  sessionId: string;
  prompt: string;
  type: 'tap' | 'question' | 'optional_selfie';
  issuedAt: string;
  dueAt?: string;
  expiresAt: string;
  durationSeconds?: number;
  /** Stored for server-side validation only; never rendered to students. */
  correctAnswer?: string;
  answeredByStudentIds: string[];
  incorrectByStudentIds?: string[];
  missedByStudentIds?: string[];
  retriedStudentIds: string[];
}

export type AttendanceEventType =
  | 'join'
  | 'leave'
  | 'heartbeat'
  | 'code_submitted'
  | 'challenge_sent'
  | 'challenge_answered'
  | 'challenge_missed'
  | 'device_mismatch'
  | 'rate_limited'
  | 'window_opened'
  | 'window_closed';

export interface AttendanceEvent {
  id: string;
  orgId: string;
  classId: string;
  sessionId: string;
  studentId?: string;
  studentName?: string;
  deviceId?: string;
  eventType: AttendanceEventType;
  roundNumber?: number;
  success: boolean;
  reason?: string;
  latencyMs?: number;
  createdAt: string;
}

export interface DeviceRecord {
  id: string;
  orgId: string;
  userId: string;
  deviceTokenHash: string;
  deviceName: string;
  userAgent: string;
  isPrimary: boolean;
  isActive: boolean;
  activeSessionId?: string;
  lastUsedAt: string;
  createdAt: string;
}

export interface DeviceChangeRequest {
  id: string;
  orgId: string;
  userId: string;
  studentName: string;
  admissionNo?: string;
  requestedDeviceTokenHash: string;
  deviceName: string;
  userAgent: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  previousDeviceName?: string;
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  classId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  joinedAt?: string;
  leftAt?: string;
  minutesPresent: number;
  lateMinutes: number;
  leftEarlyMinutes: number;
  codeVerified: boolean;
  checksSent: number;
  checksPassed: number;
  deviceMatched: boolean;
  selfieStatus?: 'verified' | 'skipped' | 'declined';
  platformMatched?: 'matched' | 'unmatched' | 'pending';
  viaRecording?: boolean;
  computedStatus: AttendanceStatus;
  overrideStatus?: AttendanceStatus;
  overrideReason?: string;
  overrideBy?: string;
  overrideAt?: string;
  status: AttendanceStatus;
  confidence: 'high' | 'medium' | 'low';
}

export interface AttendanceOverride {
  id: string;
  orgId: string;
  classId: string;
  sessionId: string;
  attendanceRecordId: string;
  studentId: string;
  studentName: string;
  admissionNo: string;
  computedStatus: AttendanceStatus;
  oldStatus: AttendanceStatus;
  newStatus: AttendanceStatus;
  reason: string;
  createdBy: string;
  createdByName: string;
  createdByRole: 'teacher' | 'school_admin' | 'system_admin';
  createdAt: string;
}

export interface Enrollment {
  id: string;
  orgId?: string;
  classId: string;
  studentId: string;
  studentName: string;
  phone?: string;
  email?: string;
  admissionNo: string;
  classLevel?: string;
  enrolledByParentId?: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
  invitationLinkId?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectionReason?: string;
  entitlementStatus: 'paid' | 'partial' | 'exempt' | 'unpaid' | 'late_pending';
  entitlementExpiresAt?: string;
  accessCode?: string;
  joinTokenHash?: string;
  exemptionReason?: string;
}

export interface InvitationLink {
  id: string;
  orgId: string;
  classId: string;
  tokenHash: string;
  tokenPreview: string;
  /** Optional full URL kept in local session memory so staff can re-copy right after creating. Never persisted in Postgres. */
  shareToken?: string;
  label?: string;
  expiresAt: string;
  maxUses?: number;
  usesCount: number;
  revokedAt?: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

export interface PaymentRecord {
  id: string;
  orgId: string;
  classId: string;
  classTitle: string;
  payerName: string;
  payerPhone: string;
  studentId: string; // beneficiary
  studentName: string;
  paidForOther: boolean;
  planType: FeePlanType;
  amountKES: number;
  commissionKES: number;
  schoolShareKES: number;
  mpesaReceipt: string;
  status: 'confirmed' | 'pending' | 'unmatched' | 'refund_requested' | 'refund_teacher_approved' | 'refunded';
  accessCode: string;
  accessLink: string;
  createdAt: string;
  expiresAt?: string;
  refundReason?: string;
}

export interface ReviewRequest {
  id: string;
  orgId: string;
  classId: string;
  classTitle: string;
  sessionId?: string;
  studentId: string;
  studentName: string;
  type: 'connection_issue' | 'device_change' | 'late_payment' | 'join_request';
  detail: string;
  metaValue?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
  resolutionNote?: string;
}

export interface ChatMessage {
  id: string;
  classId: string;
  channel: 'announcements' | 'discussion' | 'private_teacher';
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  recipientTeacherId?: string;
  body: string;
  attachmentName?: string;
  pinned?: boolean;
  muted?: boolean;
  createdAt: string;
}

export interface CertificateRecord {
  id: string;
  code: string; // Public QR verification code e.g. EQ-2027-K9M2
  orgName: string;
  studentId: string;
  studentName: string;
  classTitle: string;
  periodLabel: string;
  issuedAt: string;
  status: 'valid' | 'revoked';
  guardianConsented: boolean;
  attendancePct: number;
}

export interface AuditLogEntry {
  id: string;
  seq: number;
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
  timestamp: string;
  prevHash: string;
  hash: string;
}

export interface NotificationItem {
  id: string;
  orgId?: string;
  userId: string;
  title: string;
  body: string;
  channel: 'in_app' | 'push' | 'sms' | 'email' | 'whatsapp';
  category?: 'payments' | 'classes' | 'attendance' | 'general' | 'security';
  eventType?: string;
  actionLabel?: string;
  actionTarget?: 'dashboard' | 'reports' | 'chat' | 'notifications';
  classId?: string;
  sessionId?: string;
  paymentId?: string;
  idempotencyKey?: string;
  critical: boolean;
  read: boolean;
  readAt?: string;
  createdAt: string;
}

export interface ReportExportRecord {
  id: string;
  orgId: string;
  reportType: string;
  reportName: string;
  classId?: string;
  classTitle?: string;
  programName?: string;
  periodLabel?: string;
  format: 'CSV' | 'PDF';
  rowCount: number;
  filename: string;
  generatedBy: string;
  generatedByName: string;
  generatedByRole: UserRole;
  createdAt: string;
}

export interface NotificationPreferences {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
  pushEnabled: boolean;
  classReminders: boolean;
  paymentUpdates: boolean;
  attendanceUpdates: boolean;
  generalAnnouncements: boolean;
}

export interface NotificationDeliveryLog {
  id: string;
  orgId?: string;
  notificationId?: string;
  userId?: string;
  recipientEmail?: string;
  channel: 'in_app' | 'email' | 'sms' | 'whatsapp' | 'push';
  provider: string;
  status: 'queued' | 'sent' | 'delivered' | 'failed' | 'not_configured';
  subject?: string;
  providerMessageId?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface NotificationSchedule {
  id: string;
  orgId: string;
  classId: string;
  sessionId: string;
  sessionTitle: string;
  offsetMinutes: number;
  scheduledFor: string;
  includeEmail: boolean;
  status: 'scheduled' | 'sent' | 'cancelled' | 'skipped';
  idempotencyKey: string;
  createdByName: string;
  createdAt: string;
}

export type DemoRequestStatus = 'new' | 'contacted' | 'scheduled' | 'converted' | 'archived';

export interface SchoolDemoRequest {
  id: string;
  schoolName: string;
  contactName: string;
  role: string;
  phone: string;
  email: string;
  studentCount: string;
  model:
    | 'Free pilot tier'
    | 'School term subscription'
    | 'Per-student fee'
    | 'Commission on class fees';
  notes?: string;
  status: DemoRequestStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AppState {
  organizations: Organization[];
  profiles: Profile[];
  classes: ClassCourse[];
  sessions: ClassSession[];
  challenges: RandomChallenge[];
  enrollments: Enrollment[];
  invitationLinks: InvitationLink[];
  attendance: AttendanceRecord[];
  overrides: AttendanceOverride[];
  attendanceEvents: AttendanceEvent[];
  devices: DeviceRecord[];
  deviceChangeRequests: DeviceChangeRequest[];
  payments: PaymentRecord[];
  reviews: ReviewRequest[];
  messages: ChatMessage[];
  certificates: CertificateRecord[];
  auditLog: AuditLogEntry[];
  notifications: NotificationItem[];
  reportExports: ReportExportRecord[];
  notificationPreferences: Record<string, NotificationPreferences>;
  notificationDeliveryLogs: NotificationDeliveryLog[];
  notificationSchedules: NotificationSchedule[];
  demoRequests?: SchoolDemoRequest[];
  lastUpdatedAt: string;
}
