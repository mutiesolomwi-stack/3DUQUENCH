-- =============================================================================
-- Eduquench — System Admin Account Setup & Login Access
-- -----------------------------------------------------------------------------
-- Run this script in:
--   Supabase Dashboard -> SQL Editor -> New query -> Run
--
-- Prerequisites:
--   Create your System Admin email/password account first in:
--   Supabase Dashboard -> Authentication -> Users -> Add user
--   (Default target below: mutiesolomwi@gmail.com — edit v_admin_email if needed)
--
-- What this migration ensures:
--   1. `private.is_system_admin()` exists and checks `public.memberships`.
--   2. Proper grants and non-recursive RLS policies let System Admins read and
--      manage all organizations, pending school applications, profiles, and
--      memberships after login.
--   3. Promotes the target Auth user to `system_admin` in `public.profiles`,
--      `public.memberships`, and `public.user_preferences` so login routes
--      straight to the System Admin dashboard.
-- Safe to re-run (idempotent).
-- =============================================================================

create schema if not exists private;
grant usage on schema private to authenticated;

-- 1. Authoritative System Admin helper (SECURITY DEFINER avoids RLS recursion)
create or replace function private.is_system_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.memberships
    where user_id = (select auth.uid())
      and role = 'system_admin'
  );
$$;

revoke all on function private.is_system_admin() from public, anon;
grant execute on function private.is_system_admin() to authenticated;

-- 2. Ensure memberships table role constraint permits 'system_admin'
do $$
declare
  v_constraint text;
begin
  select c.conname into v_constraint
  from pg_constraint c
  join pg_class t on t.oid = c.conrelid
  join pg_namespace n on n.oid = t.relnamespace
  where n.nspname = 'public'
    and t.relname = 'memberships'
    and c.contype = 'c'
    and pg_get_constraintdef(c.oid) ilike '%role%'
  limit 1;

  if v_constraint is not null then
    execute format('alter table public.memberships drop constraint %I', v_constraint);
  end if;

  alter table public.memberships
    add constraint memberships_role_check
    check (role in ('student', 'teacher', 'assistant', 'school_admin', 'system_admin', 'parent'));
end $$;

-- 3. Ensure user_preferences exists so default active_role can be persisted
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active_org_id uuid references public.organizations(id) on delete set null,
  active_role text check (
    active_role is null or active_role in (
      'student', 'teacher', 'assistant', 'school_admin', 'system_admin', 'parent'
    )
  ),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  font_pref text not null default 'editorial' check (font_pref in ('editorial', 'system')),
  font_scale text not null default 'default' check (font_scale in ('default', 'large', 'xlarge')),
  preferred_language text not null default 'en-KE',
  notifications_enabled jsonb not null default '{"push":true,"email":true,"sms":false,"whatsapp":false}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_preferences enable row level security;

-- 4. Ensure base table grants so authenticated users and service_role never hit
--    "permission denied for table ..." errors
grant select, insert, update, delete on table public.organizations to service_role;
grant select, insert, update, delete on table public.profiles to service_role;
grant select, insert, update, delete on table public.memberships to service_role;
grant select, insert, update, delete on table public.user_preferences to service_role;

grant select, insert, update on table public.organizations to authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant select on table public.memberships to authenticated;
grant select, insert, update on table public.user_preferences to authenticated;

-- 4. RLS policies giving System Admins full platform visibility after login
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;

drop policy if exists "system admins manage all organizations" on public.organizations;
create policy "system admins manage all organizations"
  on public.organizations
  for all
  to authenticated
  using ((select private.is_system_admin()))
  with check ((select private.is_system_admin()));

drop policy if exists "system admins read all profiles" on public.profiles;
create policy "system admins read all profiles"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()) or (select private.is_system_admin()));

drop policy if exists "system admins update profiles" on public.profiles;
create policy "system admins update profiles"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()) or (select private.is_system_admin()))
  with check (id = (select auth.uid()) or (select private.is_system_admin()));

drop policy if exists "users read own or system admin reads all memberships" on public.memberships;
create policy "users read own or system admin reads all memberships"
  on public.memberships
  for select
  to authenticated
  using (user_id = (select auth.uid()) or (select private.is_system_admin()));

drop policy if exists "system admins manage memberships" on public.memberships;
create policy "system admins manage memberships"
  on public.memberships
  for all
  to authenticated
  using ((select private.is_system_admin()))
  with check ((select private.is_system_admin()));

-- 5. Promote target Auth account to System Admin (idempotent)
do $$
declare
  v_admin_email text := 'mutiesolomwi@gmail.com';
  v_user_id uuid;
  v_org_id uuid;
  v_full_name text;
begin
  select id, coalesce(nullif(btrim(raw_user_meta_data ->> 'full_name'), ''), 'System Admin')
  into v_user_id, v_full_name
  from auth.users
  where lower(email) = lower(btrim(v_admin_email))
  limit 1;

  if v_user_id is null then
    raise notice 'No auth.users row found for %. Create this user in Supabase Dashboard -> Authentication -> Users -> Add user, then re-run this script.', v_admin_email;
    return;
  end if;

  -- Pick existing approved organization, or create Eduquench Platform HQ
  select id into v_org_id
  from public.organizations
  where status = 'approved'
  order by created_at asc
  limit 1;

  if v_org_id is null then
    select id into v_org_id
    from public.organizations
    order by created_at asc
    limit 1;
  end if;

  if v_org_id is null then
    insert into public.organizations (
      name, county, short_code, short_code_type, status, brand_label
    )
    values (
      'Eduquench Platform HQ',
      'Nairobi',
      '000000',
      'Paybill',
      'approved',
      'Eduquench HQ'
    )
    returning id into v_org_id;
  end if;

  -- Keep the password created in Supabase Auth untouched; confirm email only if pending
  update auth.users
  set email_confirmed_at = coalesce(email_confirmed_at, now())
  where id = v_user_id;

  -- Upsert approved profile
  insert into public.profiles (id, full_name, email, approved)
  values (v_user_id, v_full_name, lower(btrim(v_admin_email)), true)
  on conflict (id) do update set
    email = excluded.email,
    approved = true;

  -- Assign authoritative system_admin role in public.memberships
  if not exists (
    select 1
    from public.memberships
    where org_id = v_org_id
      and user_id = v_user_id
      and role = 'system_admin'
  ) then
    insert into public.memberships (org_id, user_id, role)
    values (v_org_id, v_user_id, 'system_admin');
  end if;

  -- Set default active role & organization so login opens System Admin dashboard directly
  insert into public.user_preferences (user_id, active_org_id, active_role, updated_at)
  values (v_user_id, v_org_id, 'system_admin', now())
  on conflict (user_id) do update set
    active_org_id = excluded.active_org_id,
    active_role = 'system_admin',
    updated_at = now();

  raise notice 'System Admin configured successfully for % (user_id: %, org_id: %).', v_admin_email, v_user_id, v_org_id;
end $$;

-- 6. Reload PostgREST schema cache
notify pgrst, 'reload schema';

-- 7. Quick verification output
select
  u.email,
  p.full_name,
  p.approved,
  m.role,
  o.name as organization_name,
  o.status as organization_status
from public.memberships m
join auth.users u on u.id = m.user_id
left join public.profiles p on p.id = m.user_id
left join public.organizations o on o.id = m.org_id
where m.role = 'system_admin'
order by u.email;
