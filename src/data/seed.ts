import type { AppState, AuditLogEntry } from '../types/eduquench';

/**
 * Clean official production state — zero test accounts, zero sample schools,
 * zero mock payments, and zero synthetic attendance records.
 * All organizations, profiles, classes, and lessons are created officially
 * by the platform owner and verified schools via Supabase.
 */
export function buildChainedAuditSeed(): AuditLogEntry[] {
  return [];
}

export const INITIAL_STATE: AppState = {
  organizations: [],
  profiles: [],
  classes: [],
  sessions: [],
  enrollments: [],
  invitationLinks: [],
  challenges: [],
  attendance: [],
  overrides: [],
  attendanceEvents: [],
  devices: [],
  deviceChangeRequests: [],
  payments: [],
  reviews: [],
  messages: [],
  certificates: [],
  auditLog: [],
  notifications: [],
  notificationPreferences: {},
  notificationDeliveryLogs: [],
  notificationSchedules: [],
  reportExports: [],
  lastUpdatedAt: new Date().toISOString(),
};
