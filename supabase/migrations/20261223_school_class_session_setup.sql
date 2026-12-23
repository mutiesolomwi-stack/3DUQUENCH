-- ============================================================================
-- Eduquench Migration: 20261223_school_class_session_setup.sql
-- Feature: School / Class / Session Setup (Admin & Teacher)
-- Safe to re-run (idempotent). Run in Supabase SQL Editor.
-- ============================================================================

-- 1. Organizations: optional logo_url for branding
alter table public.organizations
  add column if not exists logo_url text;

-- 2. Classes: subject, academic_level, and soft-archive timestamp
alter table public.classes
  add column if not exists subject text not null default 'General',
  add column if not exists academic_level text not null default 'Grade 9',
  add column if not exists archived_at timestamptz;

-- Allow null program_name when optional
alter table public.classes
  alter column program_name drop not null;

-- Backfill starter seed rows cleanly
update public.classes
set subject = 'Mathematics', academic_level = 'Grade 9'
where invite_code = 'SHA-M9E' and subject = 'General';

update public.classes
set subject = 'Chemistry', academic_level = 'Form 3'
where invite_code = 'SHA-C3B' and subject = 'General';

-- 3. Class Staff join table (supports assigning multiple teachers / assistants per class)
create table if not exists public.class_staff (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  staff_role text not null default 'teacher' check (staff_role in ('teacher', 'assistant')),
  assigned_at timestamptz not null default now(),
  unique (class_id, user_id)
);

create index if not exists idx_class_staff_user on public.class_staff (user_id, class_id);
create index if not exists idx_class_staff_class on public.class_staff (class_id, org_id);
create index if not exists idx_classes_archived on public.classes (org_id, archived_at);
create index if not exists idx_sessions_starts_at on public.sessions (class_id, starts_at);

-- Backfill class_staff from legacy teacher_id / assistant_id columns where present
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

-- 4. Private RBAC Helpers for School Admin / System Admin / Assigned Teacher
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

-- 5. Enable RLS on class_staff
alter table public.class_staff enable row level security;

-- Organizations policies: System Admin reads/writes all; School Admin updates own org
drop policy if exists "members read own organizations" on public.organizations;
create policy "members read own organizations"
  on public.organizations for select to authenticated
  using (
    (select private.is_org_member(id))
    or (select private.is_system_admin())
  );

drop policy if exists "school admins update own organization" on public.organizations;
create policy "school admins update own organization"
  on public.organizations for update to authenticated
  using ((select private.is_org_admin(id)))
  with check ((select private.is_org_admin(id)));

-- Atomic RPC: Only System Admin OR the very first user (when no orgs exist) can create a school.
-- Automatically grants the creator the school_admin role on the new organization.
create or replace function public.create_school_with_admin(
  p_name text,
  p_county text,
  p_short_code text,
  p_short_code_type text default 'Paybill',
  p_logo_url text default null,
  p_brand_label text default null
)
returns public.organizations
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_org_count int;
  v_org public.organizations;
begin
  if v_uid is null then
    raise exception 'Authentication required to create a school.';
  end if;

  select count(*) into v_org_count from public.organizations;
  if v_org_count > 0 and not private.is_system_admin() then
    raise exception 'Only a System Admin can create additional schools.';
  end if;

  if p_short_code_type not in ('Paybill', 'Till') then
    raise exception 'Invalid short_code_type. Must be Paybill or Till.';
  end if;

  insert into public.organizations (
    name,
    county,
    short_code,
    short_code_type,
    status,
    brand_label,
    logo_url
  )
  values (
    trim(p_name),
    trim(p_county),
    trim(p_short_code),
    p_short_code_type,
    case when private.is_system_admin() then 'approved' else 'pending' end,
    coalesce(nullif(trim(p_brand_label), ''), trim(p_name)),
    nullif(trim(coalesce(p_logo_url, '')), '')
  )
  returning * into v_org;

  insert into public.memberships (org_id, user_id, role)
  values (v_org.id, v_uid, 'school_admin')
  on conflict (org_id, user_id, role) do nothing;

  return v_org;
end;
$$;

revoke all on function public.create_school_with_admin(text, text, text, text, text, text) from public, anon;
grant execute on function public.create_school_with_admin(text, text, text, text, text, text) to authenticated;

-- Classes policies: School Admin full control inside org; Teacher reads/edits assigned classes
drop policy if exists "members read org classes" on public.classes;
create policy "members read org classes"
  on public.classes for select to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(id))
    or (
      archived_at is null
      and (select private.is_org_member(org_id))
    )
  );

drop policy if exists "school admins create classes" on public.classes;
create policy "school admins create classes"
  on public.classes for insert to authenticated
  with check ((select private.is_org_admin(org_id)));

drop policy if exists "admins or assigned teachers update classes" on public.classes;
create policy "admins or assigned teachers update classes"
  on public.classes for update to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(id))
  )
  with check (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(id))
  );

-- Class Staff policies
drop policy if exists "members read class staff" on public.class_staff;
create policy "members read class staff"
  on public.class_staff for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_org_admin(org_id))
    or (select private.is_org_member(org_id))
  );

drop policy if exists "school admins manage class staff" on public.class_staff;
create policy "school admins manage class staff"
  on public.class_staff for all to authenticated
  using ((select private.is_org_admin(org_id)))
  with check ((select private.is_org_admin(org_id)));

-- Sessions policies: School Admin full control in org; Assigned Teacher manages own class sessions
drop policy if exists "members read org sessions" on public.sessions;
create policy "members read org sessions"
  on public.sessions for select to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
    or (select private.is_org_member(org_id))
  );

drop policy if exists "staff create class sessions" on public.sessions;
create policy "staff create class sessions"
  on public.sessions for insert to authenticated
  with check (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

drop policy if exists "staff update class sessions" on public.sessions;
create policy "staff update class sessions"
  on public.sessions for update to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  )
  with check (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

-- Note: Students and Parents have NO insert/update/delete policies on organizations,
-- classes, class_staff, or sessions, so RLS denies all write attempts automatically.
