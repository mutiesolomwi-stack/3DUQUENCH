import {
  Bell,
  Building2,
  FileSpreadsheet,
  Home,
  MessageSquare,
  ShieldCheck,
} from 'lucide-react';
import type React from 'react';
import type { UserRole } from '../../types/eduquench';

/**
 * Centralized Navigation Configuration — Single Source of Truth
 *
 * Ensures Mobile, Tablet, Laptop/Desktop, and Web ALWAYS render the exact same
 * authorized menu items, labels, icons, and role-based permissions.
 * Only the visual layout adapts responsively (bottom nav on mobile, pill bar on
 * tablet, left sidebar on laptop/desktop).
 */

export type WorkspaceTab = 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications';

export type NavItemId = WorkspaceTab | 'verify';

export interface UnifiedNavDefinition {
  id: NavItemId;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  allowedRoles: UserRole[];
  mobilePrimary: boolean;
  /** Optional grouping label for desktop sidebar */
  section: 'workspace' | 'tools';
}

export const ALL_ROLES: UserRole[] = [
  'student',
  'teacher',
  'assistant',
  'school_admin',
  'system_admin',
  'parent',
];

export const STAFF_ROLES: UserRole[] = [
  'teacher',
  'assistant',
  'school_admin',
  'system_admin',
];

export const ROLE_LABELS: Record<UserRole, string> = {
  student: 'Student',
  teacher: 'Teacher',
  assistant: 'Assistant',
  school_admin: 'School admin',
  system_admin: 'System admin',
  parent: 'Parent',
};

export const ROLE_OPTIONS: { role: UserRole; label: string }[] = ALL_ROLES.map((role) => ({
  role,
  label: ROLE_LABELS[role],
}));

export const UNIFIED_NAV_ITEMS: UnifiedNavDefinition[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Daily overview, classes, attendance & actions',
    icon: Home,
    allowedRoles: ALL_ROLES,
    mobilePrimary: true,
    section: 'workspace',
  },
  {
    id: 'setup',
    label: 'Setup',
    description: 'Schools, classes, schedules & invite links',
    icon: Building2,
    allowedRoles: STAFF_ROLES,
    mobilePrimary: true,
    section: 'workspace',
  },
  {
    id: 'chat',
    label: 'Messages',
    description: 'Class discussions and teacher updates',
    icon: MessageSquare,
    allowedRoles: ALL_ROLES,
    mobilePrimary: true,
    section: 'workspace',
  },
  {
    id: 'reports',
    label: 'Reports',
    description: 'Attendance exports, CSV/PDF & certificates',
    icon: FileSpreadsheet,
    allowedRoles: ALL_ROLES,
    mobilePrimary: true,
    section: 'tools',
  },
  {
    id: 'notifications',
    label: 'Alerts',
    description: 'Reminders, approvals & payment notices',
    icon: Bell,
    allowedRoles: ALL_ROLES,
    mobilePrimary: true,
    section: 'tools',
  },
  {
    id: 'verify',
    label: 'Verify',
    description: 'Verify attendance certificates publicly',
    icon: ShieldCheck,
    allowedRoles: ['student', 'parent'],
    mobilePrimary: true,
    section: 'tools',
  },
];

export function canAccessSetupTab(role: UserRole): boolean {
  return STAFF_ROLES.includes(role);
}

export function getAuthorizedNavItems(role: UserRole): UnifiedNavDefinition[] {
  return UNIFIED_NAV_ITEMS.filter((item) => item.allowedRoles.includes(role));
}

export function resolveSafeTab(requested: WorkspaceTab, role: UserRole): WorkspaceTab {
  if (requested === 'setup' && !canAccessSetupTab(role)) {
    return 'dashboard';
  }
  return requested;
}

export function pickPrimaryRole(
  memberships: Array<{ orgId: string; role: UserRole }>
): { role: UserRole; orgId: string } {
  const priority: UserRole[] = [
    'system_admin',
    'school_admin',
    'teacher',
    'assistant',
    'parent',
    'student',
  ];
  for (const candidate of priority) {
    const found = memberships.find((m) => m.role === candidate);
    if (found) return { role: found.role, orgId: found.orgId };
  }
  return {
    role: memberships[0]?.role ?? 'student',
    orgId: memberships[0]?.orgId ?? 'org-1',
  };
}
