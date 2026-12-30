-- =============================================================================
-- Eduquench Migration: 20261231_fix_classes_and_teachers.sql
-- Purpose: Fix School Admin class creation & teacher registration saving.
-- Safe to re-run (fully idempotent). Run in Supabase Dashboard → SQL Editor.
-- =============================================================================

-- 1. Ensure missing columns exist on public.classes
alter table public.classes
  add column if not exists subject text not null default 'General',
  add column if not exists academic_level text not null default 'Grade 9',
  add column if not exists archived_at timestamptz,
  add column if not exists stream_label text;

-- Allow optional program_name
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'classes'
      and column_name = 'program_name'
      and is_nullable = 'NO'
  ) then
    alter table public.classes alter column program_name drop not null;
  end if;
end $$;

-- 2. Ensure teacher columns exist on public.profiles
alter table public.profiles
  add column if not exists teacher_login_code text,
  add column if not exists teacher_subject text,
  add column if not exists created_by_admin_id uuid references auth.users(id) on delete set null;

create unique index if not exists idx_profiles_teacher_login_code_unique
  on public.profiles (upper(teacher_login_code))
  where teacher_login_code is not null;

-- 3. Create public.class_staff join table (multi-teacher / assistant support)
create table if not exists public.class_staff (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  staff_role text not null default 'teacher' check (staff_role in ('teacher', 'assistant')),
  assigned_at timestamptz not null default now(),
  unique (class_id, user_id)
);

create index if not exists idx_class_staff_user on public.class_staff (user_id, class_id);
create index if not exists idx_class_staff_class on public.class_staff (class_id, org_id);
create index if not exists idx_classes_archived on public.classes (org_id, archived_at);

-- Backfill class_staff from existing classes.teacher_id / assistant_id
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

-- 4. Private RLS helper functions (ensure schema + functions exist)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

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
  ) or exists (
    select 1 from public.memberships
    where user_id = (select auth.uid())
      and role = 'system_admin'
  );
$$;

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

revoke all on function private.is_org_member(uuid) from public, anon;
revoke all on function private.is_system_admin() from public, anon;
revoke all on function private.is_org_admin(uuid) from public, anon;
revoke all on function private.is_class_staff(uuid) from public, anon;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.is_system_admin() to authenticated;
grant execute on function private.is_org_admin(uuid) to authenticated;
grant execute on function private.is_class_staff(uuid) to authenticated;

-- 5. Enable RLS & refresh policies on public.classes and public.class_staff
alter table public.classes enable row level security;
alter table public.class_staff enable row level security;

drop policy if exists "Org members can view classes" on public.classes;
drop policy if exists "members read org classes" on public.classes;
create policy "members read org classes"
  on public.classes for select
  to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(id))
    or (
      archived_at is null
      and (select private.is_org_member(org_id))
    )
  );

drop policy if exists "School admins and teachers can create classes" on public.classes;
drop policy if exists "school admins create classes" on public.classes;
create policy "school admins create classes"
  on public.classes for insert
  to authenticated
  with check (
    (select private.is_org_admin(org_id))
    or exists (
      select 1 from public.memberships m
      where m.org_id = org_id
        and m.user_id = (select auth.uid())
        and m.role = 'teacher'
    )
  );

drop policy if exists "Class staff and admins can update classes" on public.classes;
drop policy if exists "School admins and class staff can update classes" on public.classes;
drop policy if exists "admins or assigned teachers update classes" on public.classes;
create policy "admins or assigned teachers update classes"
  on public.classes for update
  to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(id))
  )
  with check (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(id))
  );

drop policy if exists "School admins can delete classes" on public.classes;
create policy "School admins can delete classes"
  on public.classes for delete
  to authenticated
  using ((select private.is_org_admin(org_id)));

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

drop policy if exists "school admins manage class staff" on public.class_staff;
drop policy if exists "org admins manage class staff" on public.class_staff;
drop policy if exists "org admins insert class staff" on public.class_staff;
drop policy if exists "org admins update class staff" on public.class_staff;
drop policy if exists "org admins delete class staff" on public.class_staff;
create policy "school admins manage class staff"
  on public.class_staff for all
  to authenticated
  using ((select private.is_org_admin(org_id)))
  with check ((select private.is_org_admin(org_id)));

-- 6. Grants (RLS policies strictly enforce org & role boundaries)
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on table public.classes to authenticated, service_role;
grant select, insert, update, delete on table public.class_staff to authenticated, service_role;
grant select, insert, update, delete on table public.profiles to service_role;
grant select, insert, update, delete on table public.memberships to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

-- 7. Reload PostgREST schema cache immediately
notify pgrst, 'reload schema';
