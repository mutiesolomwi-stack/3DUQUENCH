-- =============================================================================
-- Eduquench Migration: 20261231_fix_dashboard_visibility_rls.sql
-- Purpose: Ensure created teachers, classes, streams, and lessons display on
--          both School Admin and Teacher dashboards across reloads & devices.
-- Safe to re-run (fully idempotent). Run in Supabase Dashboard → SQL Editor.
-- =============================================================================

-- 1. Ensure private schema & RLS helper functions exist and are granted
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_system_admin()
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1 from public.memberships
    where user_id = (select auth.uid())
      and role = 'system_admin'
  );
$$;

create or replace function private.is_org_member(target_org uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1 from public.memberships
    where org_id = target_org
      and user_id = (select auth.uid())
  ) or (select private.is_system_admin());
$$;

create or replace function private.is_org_admin(target_org uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1 from public.memberships
    where org_id = target_org
      and user_id = (select auth.uid())
      and role in ('school_admin', 'system_admin')
  ) or (select private.is_system_admin());
$$;

create or replace function private.is_org_admin_or_teacher(target_org uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1 from public.memberships
    where org_id = target_org
      and user_id = (select auth.uid())
      and role in ('school_admin', 'teacher', 'assistant', 'system_admin')
  ) or (select private.is_system_admin());
$$;

create or replace function private.is_class_staff(target_class uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1 from public.class_staff cs
    where cs.class_id = target_class
      and cs.user_id = (select auth.uid())
  )
  or exists (
    select 1 from public.classes c
    where c.id = target_class
      and (c.teacher_id = (select auth.uid()) or c.assistant_id = (select auth.uid()))
  );
$$;

revoke all on function private.is_system_admin() from public, anon;
revoke all on function private.is_org_member(uuid) from public, anon;
revoke all on function private.is_org_admin(uuid) from public, anon;
revoke all on function private.is_org_admin_or_teacher(uuid) from public, anon;
revoke all on function private.is_class_staff(uuid) from public, anon;

grant execute on function private.is_system_admin() to authenticated;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.is_org_admin(uuid) to authenticated;
grant execute on function private.is_org_admin_or_teacher(uuid) to authenticated;
grant execute on function private.is_class_staff(uuid) to authenticated;

-- 2. Backfill class_staff for any classes missing join rows
insert into public.class_staff (org_id, class_id, user_id, staff_role)
select org_id, id, teacher_id, 'teacher'
from public.classes
where teacher_id is not null
on conflict (class_id, user_id) do nothing;

insert into public.class_staff (org_id, class_id, user_id, staff_role)
select org_id, id, assistant_id, 'assistant'
from public.classes
where assistant_id is not null
on conflict (class_id, user_id) do nothing;

-- 3. Enable RLS & refresh SELECT visibility policies
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.classes enable row level security;
alter table public.class_staff enable row level security;

-- 3.1 public.profiles: self, system_admin, created_by_admin_id, or staff in same org
drop policy if exists "Users can view their own profile" on public.profiles;
drop policy if exists "Staff can view org member profiles" on public.profiles;

create policy "Users can view their own profile"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()));

create policy "Staff can view org member profiles"
  on public.profiles for select
  to authenticated
  using (
    (select private.is_system_admin())
    or created_by_admin_id = (select auth.uid())
    or exists (
      select 1
      from public.memberships m
      where m.user_id = public.profiles.id
        and (select private.is_org_admin_or_teacher(m.org_id))
    )
  );

-- 3.2 public.memberships: self, same-org members, or system_admin
drop policy if exists "Users can see memberships of their organizations" on public.memberships;
drop policy if exists "Users can view memberships in their organizations" on public.memberships;
drop policy if exists "System admins can view all memberships" on public.memberships;

create policy "Users can see memberships of their organizations"
  on public.memberships for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_org_member(org_id))
    or (select private.is_system_admin())
  );

-- 3.3 public.classes: org admins, assigned teacher/assistant, class_staff, or active org members
drop policy if exists "Org members can view classes" on public.classes;
drop policy if exists "members read org classes" on public.classes;

create policy "members read org classes"
  on public.classes for select
  to authenticated
  using (
    (select private.is_org_admin(org_id))
    or teacher_id = (select auth.uid())
    or assistant_id = (select auth.uid())
    or (select private.is_class_staff(id))
    or (
      archived_at is null
      and (select private.is_org_member(org_id))
    )
  );

-- 3.4 public.class_staff: self, org admins, or org members
drop policy if exists "org members view class staff" on public.class_staff;
drop policy if exists "Org members can view class staff" on public.class_staff;
drop policy if exists "members read class staff" on public.class_staff;

create policy "members read class staff"
  on public.class_staff for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_org_admin(org_id))
    or (select private.is_org_member(org_id))
  );

-- 4. Explicit SELECT grants (RLS strictly enforces tenant & role boundaries)
grant usage on schema public to authenticated, service_role;
grant select on table public.profiles to authenticated;
grant select on table public.memberships to authenticated;
grant select on table public.classes to authenticated;
grant select on table public.class_staff to authenticated;
grant select, insert, update, delete on table public.profiles to service_role;
grant select, insert, update, delete on table public.memberships to service_role;
grant select, insert, update, delete on table public.classes to authenticated, service_role;
grant select, insert, update, delete on table public.class_staff to authenticated, service_role;

-- 5. Enable Supabase Realtime publication for live dashboard updates
do $$
declare
  v_table text;
  v_tables text[] := array['classes', 'class_staff', 'memberships', 'profiles'];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  foreach v_table in array v_tables loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = v_table
    ) then
      execute format('alter table public.%I replica identity full', v_table);
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end if;
  end loop;
end $$;

-- 6. Reload PostgREST schema cache immediately
notify pgrst, 'reload schema';
