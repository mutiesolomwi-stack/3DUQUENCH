-- =====================================================================
-- Eduquench — Private Schema RLS Helper Functions
-- Run in Supabase Dashboard → SQL Editor BEFORE the table/policy migrations.
--
-- Note: `public.enrollments` uses `student_id` (not `user_id`), so
-- `private.is_class_member` is aligned to `student_id` below.
-- =====================================================================

create schema if not exists private;

grant usage on schema private to authenticated;

-- Check if the current user belongs to an organization
create or replace function private.is_org_member(check_org_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.memberships
    where user_id = (select auth.uid())
      and org_id = check_org_id
  );
$$;

-- Check if user has a specific role in an organization
create or replace function private.has_role(check_org_id uuid, allowed_roles text[])
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.memberships
    where user_id = (select auth.uid())
      and org_id = check_org_id
      and role = any(allowed_roles)
  );
$$;

-- Convenience wrappers used by Eduquench RLS policies
create or replace function private.is_org_admin(check_org_id uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select private.has_role(check_org_id, array['school_admin', 'system_admin'])
    or exists (
      select 1 from public.memberships
      where user_id = (select auth.uid())
        and role = 'system_admin'
    );
$$;

create or replace function private.is_org_admin_or_teacher(check_org_id uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select private.has_role(check_org_id, array['school_admin', 'system_admin', 'teacher', 'assistant'])
    or exists (
      select 1 from public.memberships
      where user_id = (select auth.uid())
        and role = 'system_admin'
    );
$$;

-- Check if user is a teacher, assistant, or admin of a specific class
create or replace function private.is_class_staff(check_class_id uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1
    from public.classes c
    where c.id = check_class_id
      and (
        c.teacher_id = (select auth.uid())
        or private.is_org_admin(c.org_id)
        or exists (
          select 1
          from public.class_staff cs
          join public.memberships m on m.org_id = c.org_id
          where cs.class_id = check_class_id
            and cs.user_id = (select auth.uid())
            and m.user_id = (select auth.uid())
        )
      )
  );
$$;

-- Check if user is enrolled in a class (uses student_id per public.enrollments schema)
create or replace function private.is_class_member(check_class_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.enrollments
    where class_id = check_class_id
      and student_id = (select auth.uid())
      and status = 'approved'
  );
$$;

revoke all on all functions in schema private from public, anon;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.has_role(uuid, text[]) to authenticated;
grant execute on function private.is_org_admin(uuid) to authenticated;
grant execute on function private.is_org_admin_or_teacher(uuid) to authenticated;
grant execute on function private.is_class_staff(uuid) to authenticated;
grant execute on function private.is_class_member(uuid) to authenticated;
