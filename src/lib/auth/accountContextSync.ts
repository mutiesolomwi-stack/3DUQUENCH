import { isSupabaseConfigured, supabase } from '../supabase';
import type { Organization, Profile, UserRole } from '../../types/eduquench';
import type { FontPreference, FontScale, ThemeMode } from '../theme';

/**
 * Unified Account Context Sync Service
 *
 * Ensures Mobile, Laptop/Desktop, and Web ALWAYS hydrate the exact same:
 *   • Authoritative user profile (from `public.profiles`)
 *   • Real role memberships (`public.memberships`)
 *   • Accessible institutions (`public.organizations`)
 *   • Account-level preferences (`public.user_preferences`)
 *
 * Never falls back to fake `'student'` / `'org-1'` when Supabase returns real data.
 */

export function withTimeout<T>(promise: PromiseLike<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error(message));
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export interface SyncedUserPreferences {
  activeOrgId: string | null;
  activeRole: UserRole | null;
  theme: ThemeMode;
  fontPref: FontPreference;
  fontScale: FontScale;
  preferredLanguage: string;
  notificationsEnabled: Profile['notificationsEnabled'];
  updatedAt?: string;
}

export type AccountContextSource = 'rpc' | 'direct_fallback' | 'local';

export interface AuthoritativeAccountContext {
  userId: string;
  profile: Profile | null;
  memberships: Array<{ orgId: string; role: UserRole }>;
  organizations: Organization[];
  preferences: SyncedUserPreferences | null;
  syncedAt: string;
  source: AccountContextSource;
}

export type SyncHealthStatus = 'synced' | 'syncing' | 'offline' | 'error' | 'local';

interface RawProfileRow {
  id: string;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  admission_no?: string | null;
  student_invite_code?: string | null;
  teacher_login_code?: string | null;
  teacher_subject?: string | null;
  created_by_admin_id?: string | null;
  class_level?: string | null;
  created_by_parent_id?: string | null;
  learner_upi?: string | null;
  is_minor?: boolean | null;
  guardian_name?: string | null;
  guardian_phone?: string | null;
  guardian_consent_at?: string | null;
  approved?: boolean | null;
  registered_device?: string | null;
}

interface RawMembershipRow {
  org_id: string;
  role: UserRole;
}

interface RawOrgRow {
  id: string;
  name: string;
  county?: string | null;
  short_code?: string | null;
  short_code_type?: 'Paybill' | 'Till' | null;
  status?: 'approved' | 'pending' | 'suspended' | null;
  brand_label?: string | null;
  logo_url?: string | null;
  accent_hex?: string | null;
  commission_pct?: number | null;
  sms_budget_kes?: number | null;
  sms_spent_kes?: number | null;
  whatsapp_enabled?: boolean | null;
  created_at?: string | null;
  applicant_user_id?: string | null;
  applicant_name?: string | null;
  applicant_email?: string | null;
  applicant_phone?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  rejection_reason?: string | null;
}

interface RawPrefsRow {
  active_org_id?: string | null;
  active_role?: UserRole | null;
  theme?: ThemeMode | null;
  font_pref?: FontPreference | null;
  font_scale?: FontScale | null;
  preferred_language?: string | null;
  notifications_enabled?: Profile['notificationsEnabled'] | null;
  updated_at?: string | null;
}

function buildInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EQ';
  return parts
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

function mapProfile(
  raw: RawProfileRow | null,
  memberships: Array<{ orgId: string; role: UserRole }>,
  fallbackEmail: string,
  fallbackUserId: string,
  prefs: SyncedUserPreferences | null,
  metadata?: Record<string, unknown>
): Profile {
  const metaName =
    typeof metadata?.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : '';
  const fullName =
    raw?.full_name?.trim() || metaName || fallbackEmail.split('@')[0] || 'Eduquench Member';

  return {
    id: raw?.id || fallbackUserId,
    fullName,
    email: raw?.email || fallbackEmail,
    phone: raw?.phone || (typeof metadata?.phone === 'string' ? metadata.phone : ''),
    admissionNo:
      raw?.admission_no ||
      (typeof metadata?.admission_no === 'string' ? metadata.admission_no : undefined),
    studentInviteCode:
      raw?.student_invite_code ||
      (typeof metadata?.student_invite_code === 'string' ? metadata.student_invite_code : undefined),
    teacherLoginCode:
      raw?.teacher_login_code ||
      (typeof metadata?.teacher_login_code === 'string' ? metadata.teacher_login_code : undefined),
    teacherSubject:
      raw?.teacher_subject ||
      (typeof metadata?.teacher_subject === 'string' ? metadata.teacher_subject : undefined),
    createdByAdminId: raw?.created_by_admin_id || undefined,
    classLevel:
      raw?.class_level ||
      (typeof metadata?.class_level === 'string' ? metadata.class_level : undefined),
    createdByParentId: raw?.created_by_parent_id || undefined,
    learnerUpi: raw?.learner_upi || undefined,
    isMinor: Boolean(raw?.is_minor ?? metadata?.is_minor),
    guardianName: raw?.guardian_name || undefined,
    guardianPhone: raw?.guardian_phone || undefined,
    guardianConsentAt: raw?.guardian_consent_at || undefined,
    registeredDevice: raw?.registered_device || undefined,
    roles: memberships,
    avatarInitials: buildInitials(fullName),
    approved: raw?.approved ?? true,
    notificationsEnabled: prefs?.notificationsEnabled || {
      push: true,
      email: true,
      sms: false,
      whatsapp: false,
    },
  };
}

function mapOrg(raw: RawOrgRow): Organization {
  return {
    id: raw.id,
    name: raw.name,
    county: raw.county || 'Nairobi',
    shortCode: raw.short_code || '',
    shortCodeType: raw.short_code_type === 'Till' ? 'Till' : 'Paybill',
    status: raw.status || 'approved',
    brandLabel: raw.brand_label || raw.name,
    logoUrl: raw.logo_url || undefined,
    accentHex: raw.accent_hex || '#0B3D91',
    commissionPct: typeof raw.commission_pct === 'number' ? raw.commission_pct : 0,
    smsBudgetKES: typeof raw.sms_budget_kes === 'number' ? raw.sms_budget_kes : 0,
    smsSpentKES: typeof raw.sms_spent_kes === 'number' ? raw.sms_spent_kes : 0,
    whatsappEnabled: Boolean(raw.whatsapp_enabled),
    createdAt: raw.created_at || new Date().toISOString(),
    applicantUserId: raw.applicant_user_id || undefined,
    applicantName: raw.applicant_name || undefined,
    applicantEmail: raw.applicant_email || undefined,
    applicantPhone: raw.applicant_phone || undefined,
    approvedBy: raw.approved_by || undefined,
    approvedAt: raw.approved_at || undefined,
    rejectionReason: raw.rejection_reason || undefined,
  };
}

function mapPrefs(raw: RawPrefsRow | null): SyncedUserPreferences | null {
  if (!raw) return null;
  return {
    activeOrgId: raw.active_org_id || null,
    activeRole: raw.active_role || null,
    theme: raw.theme === 'dark' ? 'dark' : 'light',
    fontPref: raw.font_pref === 'system' ? 'system' : 'editorial',
    fontScale:
      raw.font_scale === 'large' || raw.font_scale === 'xlarge' ? raw.font_scale : 'default',
    preferredLanguage: raw.preferred_language || 'en-KE',
    notificationsEnabled: raw.notifications_enabled || {
      push: true,
      email: true,
      sms: false,
      whatsapp: false,
    },
    updatedAt: raw.updated_at || undefined,
  };
}

/**
 * Fetches the signed-in user's authoritative profile, real memberships,
 * accessible institutions, and synced account preferences from Supabase.
 * Calls `get_my_account_context()` first, falling back gracefully to direct
 * RLS-protected table queries if the migration hasn't been run yet.
 */
export async function fetchAuthoritativeAccountContext(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): Promise<{ ok: boolean; context: AuthoritativeAccountContext | null; error?: string }> {
  if (!supabase || !isSupabaseConfigured()) {
    return { ok: false, context: null };
  }

  const email = user.email || '';
  const nowIso = new Date().toISOString();

  // Preferred single round-trip authoritative RPC (bounded so login never hangs)
  let rpcData: unknown = null;
  let rpcError: { message: string } | null = null;
  try {
    const rpcRes = await withTimeout(
      supabase.rpc('get_my_account_context'),
      8000,
      'Account context lookup timed out.'
    );
    rpcData = rpcRes.data;
    rpcError = rpcRes.error;
  } catch (err) {
    rpcError = { message: err instanceof Error ? err.message : 'Account context lookup failed.' };
  }

  if (!rpcError && rpcData && typeof rpcData === 'object') {
    const payload = rpcData as {
      ok?: boolean;
      profile?: RawProfileRow | null;
      memberships?: RawMembershipRow[] | null;
      organizations?: RawOrgRow[] | null;
      preferences?: RawPrefsRow | null;
      synced_at?: string;
    };
    if (payload.ok) {
      const memberships = (payload.memberships || []).map((m) => ({
        orgId: m.org_id,
        role: m.role,
      }));
      const preferences = mapPrefs(payload.preferences || null);
      const profile = mapProfile(
        payload.profile || null,
        memberships,
        email,
        user.id,
        preferences,
        user.user_metadata
      );
      const organizations = (payload.organizations || []).map(mapOrg);

      return {
        ok: true,
        context: {
          userId: user.id,
          profile,
          memberships,
          organizations,
          preferences,
          syncedAt: payload.synced_at || nowIso,
          source: 'rpc',
        },
      };
    }
  }

  // Fallback: direct RLS-protected reads from profiles, memberships, organizations, user_preferences
  try {
    const [profileRes, membershipRes, prefsRes] = await withTimeout(
      Promise.all([
        supabase
          .from('profiles')
          .select('id, full_name, email, phone, admission_no, student_invite_code, class_level, created_by_parent_id, is_minor, guardian_name, guardian_phone, guardian_consent_at, approved')
          .eq('id', user.id)
          .maybeSingle()
          .then(async (res) => {
            if (res.error && /student_invite_code|class_level|created_by_parent_id|guardian_consent_at/i.test(res.error.message)) {
              return supabase!
                .from('profiles')
                .select('id, full_name, email, phone, admission_no, is_minor, guardian_name, guardian_phone, approved')
                .eq('id', user.id)
                .maybeSingle();
            }
            return res;
          }),
        supabase
          .from('memberships')
          .select('org_id, role')
          .eq('user_id', user.id),
        supabase
          .from('user_preferences')
          .select('active_org_id, active_role, theme, font_pref, font_scale, preferred_language, notifications_enabled, updated_at')
          .eq('user_id', user.id)
          .maybeSingle(),
      ]),
      8000,
      'Loading your account details timed out. Please check your connection and try again.'
    );

    // Never silently return empty memberships on a DB/RLS error (would wrongly downgrade staff to student)
    if (membershipRes.error) {
      return {
        ok: false,
        context: null,
        error: `Failed to load role memberships: ${membershipRes.error.message}`,
      };
    }

    const memberships = ((membershipRes.data as RawMembershipRow[] | null) || []).map((m) => ({
      orgId: m.org_id,
      role: m.role,
    }));

    const orgIds = Array.from(new Set(memberships.map((m) => m.orgId)));
    let organizations: Organization[] = [];
    if (orgIds.length > 0) {
      const orgRes = await withTimeout(
        supabase
          .from('organizations')
          .select('*')
          .in('id', orgIds),
        8000,
        'Loading your institutions timed out. Please try again.'
      );
      if (orgRes.error) {
        return {
          ok: false,
          context: null,
          error: `Failed to load institutions: ${orgRes.error.message}`,
        };
      }
      organizations = ((orgRes.data as RawOrgRow[] | null) || []).map(mapOrg);
    }

    const preferences = prefsRes.error
      ? null
      : mapPrefs((prefsRes.data as RawPrefsRow | null) || null);
    const profile = mapProfile(
      profileRes.error ? null : ((profileRes.data as RawProfileRow | null) || null),
      memberships,
      email,
      user.id,
      preferences,
      user.user_metadata
    );

    return {
      ok: true,
      context: {
        userId: user.id,
        profile,
        memberships,
        organizations,
        preferences,
        syncedAt: nowIso,
        source: 'direct_fallback',
      },
    };
  } catch (err) {
    return {
      ok: false,
      context: null,
      error: err instanceof Error ? err.message : 'Unable to synchronize account context.',
    };
  }
}

/**
 * Persists account-level settings (active role, institution, theme, font, notifications)
 * to Postgres via `upsert_my_preferences` so they follow the user across every device.
 */
export async function saveAccountPreferences(patch: {
  activeOrgId?: string | null;
  activeRole?: UserRole | null;
  theme?: ThemeMode;
  fontPref?: FontPreference;
  fontScale?: FontScale;
  preferredLanguage?: string;
  notificationsEnabled?: Profile['notificationsEnabled'];
}): Promise<{ ok: boolean; message?: string }> {
  if (!supabase || !isSupabaseConfigured()) {
    return { ok: false };
  }
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const safeOrgId = patch.activeOrgId && uuidRe.test(patch.activeOrgId) ? patch.activeOrgId : null;

  try {
    const { data, error } = await supabase.rpc('upsert_my_preferences', {
      p_active_org_id: safeOrgId,
      p_active_role: patch.activeRole ?? null,
      p_theme: patch.theme ?? null,
      p_font_pref: patch.fontPref ?? null,
      p_font_scale: patch.fontScale ?? null,
      p_preferred_language: patch.preferredLanguage ?? null,
      p_notifications_enabled: patch.notificationsEnabled ?? null,
    });
    if (error) return { ok: false, message: error.message };
    const payload = data as { ok?: boolean; message?: string } | null;
    return { ok: Boolean(payload?.ok ?? true), message: payload?.message };
  } catch {
    return { ok: false };
  }
}

/**
 * Subscribes to live Supabase changes affecting the signed-in user's account
 * context across devices (memberships, preferences, profile updates).
 */
export function subscribeToAccountContext(
  userId: string,
  onChange: () => void
): () => void {
  if (!supabase || !isSupabaseConfigured()) {
    return () => {};
  }
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(userId)) {
    return () => {};
  }

  const channel = supabase
    .channel(`account-context:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'user_preferences',
        filter: `user_id=eq.${userId}`,
      },
      onChange
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'memberships',
        filter: `user_id=eq.${userId}`,
      },
      onChange
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${userId}`,
      },
      onChange
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}

/**
 * Clears user-specific cached local state upon sign-out so a shared laptop/phone
 * never exposes the previous user's data. Preserves IndexedDB device token so
 * legitimate students do not lose their registered primary device binding.
 */
export function clearUserSessionCaches(keys: { storageKey: string; sessionKey: string }): void {
  try {
    localStorage.removeItem(keys.sessionKey);
    localStorage.removeItem(keys.storageKey);
  } catch {
    // Ignore storage errors
  }
}
