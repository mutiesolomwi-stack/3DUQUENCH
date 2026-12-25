import type { Profile, UserRole } from '../../types/eduquench';

/**
 * Role-Based Device Policy — Single Source of Truth
 *
 * Security model:
 *  - Students (`strict_single_device`):
 *      Bound to exactly one active primary device. Any new/unrecognized device
 *      is blocked from sensitive actions and triggers the "Request device change"
 *      approval flow.
 *  - Teachers, Assistants, School Admins, System Admins (`flexible_multi_device`):
 *      Allowed to sign in and work from any device freely with NO approval step.
 *      Device logins are still quietly recorded in the security log (`devices` +
 *      `audit_log`) for visibility and incident response.
 *
 * IMPORTANT: Client policy helpers drive UX only. Real security enforcement MUST
 * also run server-side in Postgres RPCs (`register_or_verify_device`,
 * `verify_device_for_action`, `request_device_change`) by inspecting `public.memberships`.
 */

export type DevicePolicyMode = 'strict_single_device' | 'flexible_multi_device';

export interface RoleDevicePolicy {
  role: UserRole;
  mode: DevicePolicyMode;
  requiresPrimaryDevice: boolean;
  requiresApprovalForNewDevice: boolean;
  logDeviceActivity: boolean;
  showChangeRequestUi: boolean;
  description: string;
}

const STRICT_ROLES = new Set<UserRole>(['student']);

const FLEXIBLE_STAFF_ROLES = new Set<UserRole>([
  'teacher',
  'assistant',
  'school_admin',
  'system_admin',
]);

/**
 * Returns true when a role requires strict single-device binding + teacher approval.
 */
export function isStrictDeviceBindingRole(role: UserRole | null | undefined): boolean {
  if (!role) return false;
  return STRICT_ROLES.has(role);
}

/**
 * Returns true when a role is allowed flexible multi-device staff access without approval.
 */
export function isFlexibleDeviceRole(role: UserRole | null | undefined): boolean {
  if (!role) return false;
  return !STRICT_ROLES.has(role);
}

/**
 * Returns true specifically for staff roles whose devices should still be logged for security.
 */
export function isStaffRole(role: UserRole | null | undefined): boolean {
  if (!role) return false;
  return FLEXIBLE_STAFF_ROLES.has(role);
}

/**
 * Resolves the device policy for the active user role.
 */
export function getDevicePolicyForRole(role: UserRole | null | undefined): RoleDevicePolicy {
  const effectiveRole: UserRole = role ?? 'student';

  if (isStrictDeviceBindingRole(effectiveRole)) {
    return {
      role: effectiveRole,
      mode: 'strict_single_device',
      requiresPrimaryDevice: true,
      requiresApprovalForNewDevice: true,
      logDeviceActivity: true,
      showChangeRequestUi: true,
      description: 'One active registered device allowed. New devices require teacher approval.',
    };
  }

  return {
    role: effectiveRole,
    mode: 'flexible_multi_device',
    requiresPrimaryDevice: false,
    requiresApprovalForNewDevice: false,
    logDeviceActivity: true,
    showChangeRequestUi: false,
    description:
      'Flexible staff access. You can sign in and work from any device without approval.',
  };
}

/**
 * Resolves the strongest applicable role for a user within a given school org.
 * If a user holds both a staff role and another membership in the org, staff
 * flexibility takes precedence (mirrors the Postgres RPC check).
 */
export function resolveEffectiveDevicePolicy(
  profile: Profile | null | undefined,
  orgId: string | null | undefined,
  activeRole?: UserRole | null
): RoleDevicePolicy {
  if (activeRole && FLEXIBLE_STAFF_ROLES.has(activeRole)) {
    return getDevicePolicyForRole(activeRole);
  }

  if (profile?.roles?.length) {
    const hasGlobalSystemAdmin = profile.roles.some((r) => r.role === 'system_admin');
    if (hasGlobalSystemAdmin) {
      return getDevicePolicyForRole('system_admin');
    }
    const orgRoles = orgId
      ? profile.roles.filter((r) => r.orgId === orgId).map((r) => r.role)
      : profile.roles.map((r) => r.role);
    const staffMatch = orgRoles.find((r) => FLEXIBLE_STAFF_ROLES.has(r));
    if (staffMatch) {
      return getDevicePolicyForRole(staffMatch);
    }
  }

  return getDevicePolicyForRole(activeRole ?? 'student');
}
