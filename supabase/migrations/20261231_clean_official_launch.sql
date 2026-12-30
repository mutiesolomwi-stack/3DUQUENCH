-- =============================================================================
-- Eduquench — Clean Official Launch Purge Script (Supabase SQL Editor)
-- -----------------------------------------------------------------------------
-- Removes ONLY sample/demo/test accounts and seeded schools while preserving
-- your official System Admin account (`mutiesolomwi@gmail.com`).
--
-- Run in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run (idempotent).
-- =============================================================================

do $$
declare
  v_keep_admin_email text := 'mutiesolomwi@gmail.com';
  v_admin_id uuid;
begin
  -- Look up your official System Admin account so it is NEVER deleted
  select id into v_admin_id
  from auth.users
  where lower(email) = lower(btrim(v_keep_admin_email))
  limit 1;

  -- 1. Remove sample/demo organizations seeded earlier (cascades classes, enrollments, etc.)
  delete from public.organizations
  where short_code in ('522533', '842910')
     or lower(name) in ('starehe horizon academy', 'kisumu lakeview secondary');

  -- 2. Remove any non-admin test accounts created with demo emails or preview domains
  --    (keeps your official System Admin account and any real accounts you created)
  delete from auth.users
  where (v_admin_id is null or id <> v_admin_id)
    and (
      lower(email) like '%@eduquench.ac.ke'
      or lower(email) like '%@example.com'
      or lower(email) like '%@example.ke'
      or lower(email) in (
        'wanjiku@eduquench.ac.ke',
        'grace@eduquench.ac.ke',
        'samuel@eduquench.ac.ke',
        'peter@eduquench.ac.ke',
        'margaret@eduquench.ac.ke',
        'esther@eduquench.ac.ke',
        'demo@eduquench.app'
      )
    );

  -- 3. Remove orphan profiles that no longer exist in auth.users
  delete from public.profiles p
  where not exists (select 1 from auth.users u where u.id = p.id);

  -- 4. Reload PostgREST schema cache
  perform pg_notify('pgrst', 'reload schema');

  raise notice 'Clean launch purge complete. Preserved admin: % (id: %)', v_keep_admin_email, v_admin_id;
end $$;

-- Inspect remaining accounts and schools to confirm everything is official
select id, email, created_at
from auth.users
order by created_at asc;

select id, name, county, status, short_code
from public.organizations
order by created_at asc;
