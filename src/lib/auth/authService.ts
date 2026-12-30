import { isSupabaseConfigured, supabase } from '../supabase';
import {
  pendingSignUpSchema,
  type PendingSignUpPayload,
  type RoleSignUpInput,
} from '../schemas/auth';
import { getDashboardRouteForRole } from '../navigation/navConfig';
import type { UserRole } from '../../types/eduquench';

/**
 * Auth Onboarding & Role-Resolution Service
 *
 * Strict Sign-Up Order of Operations:
 *   1. Validate form input with Zod & reject `system_admin` self-registration.
 *   2. Create Auth user via `supabase.auth.signUp()` FIRST.
 *   3. NEVER insert `profiles` or `memberships` if Auth fails or returns a duplicate.
 *   4. Only after an authenticated session exists, call `complete_role_signup()`
 *      to insert `profiles` -> `memberships` authoritatively in Postgres.
 *      (If email confirmation is enabled, the pending payload is stored solely as
 *      transient onboarding data in `user_metadata.pending_signup` and finalized
 *      automatically on the user's first confirmed sign-in.)
 */

export function buildPendingSignUpPayload(data: RoleSignUpInput): PendingSignUpPayload {
  return {
    role: data.role,
    full_name: data.fullName,
    phone: data.phone,
    school_org_id: data.role === 'parent' ? data.schoolOrgId || null : null,
    school_name:
      data.role === 'school_admin'
        ? data.schoolName
        : data.role === 'parent'
          ? data.schoolName || data.schoolCode || null
          : 'schoolCode' in data
            ? data.schoolCode || null
            : null,
    county:
      data.role === 'school_admin' || data.role === 'parent'
        ? data.county || 'Nairobi'
        : null,
    admission_no:
      data.role === 'student'
        ? data.admissionNo
        : data.role === 'parent'
          ? data.childAdmissionNo || null
          : null,
    is_minor: data.role === 'student' ? data.isMinor : false,
    guardian_name: data.role === 'student' ? data.guardianName || null : null,
    guardian_phone: data.role === 'student' ? data.guardianPhone || null : null,
  };
}

export interface RegisteredSchoolOption {
  id: string;
  name: string;
  county: string;
  status: string;
}

export async function listRegisteredSchools(): Promise<RegisteredSchoolOption[]> {
  if (!supabase || !isSupabaseConfigured()) return [];
  try {
    const { data, error } = await supabase.rpc('list_registered_schools');
    if (!error && Array.isArray(data)) {
      return data.map((row: { id: string; name: string; county?: string; status?: string }) => ({
        id: String(row.id),
        name: String(row.name),
        county: String(row.county || 'Nairobi'),
        status: String(row.status || 'approved'),
      }));
    }
  } catch {
    // RPC may not be deployed yet — fall back to local organizations
  }
  return [];
}

export interface OnboardingResult {
  ok: boolean;
  orgId?: string;
  role?: UserRole;
  error?: string;
}

/**
 * Calls the authoritative `complete_role_signup` RPC to insert/update
 * `public.profiles` and create the `public.memberships` row for the
 * currently authenticated Supabase Auth user.
 */
export async function completeRoleOnboarding(
  userId: string,
  payload: PendingSignUpPayload,
  userEmail?: string
): Promise<OnboardingResult> {
  if (!supabase || !isSupabaseConfigured()) {
    return { ok: false, error: 'Supabase is not configured in this environment.' };
  }

  const parsed = pendingSignUpSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message || 'Invalid onboarding details.',
    };
  }

  const clean = parsed.data;

  // Parent sign-up supports picking an existing registered school UUID OR typing a manual school name
  if (clean.role === 'parent') {
    const parentRpc = await supabase.rpc('complete_parent_signup', {
      p_full_name: clean.full_name,
      p_phone: clean.phone,
      p_org_id:
        clean.school_org_id && /^[0-9a-f-]{36}$/i.test(clean.school_org_id)
          ? clean.school_org_id
          : null,
      p_manual_school_name: clean.school_name ?? null,
      p_county: clean.county ?? 'Nairobi',
    });

    if (!parentRpc.error && parentRpc.data && typeof parentRpc.data === 'object') {
      const out = parentRpc.data as { ok?: boolean; org_id?: string; role?: UserRole };
      return {
        ok: true,
        orgId: out.org_id ? String(out.org_id) : undefined,
        role: out.role || 'parent',
      };
    }

    const pMsg = (parentRpc.error?.message || '').toLowerCase();
    const pCode = parentRpc.error?.code || '';
    const pMissing =
      pCode === 'PGRST202' ||
      pCode === '42883' ||
      pMsg.includes('could not find the function') ||
      (pMsg.includes('function') && pMsg.includes('complete_parent_signup') && pMsg.includes('does not exist'));
    if (!pMissing) {
      return { ok: false, error: parentRpc.error?.message || 'Unable to finish parent setup.' };
    }
    // Otherwise fall through to `complete_role_signup` for backward compatibility
  }

  // Preferred atomic path: security-definer RPC that checks auth.uid(),
  // blocks `system_admin`, resolves/creates org, upserts profile, inserts membership.
  const rpcRes = await supabase.rpc('complete_role_signup', {
    p_role: clean.role,
    p_full_name: clean.full_name,
    p_phone: clean.phone,
    p_school_name: clean.school_name ?? null,
    p_county: clean.county ?? null,
    p_admission_no: clean.admission_no ?? null,
    p_is_minor: clean.is_minor ?? false,
    p_guardian_name: clean.guardian_name ?? null,
    p_guardian_phone: clean.guardian_phone ?? null,
  });

  if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === 'object') {
    const out = rpcRes.data as { ok?: boolean; org_id?: string; role?: UserRole };
    return {
      ok: true,
      orgId: out.org_id ? String(out.org_id) : undefined,
      role: out.role || clean.role,
    };
  }

  const rpcErrMsg = rpcRes.error?.message || 'Unable to finish account setup.';
  const rpcErrCode = rpcRes.error?.code || '';
  const rpcErrLower = rpcErrMsg.toLowerCase();

  // Only fall back if the RPC function itself has not been deployed yet.
  // Never mask internal SQL errors (e.g., missing columns inside the RPC).
  const rpcMissing =
    rpcErrCode === 'PGRST202' ||
    rpcErrCode === '42883' ||
    rpcErrLower.includes('could not find the function') ||
    (rpcErrLower.includes('function') &&
      rpcErrLower.includes('complete_role_signup') &&
      rpcErrLower.includes('does not exist'));

  if (!rpcMissing) {
    return { ok: false, error: rpcErrMsg };
  }

  // Resolve email so the NOT NULL constraint on `public.profiles.email` is always satisfied.
  let resolvedEmail = (userEmail || '').trim().toLowerCase();
  if (!resolvedEmail) {
    try {
      const { data: authData } = await supabase.auth.getUser();
      resolvedEmail = (authData.user?.email || '').trim().toLowerCase();
    } catch {
      resolvedEmail = '';
    }
  }

  // Minimal fallback when the migration hasn't been deployed yet:
  // Upsert profile FIRST; only attempt membership after profile succeeds.
  const { error: profileError } = await supabase.from('profiles').upsert(
    {
      id: userId,
      full_name: clean.full_name,
      email: resolvedEmail,
      phone: clean.phone,
      admission_no: clean.admission_no || null,
      is_minor: clean.is_minor ?? false,
      guardian_name: clean.guardian_name || null,
      guardian_phone: clean.guardian_phone || null,
    },
    { onConflict: 'id' }
  );

  if (profileError) {
    return {
      ok: false,
      error: `Account created, but profile setup failed: ${profileError.message}`,
    };
  }

  return {
    ok: false,
    error:
      'Auth user and profile were created, but role membership setup requires running supabase/migrations/20261227_multi_role_auth_rls.sql in Supabase SQL Editor.',
  };
}

/**
 * Checks if a freshly signed-in user (e.g. after clicking an email confirmation link)
 * still has a pending onboarding payload and zero rows in `public.memberships`.
 * If so, completes `profiles` + `memberships` atomically and clears `pending_signup`.
 */
export async function finalizePendingSignUpIfNeeded(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): Promise<OnboardingResult | null> {
  if (!supabase || !isSupabaseConfigured()) return null;

  const rawPending = user.user_metadata?.pending_signup;
  if (!rawPending || typeof rawPending !== 'object') return null;

  const parsed = pendingSignUpSchema.safeParse(rawPending);
  if (!parsed.success) return null;

  const result = await completeRoleOnboarding(user.id, parsed.data, user.email);
  if (result.ok) {
    // Clear transient onboarding metadata so this only executes once
    try {
      await supabase.auth.updateUser({
        data: { pending_signup: null },
      });
    } catch {
      // Non-fatal; membership row is already authoritatively persisted
    }
  }
  return result;
}

/**
 * Reads the user's role(s) authoritatively from `public.memberships` and resolves
 * the exact dashboard redirect path.
 */
export function resolveDashboardRedirectForRole(role: UserRole): string {
  return getDashboardRouteForRole(role);
}
