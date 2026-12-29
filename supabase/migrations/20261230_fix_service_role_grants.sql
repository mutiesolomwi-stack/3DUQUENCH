-- =====================================================================
-- Eduquench — One-Shot Table Grant Fix (Fixes "permission denied for table ...")
-- Safe & idempotent: RLS policies remain enabled and enforce every row rule.
-- =====================================================================

grant usage on schema public to anon, authenticated, service_role;

-- 1. Restore server-side (service_role) privileges across all public tables & sequences
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public grant usage, select on sequences to service_role;

-- 2. Ensure authenticated users can SELECT (RLS still filters every row strictly)
grant select on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- 3. Preserve strict least-privilege locks on sensitive / append-only tables
do $$
begin
  if to_regclass('public.access_credentials') is not null then
    revoke all on public.access_credentials from public, anon, authenticated;
  end if;

  if to_regclass('public.overrides') is not null then
    revoke update, delete, truncate on public.overrides from service_role;
    revoke insert, update, delete, truncate on public.overrides from public, anon, authenticated;
  end if;

  if to_regclass('public.guardian_student_links') is not null then
    revoke insert, update, delete, truncate on public.guardian_student_links from anon, authenticated;
  end if;

  if to_regclass('public.payment_intents') is not null then
    revoke insert, update, delete, truncate on public.payment_intents from anon, authenticated;
  end if;

  if to_regclass('public.entitlements') is not null then
    revoke insert, update, delete, truncate on public.entitlements from anon, authenticated;
  end if;

  if to_regclass('public.payments') is not null then
    revoke insert, update, delete, truncate on public.payments from anon, authenticated;
  end if;

  if to_regclass('public.audit_log') is not null then
    revoke insert, update, delete, truncate on public.audit_log from anon, authenticated;
  end if;
end $$;

notify pgrst, 'reload schema';
