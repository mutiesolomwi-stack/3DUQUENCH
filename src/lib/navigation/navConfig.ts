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
 * Centralized Role, Permission & Navigation Configuration — Single Source of Truth
 *
 * Shared across all responsive layouts (Android/mobile drawer & bottom bar,
 * tablet glass bar, and desktop/laptop persistent sidebar).
 *
 * Authorization rule:
 *   • Menus and permissions are resolved strictly from the authenticated user's
 *     UUID, active institution membership, verified assigned roles, and active role.
 *   • Never infer roles from email addresses, usernames, or device type.
 *   • Only expose items that correspond to real, implemented features in this codebase.
 */

export const MENU_CONFIG_VERSION = '2026.12.26-v2';

export type WorkspaceTab = 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications';

export type NavItemId = WorkspaceTab | 'verify';

export type Permission =
  | 'dashboard:view'
  | 'classes:view'
  | 'classes:manage'
  | 'sessions:manage'
  | 'school:manage'
  | 'institutions:approve'
  | 'enrollments:approve'
  | 'devices:review'
  | 'attendance:verify'
  | 'attendance:take'
  | 'attendance:override'
  | 'payments:view'
  | 'payments:exempt'
  | 'refunds:approve_teacher'
  | 'refunds:approve_final'
  | 'chat:view'
  | 'chat:announce'
  | 'reports:view'
  | 'reports:export'
  | 'notifications:view'
  | 'notifications:broadcast'
  | 'certificates:verify'
  | 'audit:view'
  | 'diagnostics:view';

export interface UnifiedNavDefinition {
  id: NavItemId;
  label: string;
  description: string;
  route: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  allowedRoles: UserRole[];
  requiredPermission: Permission;
  /** True if item belongs in the compact mobile bottom bar (all authorized items always appear in the drawer) */
  mobilePrimary: boolean;
  /** Grouping label for desktop sidebar and mobile drawer */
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

export const ADMIN_ROLES: UserRole[] = ['school_admin', 'system_admin'];

export const ROLE_LABELS: Record<UserRole, string> = {
  student: 'Student',
  teacher: 'Teacher / Trainer',
  assistant: 'Teaching Assistant',
  school_admin: 'School / Org Admin',
  system_admin: 'System Admin',
  parent: 'Parent / Guardian',
};

export const ROLE_SHORT_LABELS: Record<UserRole, string> = {
  student: 'Student',
  teacher: 'Teacher',
  assistant: 'Assistant',
  school_admin: 'School admin',
  system_admin: 'System admin',
  parent: 'Parent',
};

export const ROLE_OPTIONS: { role: UserRole; label: string }[] = ALL_ROLES.map((role) => ({
  role,
  label: ROLE_SHORT_LABELS[role],
}));

export const ROLE_DASHBOARD_ROUTES: Record<UserRole, string> = {
  student: '/dashboard/student',
  teacher: '/dashboard/teacher',
  assistant: '/dashboard/assistant',
  school_admin: '/dashboard/school-admin',
  system_admin: '/dashboard/system-admin',
  parent: '/dashboard/parent',
};

export function extractRoleFromDashboardPath(pathname: string): UserRole | null {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  const entry = (Object.entries(ROLE_DASHBOARD_ROUTES) as Array<[UserRole, string]>).find(
    ([, route]) => route === clean
  );
  return entry ? entry[0] : null;
}

/**
 * Authoritative least-privilege permission matrix mapped strictly to existing
 * Eduquench features. Server-side Supabase RLS remains the ultimate enforcement layer.
 */
export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  student: [
    'dashboard:view',
    'classes:view',
    'attendance:verify',
    'payments:view',
    'chat:view',
    'reports:view',
    'notifications:view',
    'certificates:verify',
  ],
  parent: [
    'dashboard:view',
    'classes:view',
    'payments:view',
    'chat:view',
    'reports:view',
    'notifications:view',
    'certificates:verify',
  ],
  assistant: [
    'dashboard:view',
    'classes:view',
    'classes:manage',
    'sessions:manage',
    'enrollments:approve',
    'attendance:take',
    'chat:view',
    'chat:announce',
    'reports:view',
    'notifications:view',
  ],
  teacher: [
    'dashboard:view',
    'classes:view',
    'classes:manage',
    'sessions:manage',
    'enrollments:approve',
    'devices:review',
    'attendance:take',
    'attendance:override',
    'refunds:approve_teacher',
    'chat:view',
    'chat:announce',
    'reports:view',
    'reports:export',
    'notifications:view',
    'notifications:broadcast',
  ],
  school_admin: [
    'dashboard:view',
    'classes:view',
    'classes:manage',
    'sessions:manage',
    'school:manage',
    'enrollments:approve',
    'devices:review',
    'attendance:take',
    'attendance:override',
    'payments:view',
    'payments:exempt',
    'chat:view',
    'chat:announce',
    'reports:view',
    'reports:export',
    'notifications:view',
    'notifications:broadcast',
    'audit:view',
    'diagnostics:view',
  ],
  system_admin: [
    'dashboard:view',
    'classes:view',
    'classes:manage',
    'sessions:manage',
    'school:manage',
    'institutions:approve',
    'enrollments:approve',
    'devices:review',
    'attendance:take',
    'attendance:override',
    'payments:view',
    'payments:exempt',
    'refunds:approve_teacher',
    'refunds:approve_final',
    'chat:view',
    'chat:announce',
    'reports:view',
    'reports:export',
    'notifications:view',
    'notifications:broadcast',
    'audit:view',
    'diagnostics:view',
  ],
};

export const UNIFIED_NAV_ITEMS: UnifiedNavDefinition[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Daily overview, classes, attendance & actions',
    route: '/?tab=dashboard',
    icon: Home,
    allowedRoles: ALL_ROLES,
    requiredPermission: 'dashboard:view',
    mobilePrimary: true,
    section: 'workspace',
  },
  {
    id: 'setup',
    label: 'Setup',
    description: 'Schools, classes, schedules & invite approvals',
    route: '/?tab=setup',
    icon: Building2,
    allowedRoles: STAFF_ROLES,
    requiredPermission: 'classes:manage',
    mobilePrimary: true,
    section: 'workspace',
  },
  {
    id: 'chat',
    label: 'Messages',
    description: 'Class discussions and announcements',
    route: '/?tab=chat',
    icon: MessageSquare,
    allowedRoles: ALL_ROLES,
    requiredPermission: 'chat:view',
    mobilePrimary: true,
    section: 'workspace',
  },
  {
    id: 'reports',
    label: 'Reports',
    description: 'Attendance exports, CSV/PDF & certificates',
    route: '/?tab=reports',
    icon: FileSpreadsheet,
    allowedRoles: ALL_ROLES,
    requiredPermission: 'reports:view',
    mobilePrimary: true,
    section: 'tools',
  },
  {
    id: 'notifications',
    label: 'Alerts',
    description: 'Reminders, approvals & payment notices',
    route: '/?tab=notifications',
    icon: Bell,
    allowedRoles: ALL_ROLES,
    requiredPermission: 'notifications:view',
    mobilePrimary: true,
    section: 'tools',
  },
  {
    id: 'verify',
    label: 'Verify',
    description: 'Verify attendance certificates publicly',
    route: '/#verify',
    icon: ShieldCheck,
    allowedRoles: ['student', 'parent'],
    requiredPermission: 'certificates:verify',
    mobilePrimary: false,
    section: 'tools',
  },
];

export function getPermissionsForRole(role: UserRole): Permission[] {
  return ROLE_PERMISSIONS[role] ?? [];
}

export function hasPermission(role: UserRole, permission: Permission): boolean {
  return getPermissionsForRole(role).includes(permission);
}

export function getDashboardRouteForRole(role: UserRole): string {
  return ROLE_DASHBOARD_ROUTES[role] ?? ROLE_DASHBOARD_ROUTES.student;
}

export function canAccessSetupTab(role: UserRole): boolean {
  return hasPermission(role, 'classes:manage');
}

export function canManageSchool(role: UserRole): boolean {
  return hasPermission(role, 'school:manage');
}

export function getAuthorizedNavItems(role: UserRole): UnifiedNavDefinition[] {
  const permissions = new Set(getPermissionsForRole(role));
  return UNIFIED_NAV_ITEMS.filter(
    (item) => item.allowedRoles.includes(role) && permissions.has(item.requiredPermission)
  );
}

export function resolveSafeTab(requested: WorkspaceTab, role: UserRole): WorkspaceTab {
  if (requested === 'setup' && !canAccessSetupTab(role)) {
    return 'dashboard';
  }
  return requested;
}

export interface AuthorizedMenuResolution {
  menuConfigVersion: string;
  activeRole: UserRole;
  activeOrgId: string;
  dashboardRoute: string;
  permissions: Permission[];
  navItems: UnifiedNavDefinition[];
  roleValidated: boolean;
}

/**
 * Resolves the authoritative menu, permissions, and dashboard route from
 * verified memberships and the selected active role/institution.
 */
export function resolveAuthorizedMenu(params: {
  memberships: Array<{ orgId: string; role: UserRole }>;
  activeRole: UserRole;
  activeOrgId: string;
  isLiveAuth: boolean;
}): AuthorizedMenuResolution {
  const { memberships, activeRole, activeOrgId, isLiveAuth } = params;

  const isSysAdmin = memberships.some((m) => m.role === 'system_admin');
  const holdsActiveRole =
    !isLiveAuth ||
    isSysAdmin ||
    memberships.some((m) => m.role === activeRole && (!activeOrgId || m.orgId === activeOrgId));

  const effectiveRole: UserRole = holdsActiveRole
    ? activeRole
    : pickPrimaryRole(memberships).role;

  const effectiveOrgId = holdsActiveRole
    ? activeOrgId
    : pickPrimaryRole(memberships).orgId;

  return {
    menuConfigVersion: MENU_CONFIG_VERSION,
    activeRole: effectiveRole,
    activeOrgId: effectiveOrgId,
    dashboardRoute: getDashboardRouteForRole(effectiveRole),
    permissions: getPermissionsForRole(effectiveRole),
    navItems: getAuthorizedNavItems(effectiveRole),
    roleValidated: holdsActiveRole,
  };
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
