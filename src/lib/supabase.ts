/**
 * Optional Supabase configuration descriptor.
 * When VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are unset, Eduquench
 * operates cleanly in local-first persistence mode using localStorage.
 */
export const SUPABASE_CONFIG = {
  url: (import.meta.env.VITE_SUPABASE_URL as string | undefined) || '',
  anonKey: (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '',
};

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_CONFIG.url && SUPABASE_CONFIG.anonKey);
}
