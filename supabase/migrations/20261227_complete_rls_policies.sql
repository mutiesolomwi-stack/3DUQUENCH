-- =====================================================================
-- Eduquench — Complete Row Level Security (RLS) Policy Pack
-- File: supabase/migrations/20261227_complete_rls_policies.sql
--
-- Single, clean, idempotent SQL file covering all main Eduquench tables.
-- Paste and run once in: Supabase Dashboard -> SQL Editor.
-- Safe to re-run (uses `create or replace`, `drop policy if exists`,
-- and `to_regclass(...) is not null` guards for optional/varied tables).
--
-- Schema alignment notes (verified against Eduquench migrations):
--   • `enrollments`, `attendance_records`, `attendance_events`,
--     `challenge_responses`, `overrides`, and `payments` use `student_id`.
--   • `memberships`, `class_staff`, `devices`, `device_change_requests`,
--     `notifications`, `notification_preferences`, and `user_preferences`
--     use `user_id`.
--   • `report_exports` uses `generated_by`.
--   • `audit_log` is handled for both `private.audit_log` (current) and
--     `public.audit_log` (legacy/alternate setups).
--   • No `guardian_student_links` table exists yet; a ready-to-enable
--     parent read-only policy template is included at the bottom.
-- =====================================================================

-- =====================================================================
-- SECTION 1: Private Schema & Security-Definer RBAC Helper Functions
-- =====================================================================

create schema if not exists private;

grant usage on schema private to authenticated;

-- 1.1 Check if current user is a global System Admin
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

-- 1.2 Check if current user belongs to an organization
--     (Uses DO block + proargnames to preserve existing parameter name if already created)
do $$
declare
  v_arg text;
begin
  select p.proargnames[1]
    into v_arg
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = 'is_org_member'
    and pg_get_function_identity_arguments(p.oid) like '%uuid'
  limit 1;

  v_arg := coalesce(nullif(v_arg, ''), 'check_org_id');

  execute format($f$
    create or replace function private.is_org_member(%I uuid)
    returns boolean
    language sql
    security definer
    set search_path = public
    stable
    as $body$
      select exists (
        select 1
        from public.memberships
        where user_id = (select auth.uid())
          and org_id = %I
      );
    $body$;
  $f$, v_arg, v_arg);
end;
$$;

-- 1.3 Check if current user has one of the allowed roles in an organization
do $$
declare
  v_org_arg text;
  v_roles_arg text;
begin
  select p.proargnames[1], p.proargnames[2]
    into v_org_arg, v_roles_arg
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = 'has_role'
  limit 1;

  v_org_arg := coalesce(nullif(v_org_arg, ''), 'check_org_id');
  v_roles_arg := coalesce(nullif(v_roles_arg, ''), 'allowed_roles');

  execute format($f$
    create or replace function private.has_role(%I uuid, %I text[])
    returns boolean
    language sql
    security definer
    set search_path = public
    stable
    as $body$
      select exists (
        select 1
        from public.memberships
        where user_id = (select auth.uid())
          and org_id = %I
          and role = any(%I)
      );
    $body$;
  $f$, v_org_arg, v_roles_arg, v_org_arg, v_roles_arg);
end;
$$;

-- 1.4 Check if current user is a School Admin of org or global System Admin
do $$
declare
  v_arg text;
begin
  select p.proargnames[1]
    into v_arg
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = 'is_org_admin'
    and pg_get_function_identity_arguments(p.oid) like '%uuid'
  limit 1;

  v_arg := coalesce(nullif(v_arg, ''), 'check_org_id');

  execute format($f$
    create or replace function private.is_org_admin(%I uuid)
    returns boolean
    language sql
    security definer
    set search_path = public, private
    stable
    as $body$
      select private.has_role(%I, array['school_admin', 'system_admin'])
        or private.is_system_admin();
    $body$;
  $f$, v_arg, v_arg);
end;
$$;

-- 1.5 Check if current user is Admin, Teacher, or Assistant in org (or System Admin)
do $$
declare
  v_arg text;
begin
  select p.proargnames[1]
    into v_arg
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = 'is_org_admin_or_teacher'
    and pg_get_function_identity_arguments(p.oid) like '%uuid'
  limit 1;

  v_arg := coalesce(nullif(v_arg, ''), 'check_org_id');

  execute format($f$
    create or replace function private.is_org_admin_or_teacher(%I uuid)
    returns boolean
    language sql
    security definer
    set search_path = public, private
    stable
    as $body$
      select private.has_role(%I, array['school_admin', 'system_admin', 'teacher', 'assistant'])
        or private.is_system_admin();
    $body$;
  $f$, v_arg, v_arg);
end;
$$;

-- 1.6 Check if current user is assigned staff or org/system admin of a class
do $$
declare
  v_arg text;
begin
  select p.proargnames[1]
    into v_arg
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = 'is_class_staff'
    and pg_get_function_identity_arguments(p.oid) like '%uuid'
  limit 1;

  v_arg := coalesce(nullif(v_arg, ''), 'check_class_id');

  execute format($f$
    create or replace function private.is_class_staff(%I uuid)
    returns boolean
    language sql
    security definer
    set search_path = public, private
    stable
    as $body$
      select exists (
        select 1
        from public.classes c
        where c.id = %I
          and (
            c.teacher_id = (select auth.uid())
            or private.is_org_admin(c.org_id)
            or exists (
              select 1
              from public.class_staff cs
              join public.memberships m
                on m.org_id = c.org_id
               and m.user_id = (select auth.uid())
              where cs.class_id = %I
                and cs.user_id = (select auth.uid())
            )
          )
      );
    $body$;
  $f$, v_arg, v_arg, v_arg);
end;
$$;

-- 1.7 Check if current user is an approved enrolled student in a class
--     (Uses `student_id` per public.enrollments schema)
do $$
declare
  v_arg text;
begin
  select p.proargnames[1]
    into v_arg
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private'
    and p.proname = 'is_class_member'
    and pg_get_function_identity_arguments(p.oid) like '%uuid'
  limit 1;

  v_arg := coalesce(nullif(v_arg, ''), 'check_class_id');

  execute format($f$
    create or replace function private.is_class_member(%I uuid)
    returns boolean
    language sql
    security definer
    set search_path = public
    stable
    as $body$
      select exists (
        select 1
        from public.enrollments
        where class_id = %I
          and student_id = (select auth.uid())
          and status = 'approved'
      );
    $body$;
  $f$, v_arg, v_arg);
end;
$$;

-- Lock down execute privileges on helper functions
revoke all on function private.is_system_admin() from public, anon;
revoke all on function private.is_org_member(uuid) from public, anon;
revoke all on function private.has_role(uuid, text[]) from public, anon;
revoke all on function private.is_org_admin(uuid) from public, anon;
revoke all on function private.is_org_admin_or_teacher(uuid) from public, anon;
revoke all on function private.is_class_staff(uuid) from public, anon;
revoke all on function private.is_class_member(uuid) from public, anon;

grant execute on function private.is_system_admin() to authenticated;
grant execute on function private.is_org_member(uuid) to authenticated;
grant execute on function private.has_role(uuid, text[]) to authenticated;
grant execute on function private.is_org_admin(uuid) to authenticated;
grant execute on function private.is_org_admin_or_teacher(uuid) to authenticated;
grant execute on function private.is_class_staff(uuid) to authenticated;
grant execute on function private.is_class_member(uuid) to authenticated;

-- =====================================================================
-- SECTION 2: Enable RLS on Every Eduquench Table (Safe / Idempotent)
-- =====================================================================

do $$
declare
  v_table text;
  v_tables text[] := array[
    'public.organizations',
    'public.profiles',
    'public.memberships',
    'public.user_preferences',
    'public.classes',
    'public.class_staff',
    'public.sessions',
    'public.enrollments',
    'public.invitation_links',
    'public.devices',
    'public.device_change_requests',
    'public.attendance_windows',
    'public.attendance_records',
    'public.attendance_events',
    'public.challenges',
    'public.challenge_responses',
    'public.overrides',
    'public.payments',
    'public.payment_intents',
    'public.entitlements',
    'public.access_credentials',
    'public.notifications',
    'public.notification_preferences',
    'public.notification_templates',
    'public.notification_delivery_logs',
    'public.notification_schedules',
    'public.report_exports',
    'public.audit_log',
    'private.audit_log',
    'private.session_secrets'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass(v_table) is not null then
      execute format('alter table %s enable row level security', v_table);
      raise notice 'RLS enabled on %', v_table;
    else
      raise notice 'Skipped % (table not found)', v_table;
    end if;
  end loop;
end;
$$;

-- =====================================================================
-- SECTION 3: Organizations, Profiles, Memberships & Preferences
-- =====================================================================

-- 3.1 public.organizations
drop policy if exists "members read own organizations" on public.organizations;
drop policy if exists "Members can view their organization" on public.organizations;
drop policy if exists "school admins update own organization" on public.organizations;
drop policy if exists "system admins manage organizations" on public.organizations;
drop policy if exists "system admins insert organizations" on public.organizations;
drop policy if exists "system admins delete organizations" on public.organizations;

create policy "members read own organizations"
  on public.organizations for select
  to authenticated
  using (
    (select private.is_org_member(id))
    or (select private.is_system_admin())
  );

create policy "school admins update own organization"
  on public.organizations for update
  to authenticated
  using ((select private.is_org_admin(id)))
  with check ((select private.is_org_admin(id)));

create policy "system admins insert organizations"
  on public.organizations for insert
  to authenticated
  with check ((select private.is_system_admin()));

create policy "system admins delete organizations"
  on public.organizations for delete
  to authenticated
  using ((select private.is_system_admin()));

-- 3.2 public.profiles
drop policy if exists "Users can view their own profile" on public.profiles;
drop policy if exists "Users can update their own profile" on public.profiles;
drop policy if exists "Users can insert their own profile" on public.profiles;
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
    or exists (
      select 1
      from public.memberships m
      where m.user_id = public.profiles.id
        and (select private.is_org_admin_or_teacher(m.org_id))
    )
  );

create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (id = (select auth.uid()));

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 3.3 public.memberships (read-only for clients; writes via RPC / service_role only)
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

-- Prevent direct client role self-assignment or privilege escalation
revoke insert, update, delete, truncate on public.memberships from public, anon, authenticated;

-- 3.4 public.user_preferences
do $$
begin
  if to_regclass('public.user_preferences') is not null then
    execute 'drop policy if exists "users read own preferences" on public.user_preferences';
    execute 'drop policy if exists "users insert own preferences" on public.user_preferences';
    execute 'drop policy if exists "users update own preferences" on public.user_preferences';

    execute $p$
      create policy "users read own preferences"
        on public.user_preferences for select
        to authenticated
        using (user_id = (select auth.uid()));
    $p$;

    execute $p$
      create policy "users insert own preferences"
        on public.user_preferences for insert
        to authenticated
        with check (user_id = (select auth.uid()));
    $p$;

    execute $p$
      create policy "users update own preferences"
        on public.user_preferences for update
        to authenticated
        using (user_id = (select auth.uid()))
        with check (user_id = (select auth.uid()));
    $p$;
  end if;
end;
$$;

-- =====================================================================
-- SECTION 4: Classes, Class Staff, Sessions, Enrollments & Invitations
-- =====================================================================

-- 4.1 public.classes
drop policy if exists "Org members can view classes" on public.classes;
drop policy if exists "School admins and teachers can create classes" on public.classes;
drop policy if exists "Class staff and admins can update classes" on public.classes;
drop policy if exists "School admins and class staff can update classes" on public.classes;
drop policy if exists "School admins can delete classes" on public.classes;

create policy "Org members can view classes"
  on public.classes for select
  to authenticated
  using (
    (select private.is_org_member(org_id))
    or (select private.is_system_admin())
  );

create policy "School admins and teachers can create classes"
  on public.classes for insert
  to authenticated
  with check (
    (select private.has_role(org_id, array['school_admin', 'system_admin', 'teacher']))
    or (select private.is_system_admin())
  );

create policy "Class staff and admins can update classes"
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

create policy "School admins can delete classes"
  on public.classes for delete
  to authenticated
  using ((select private.is_org_admin(org_id)));

-- 4.2 public.class_staff
do $$
begin
  if to_regclass('public.class_staff') is not null then
    execute 'drop policy if exists "org members view class staff" on public.class_staff';
    execute 'drop policy if exists "Org members can view class staff" on public.class_staff';
    execute 'drop policy if exists "org admins manage class staff" on public.class_staff';
    execute 'drop policy if exists "org admins insert class staff" on public.class_staff';
    execute 'drop policy if exists "org admins update class staff" on public.class_staff';
    execute 'drop policy if exists "org admins delete class staff" on public.class_staff';

    execute $p$
      create policy "org members view class staff"
        on public.class_staff for select
        to authenticated
        using (
          user_id = (select auth.uid())
          or (select private.is_org_member(org_id))
          or (select private.is_system_admin())
        );
    $p$;

    execute $p$
      create policy "org admins insert class staff"
        on public.class_staff for insert
        to authenticated
        with check ((select private.is_org_admin(org_id)));
    $p$;

    execute $p$
      create policy "org admins update class staff"
        on public.class_staff for update
        to authenticated
        using ((select private.is_org_admin(org_id)))
        with check ((select private.is_org_admin(org_id)));
    $p$;

    execute $p$
      create policy "org admins delete class staff"
        on public.class_staff for delete
        to authenticated
        using ((select private.is_org_admin(org_id)));
    $p$;
  end if;
end;
$$;

-- 4.3 public.sessions (never expose session_secret column to clients)
do $$
begin
  if to_regclass('public.sessions') is not null then
    execute 'drop policy if exists "org members read sessions" on public.sessions';
    execute 'drop policy if exists "Class members and staff can view sessions" on public.sessions';
    execute 'drop policy if exists "Teachers and school admins can manage sessions" on public.sessions';
    execute 'drop policy if exists "staff create class sessions" on public.sessions';
    execute 'drop policy if exists "staff update class sessions" on public.sessions';
    execute 'drop policy if exists "admins delete class sessions" on public.sessions';

    execute $p$
      create policy "Class members and staff can view sessions"
        on public.sessions for select
        to authenticated
        using (
          (select private.is_class_member(class_id))
          or (select private.is_class_staff(class_id))
          or (select private.is_org_admin(org_id))
          or (select private.is_system_admin())
        );
    $p$;

    execute $p$
      create policy "staff create class sessions"
        on public.sessions for insert
        to authenticated
        with check (
          (select private.is_org_admin(org_id))
          or (select private.is_class_staff(class_id))
        );
    $p$;

    execute $p$
      create policy "staff update class sessions"
        on public.sessions for update
        to authenticated
        using (
          (select private.is_org_admin(org_id))
          or (select private.is_class_staff(class_id))
        )
        with check (
          (select private.is_org_admin(org_id))
          or (select private.is_class_staff(class_id))
        );
    $p$;

    execute $p$
      create policy "admins delete class sessions"
        on public.sessions for delete
        to authenticated
        using ((select private.is_org_admin(org_id)));
    $p$;

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'sessions'
        and column_name = 'session_secret'
    ) then
      execute 'revoke select (session_secret) on public.sessions from public, anon, authenticated';
    end if;
  end if;
end;
$$;

-- 4.4 private.session_secrets (never accessible to clients)
do $$
begin
  if to_regclass('private.session_secrets') is not null then
    execute 'revoke all on private.session_secrets from public, anon, authenticated';
  end if;
end;
$$;

-- 4.5 public.enrollments (uses `student_id`; students/anon cannot self-approve)
drop policy if exists "students read own enrollments or staff read org" on public.enrollments;
drop policy if exists "Students can view their own enrollments" on public.enrollments;
drop policy if exists "Teachers and school admins can view class enrollments" on public.enrollments;
drop policy if exists "Students can request enrollment" on public.enrollments;
drop policy if exists "Teachers and school admins can update enrollments" on public.enrollments;
drop policy if exists "staff update class enrollments" on public.enrollments;
drop policy if exists "org admins delete enrollments" on public.enrollments;

create policy "students read own enrollments or staff read org"
  on public.enrollments for select
  to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

create policy "staff update class enrollments"
  on public.enrollments for update
  to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  )
  with check (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

create policy "org admins delete enrollments"
  on public.enrollments for delete
  to authenticated
  using ((select private.is_org_admin(org_id)));

-- Direct inserts go through security-definer invitation/enrollment RPCs
revoke insert on public.enrollments from public, anon, authenticated;

-- 4.6 public.invitation_links (hash-only tokens, staff-only)
do $$
begin
  if to_regclass('public.invitation_links') is not null then
    execute 'drop policy if exists "staff read class invitation links" on public.invitation_links';
    execute 'drop policy if exists "staff create class invitation links" on public.invitation_links';
    execute 'drop policy if exists "staff update class invitation links" on public.invitation_links';

    execute $p$
      create policy "staff read class invitation links"
        on public.invitation_links for select
        to authenticated
        using (
          (select private.is_org_admin(org_id))
          or (select private.is_class_staff(class_id))
        );
    $p$;

    execute $p$
      create policy "staff create class invitation links"
        on public.invitation_links for insert
        to authenticated
        with check (
          (select private.is_org_admin(org_id))
          or (select private.is_class_staff(class_id))
        );
    $p$;

    execute $p$
      create policy "staff update class invitation links"
        on public.invitation_links for update
        to authenticated
        using (
          (select private.is_org_admin(org_id))
          or (select private.is_class_staff(class_id))
        )
        with check (
          (select private.is_org_admin(org_id))
          or (select private.is_class_staff(class_id))
        );
    $p$;

    -- Revoke via revoked_at rather than deleting history
    execute 'revoke delete, truncate on public.invitation_links from public, anon, authenticated';
  end if;
end;
$$;

-- =====================================================================
-- SECTION 5: Devices & Device Change Requests
-- =====================================================================

-- 5.1 public.devices (read-only for clients; token hashes NEVER exposed)
do $$
begin
  if to_regclass('public.devices') is not null then
    execute 'drop policy if exists "students read own devices or staff read org devices" on public.devices';
    execute 'drop policy if exists "Users can view their own devices" on public.devices';
    execute 'drop policy if exists "Users can insert their own devices" on public.devices';
    execute 'drop policy if exists "Teachers and school admins can view devices of their students" on public.devices';

    execute $p$
      create policy "students read own devices or staff read org devices"
        on public.devices for select
        to authenticated
        using (
          user_id = (select auth.uid())
          or (select private.is_org_admin_or_teacher(org_id))
        );
    $p$;

    execute 'revoke insert, update, delete, truncate on public.devices from public, anon, authenticated';

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'devices'
        and column_name = 'device_token_hash'
    ) then
      execute 'revoke select (device_token_hash) on public.devices from public, anon, authenticated';
    end if;
  end if;
end;
$$;

-- 5.2 public.device_change_requests
--     • Students submit only pending requests for themselves in their own org.
--     • Teachers, School Admins & System Admins review/update; Assistants are read-only.
--     • `requested_device_token_hash` is never readable by clients.
do $$
begin
  if to_regclass('public.device_change_requests') is not null then
    execute 'drop policy if exists "students read own device requests or staff read org requests" on public.device_change_requests';
    execute 'drop policy if exists "Students can create their own device requests" on public.device_change_requests';
    execute 'drop policy if exists "Students can create their own device change requests" on public.device_change_requests';
    execute 'drop policy if exists "Students can view their own device requests" on public.device_change_requests';
    execute 'drop policy if exists "Students can view their own device change requests" on public.device_change_requests';
    execute 'drop policy if exists "Teachers and school admins can view device requests in their school" on public.device_change_requests';
    execute 'drop policy if exists "Teachers and school admins can view device change requests" on public.device_change_requests';
    execute 'drop policy if exists "Teachers and school admins can update device requests" on public.device_change_requests';
    execute 'drop policy if exists "Teachers and school admins can update device change requests" on public.device_change_requests';
    execute 'drop policy if exists "device_change_requests_select" on public.device_change_requests';
    execute 'drop policy if exists "device_change_requests_insert_own" on public.device_change_requests';
    execute 'drop policy if exists "device_change_requests_update_staff" on public.device_change_requests';

    execute $p$
      create policy "Students can view their own device requests"
        on public.device_change_requests for select
        to authenticated
        using (user_id = (select auth.uid()));
    $p$;

    execute $p$
      create policy "Teachers and school admins can view device requests in their school"
        on public.device_change_requests for select
        to authenticated
        using ((select private.is_org_admin_or_teacher(org_id)));
    $p$;

    execute $p$
      create policy "Students can create their own device requests"
        on public.device_change_requests for insert
        to authenticated
        with check (
          user_id = (select auth.uid())
          and (select private.is_org_member(org_id))
          and status = 'pending'
          and reviewed_by is null
          and reviewed_at is null
        );
    $p$;

    execute $p$
      create policy "Teachers and school admins can update device requests"
        on public.device_change_requests for update
        to authenticated
        using (
          (select private.has_role(org_id, array['school_admin', 'system_admin', 'teacher']))
          or (select private.is_system_admin())
        )
        with check (
          (
            (select private.has_role(org_id, array['school_admin', 'system_admin', 'teacher']))
            or (select private.is_system_admin())
          )
          and status in ('pending', 'approved', 'rejected')
        );
    $p$;

    execute 'revoke all on public.device_change_requests from anon';
    execute 'revoke select, insert, update, delete, truncate on public.device_change_requests from public, authenticated';
    execute 'grant select (id, org_id, user_id, device_name, user_agent, reason, status, previous_device_id, requested_at, reviewed_by, reviewed_at, review_note) on public.device_change_requests to authenticated';
    execute 'grant insert (org_id, user_id, requested_device_token_hash, device_name, user_agent, reason, status, previous_device_id) on public.device_change_requests to authenticated';
    execute 'grant update (status, reviewed_by, reviewed_at, review_note) on public.device_change_requests to authenticated';
  end if;
end;
$$;

-- =====================================================================
-- SECTION 6: Attendance, Challenges, Events & Immutable Overrides
-- =====================================================================

-- 6.1 public.attendance_windows (writes via RPC only)
do $$
begin
  if to_regclass('public.attendance_windows') is not null then
    execute 'drop policy if exists "org members read attendance windows" on public.attendance_windows';

    execute $p$
      create policy "org members read attendance windows"
        on public.attendance_windows for select
        to authenticated
        using (
          (select private.is_org_member(org_id))
          or (select private.is_system_admin())
        );
    $p$;

    execute 'revoke insert, update, delete, truncate on public.attendance_windows from public, anon, authenticated';
  end if;
end;
$$;

-- 6.2 public.challenges (correct_answer column revoked; writes via RPC only)
do $$
begin
  if to_regclass('public.challenges') is not null then
    execute 'drop policy if exists "org members read challenges" on public.challenges';

    execute $p$
      create policy "org members read challenges"
        on public.challenges for select
        to authenticated
        using (
          (select private.is_org_member(org_id))
          or (select private.is_system_admin())
        );
    $p$;

    execute 'revoke insert, update, delete, truncate on public.challenges from public, anon, authenticated';

    if exists (
      select 1 from information_schema.columns
      where table_schema = 'public'
        and table_name = 'challenges'
        and column_name = 'correct_answer'
    ) then
      execute 'revoke select (correct_answer) on public.challenges from public, anon, authenticated';
    end if;
  end if;
end;
$$;

-- 6.3 public.challenge_responses (uses `student_id`; writes via RPC only)
do $$
begin
  if to_regclass('public.challenge_responses') is not null then
    execute 'drop policy if exists "students read own challenge responses or staff" on public.challenge_responses';

    execute $p$
      create policy "students read own challenge responses or staff"
        on public.challenge_responses for select
        to authenticated
        using (
          student_id = (select auth.uid())
          or (select private.is_org_admin_or_teacher(org_id))
        );
    $p$;

    execute 'revoke insert, update, delete, truncate on public.challenge_responses from public, anon, authenticated';
  end if;
end;
$$;

-- 6.4 public.attendance_records (uses `student_id`; read-only for clients)
drop policy if exists "students read own attendance or staff read class attendance" on public.attendance_records;
drop policy if exists "Students can view their own attendance" on public.attendance_records;
drop policy if exists "Students can view their own attendance records" on public.attendance_records;
drop policy if exists "Teachers can view attendance of their classes" on public.attendance_records;
drop policy if exists "Teachers and school admins can view attendance records" on public.attendance_records;
drop policy if exists "Admins can view org attendance" on public.attendance_records;

create policy "Students can view their own attendance"
  on public.attendance_records for select
  to authenticated
  using (student_id = (select auth.uid()));

create policy "Teachers can view attendance of their classes"
  on public.attendance_records for select
  to authenticated
  using ((select private.is_class_staff(class_id)));

create policy "Admins can view org attendance"
  on public.attendance_records for select
  to authenticated
  using ((select private.is_org_admin(org_id)));

revoke insert, update, delete, truncate on public.attendance_records from public, anon, authenticated;

-- 6.5 public.attendance_events (append-only evidence; read-only for clients)
do $$
begin
  if to_regclass('public.attendance_events') is not null then
    execute 'drop policy if exists "students read own events or staff read org events" on public.attendance_events';
    execute 'drop policy if exists "Students can view their own attendance events" on public.attendance_events';
    execute 'drop policy if exists "Class staff and admins can view attendance events" on public.attendance_events';
    execute 'drop policy if exists "Teachers and school admins can view attendance events" on public.attendance_events';

    execute $p$
      create policy "Students can view their own attendance events"
        on public.attendance_events for select
        to authenticated
        using (student_id = (select auth.uid()));
    $p$;

    execute $p$
      create policy "Class staff and admins can view attendance events"
        on public.attendance_events for select
        to authenticated
        using (
          (select private.is_class_staff(class_id))
          or (select private.is_org_admin(org_id))
        );
    $p$;

    execute 'revoke insert, update, delete, truncate on public.attendance_events from public, anon, authenticated';
  end if;
end;
$$;

-- 6.6 public.overrides (append-only transparency layer; writes via RPC only)
do $$
begin
  if to_regclass('public.overrides') is not null then
    execute 'drop policy if exists "students read own overrides or staff read org overrides" on public.overrides';
    execute 'drop policy if exists "Teachers and school admins can manage overrides" on public.overrides';

    execute $p$
      create policy "students read own overrides or staff read org overrides"
        on public.overrides for select
        to authenticated
        using (
          student_id = (select auth.uid())
          or (select private.is_class_staff(class_id))
          or (select private.is_org_admin(org_id))
        );
    $p$;

    execute 'revoke insert, update, delete, truncate on public.overrides from public, anon, authenticated';
    execute 'revoke update, delete, truncate on public.overrides from service_role';
  end if;
end;
$$;

-- =====================================================================
-- SECTION 7: Payments, Payment Intents, Entitlements & Access Credentials
-- =====================================================================

-- 7.1 public.payments (Daraja-verified, server-written only)
--     Note: Staff/teacher SELECT matches Eduquench's live app refund review
--     flow; restrict to private.is_org_admin(org_id) if only admins/bursars
--     should view payments.
do $$
begin
  if to_regclass('public.payments') is not null then
    execute 'drop policy if exists "Students can view their own payments" on public.payments';
    execute 'drop policy if exists "Users can view their own payments" on public.payments';
    execute 'drop policy if exists "Staff and admins can view org payments" on public.payments';
    execute 'drop policy if exists "School admins can view payments in their organization" on public.payments';

    execute $p$
      create policy "Students can view their own payments"
        on public.payments for select
        to authenticated
        using (student_id = (select auth.uid()));
    $p$;

    execute $p$
      create policy "Staff and admins can view org payments"
        on public.payments for select
        to authenticated
        using ((select private.is_org_admin_or_teacher(org_id)));
    $p$;

    execute 'revoke insert, update, delete, truncate on public.payments from public, anon, authenticated';
  else
    raise notice 'Skipped public.payments policies (table not found yet)';
  end if;
end;
$$;

-- 7.2 public.payment_intents (planned architecture table; server-written only)
do $$
declare
  v_owner_col text;
begin
  if to_regclass('public.payment_intents') is not null then
    select column_name into v_owner_col
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'payment_intents'
      and column_name in ('student_id', 'user_id')
    order by case column_name when 'student_id' then 1 else 2 end
    limit 1;

    execute 'drop policy if exists "Users can view their own payment intents" on public.payment_intents';
    execute 'drop policy if exists "School admins can view org payment intents" on public.payment_intents';

    if v_owner_col is not null then
      execute format($p$
        create policy "Users can view their own payment intents"
          on public.payment_intents for select
          to authenticated
          using (%I = (select auth.uid()));
      $p$, v_owner_col);
    end if;

    execute $p$
      create policy "School admins can view org payment intents"
        on public.payment_intents for select
        to authenticated
        using ((select private.is_org_admin(org_id)));
    $p$;

    execute 'revoke insert, update, delete, truncate on public.payment_intents from public, anon, authenticated';
  else
    raise notice 'Skipped public.payment_intents policies (table not found yet)';
  end if;
end;
$$;

-- 7.3 public.entitlements (planned architecture table; server-written only)
do $$
declare
  v_owner_col text;
begin
  if to_regclass('public.entitlements') is not null then
    select column_name into v_owner_col
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'entitlements'
      and column_name in ('student_id', 'user_id')
    order by case column_name when 'student_id' then 1 else 2 end
    limit 1;

    execute 'drop policy if exists "Users can view their own entitlements" on public.entitlements';
    execute 'drop policy if exists "School staff can view entitlements" on public.entitlements';

    if v_owner_col is not null then
      execute format($p$
        create policy "Users can view their own entitlements"
          on public.entitlements for select
          to authenticated
          using (%I = (select auth.uid()));
      $p$, v_owner_col);
    end if;

    execute $p$
      create policy "School staff can view entitlements"
        on public.entitlements for select
        to authenticated
        using ((select private.is_org_admin_or_teacher(org_id)));
    $p$;

    execute 'revoke insert, update, delete, truncate on public.entitlements from public, anon, authenticated';
  else
    raise notice 'Skipped public.entitlements policies (table not found yet)';
  end if;
end;
$$;

-- 7.4 public.access_credentials (planned architecture table; strictly server-only)
do $$
begin
  if to_regclass('public.access_credentials') is not null then
    execute 'revoke all on public.access_credentials from public, anon, authenticated';
  else
    raise notice 'Skipped public.access_credentials (table not found yet)';
  end if;
end;
$$;

-- =====================================================================
-- SECTION 8: Notifications & Preferences
-- =====================================================================

-- 8.1 public.notifications (strict owner-only reads; read-state updates only)
do $$
begin
  if to_regclass('public.notifications') is not null then
    execute 'drop policy if exists "users read own notifications" on public.notifications';
    execute 'drop policy if exists "Users can view their own notifications" on public.notifications';
    execute 'drop policy if exists "users mark own notifications read" on public.notifications';
    execute 'drop policy if exists "Users can update their own notifications" on public.notifications';

    execute $p$
      create policy "users read own notifications"
        on public.notifications for select
        to authenticated
        using (user_id = (select auth.uid()));
    $p$;

    execute $p$
      create policy "users mark own notifications read"
        on public.notifications for update
        to authenticated
        using (user_id = (select auth.uid()))
        with check (user_id = (select auth.uid()));
    $p$;

    execute 'revoke insert, update, delete, truncate on public.notifications from public, anon, authenticated';
    execute 'grant update (is_read, read_at) on public.notifications to authenticated';
  end if;
end;
$$;

-- 8.2 public.notification_preferences
do $$
begin
  if to_regclass('public.notification_preferences') is not null then
    execute 'drop policy if exists "users manage own notification preferences" on public.notification_preferences';

    execute $p$
      create policy "users manage own notification preferences"
        on public.notification_preferences for all
        to authenticated
        using (
          (user_id = (select auth.uid()) and (select private.is_org_member(org_id)))
          or (select private.is_org_admin(org_id))
        )
        with check (
          (user_id = (select auth.uid()) and (select private.is_org_member(org_id)))
          or (select private.is_org_admin(org_id))
        );
    $p$;
  end if;
end;
$$;

-- 8.3 public.notification_templates
do $$
begin
  if to_regclass('public.notification_templates') is not null then
    execute 'drop policy if exists "authenticated users read active templates" on public.notification_templates';
    execute 'drop policy if exists "system admins manage notification templates" on public.notification_templates';

    execute $p$
      create policy "authenticated users read active templates"
        on public.notification_templates for select
        to authenticated
        using (is_active = true or (select private.is_system_admin()));
    $p$;

    execute $p$
      create policy "system admins manage notification templates"
        on public.notification_templates for all
        to authenticated
        using ((select private.is_system_admin()))
        with check ((select private.is_system_admin()));
    $p$;
  end if;
end;
$$;

-- 8.4 public.notification_delivery_logs (admin read-only)
do $$
begin
  if to_regclass('public.notification_delivery_logs') is not null then
    execute 'drop policy if exists "admins read org delivery logs" on public.notification_delivery_logs';

    execute $p$
      create policy "admins read org delivery logs"
        on public.notification_delivery_logs for select
        to authenticated
        using (
          (select private.is_org_admin(org_id))
          or (select private.is_system_admin())
        );
    $p$;

    execute 'revoke insert, update, delete, truncate on public.notification_delivery_logs from public, anon, authenticated';
  end if;
end;
$$;

-- 8.5 public.notification_schedules (staff read-only; scheduler writes server-side)
do $$
begin
  if to_regclass('public.notification_schedules') is not null then
    execute 'drop policy if exists "staff read org reminder schedules" on public.notification_schedules';

    execute $p$
      create policy "staff read org reminder schedules"
        on public.notification_schedules for select
        to authenticated
        using ((select private.is_org_admin_or_teacher(org_id)));
    $p$;

    execute 'revoke insert, update, delete, truncate on public.notification_schedules from public, anon, authenticated';
  end if;
end;
$$;

-- =====================================================================
-- SECTION 9: Report Exports & Immutable Audit Logs
-- =====================================================================

-- 9.1 public.report_exports (append-only; users see own, admins see org)
do $$
begin
  if to_regclass('public.report_exports') is not null then
    execute 'drop policy if exists "users read permitted report exports" on public.report_exports';
    execute 'drop policy if exists "authenticated users insert own report exports" on public.report_exports';

    execute $p$
      create policy "users read permitted report exports"
        on public.report_exports for select
        to authenticated
        using (
          generated_by = (select auth.uid())
          or (select private.is_org_admin(org_id))
          or (select private.is_system_admin())
        );
    $p$;

    execute $p$
      create policy "authenticated users insert own report exports"
        on public.report_exports for insert
        to authenticated
        with check (
          generated_by = (select auth.uid())
          and (select private.is_org_member(org_id))
        );
    $p$;

    execute 'revoke update, delete, truncate on public.report_exports from public, anon, authenticated';
  end if;
end;
$$;

-- 9.2 private.audit_log (hash-chained, unexposed schema — read via RPC only)
do $$
begin
  if to_regclass('private.audit_log') is not null then
    execute 'revoke all on private.audit_log from public, anon, authenticated';
    execute 'revoke update, delete, truncate on private.audit_log from public, anon, authenticated, service_role';
  end if;
end;
$$;

-- 9.3 public.audit_log (legacy/alternate table guard if present)
do $$
begin
  if to_regclass('public.audit_log') is not null then
    execute 'drop policy if exists "admins read org audit log" on public.audit_log';
    execute 'drop policy if exists "School admins can view their organization audit log" on public.audit_log';

    execute $p$
      create policy "admins read org audit log"
        on public.audit_log for select
        to authenticated
        using (
          (select private.is_org_admin(org_id))
          or (select private.is_system_admin())
        );
    $p$;

    execute 'revoke insert, update, delete, truncate on public.audit_log from public, anon, authenticated';
  end if;
end;
$$;

-- =====================================================================
-- OPTIONAL TEMPLATE: Parent / Guardian Read-Only Access
-- Enable once you create a verified link table:
--   public.guardian_student_links (guardian_id uuid, student_id uuid, org_id uuid, status text)
--
-- create or replace function private.is_linked_guardian(check_student_id uuid, check_org_id uuid)
-- returns boolean
-- language sql
-- security definer
-- set search_path = public
-- stable
-- as $$
--   select exists (
--     select 1 from public.guardian_student_links
--     where guardian_id = (select auth.uid())
--       and student_id = check_student_id
--       and org_id = check_org_id
--       and status = 'approved'
--   );
-- $$;
--
-- create policy "Parents can view linked child attendance"
--   on public.attendance_records for select
--   to authenticated
--   using ((select private.is_linked_guardian(student_id, org_id)));
--
-- create policy "Parents can view linked child payments"
--   on public.payments for select
--   to authenticated
--   using ((select private.is_linked_guardian(student_id, org_id)));
-- =====================================================================
