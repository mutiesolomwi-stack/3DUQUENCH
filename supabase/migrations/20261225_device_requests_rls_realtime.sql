-- =====================================================================
-- Eduquench — Device Change Requests RLS + Realtime Fix
-- Run in Supabase SQL Editor after 20261223_device_binding.sql
-- and 20261225_role_based_device_policy.sql.
--
-- Fixes why a Teacher on a laptop could not see a Student's request:
--   1. Adds explicit SELECT / INSERT / UPDATE RLS policies scoped by
--      org_id, public.memberships, class_staff/classes, and system_admin.
--   2. Grants column-safe SELECT privileges (excluding the secret
--      requested_device_token_hash column so hashes never leak).
--   3. Enables REPLICA IDENTITY FULL and adds public.device_change_requests
--      to the supabase_realtime publication so INSERT/UPDATE events push
--      instantly to teachers' dashboards across devices.
-- =====================================================================

-- 1. Safe helper: true if user is teacher/assistant/school_admin in org OR global system_admin
create or replace function private.can_manage_org_device_requests(target_org uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1
    from public.memberships m
    where m.user_id = (select auth.uid())
      and (
        m.role = 'system_admin'
        or (
          m.org_id = target_org
          and m.role in ('teacher', 'assistant', 'school_admin', 'system_admin')
        )
      )
  )
  or exists (
    select 1
    from public.classes c
    left join public.class_staff cs on cs.class_id = c.id
    where c.org_id = target_org
      and (
        c.teacher_id = (select auth.uid())
        or c.assistant_id = (select auth.uid())
        or cs.user_id = (select auth.uid())
      )
  );
$$;

-- 2. Strict approver helper: teachers, school admins, or system admins (assistants are read-only)
create or replace function private.can_review_org_device_requests(target_org uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1
    from public.memberships m
    where m.user_id = (select auth.uid())
      and (
        m.role = 'system_admin'
        or (
          m.org_id = target_org
          and m.role in ('teacher', 'school_admin', 'system_admin')
        )
      )
  )
  or exists (
    select 1
    from public.classes c
    where c.org_id = target_org
      and c.teacher_id = (select auth.uid())
  );
$$;

-- 3. Ensure RLS is enabled on device tables
alter table public.device_change_requests enable row level security;
alter table public.devices enable row level security;

-- 4. Explicit column-level SELECT security:
--    Never expose raw token hashes; clients must select explicit safe columns.
revoke all on public.device_change_requests from anon;
revoke select (requested_device_token_hash) on public.device_change_requests from authenticated;
grant select (
  id,
  org_id,
  user_id,
  device_name,
  user_agent,
  reason,
  status,
  previous_device_id,
  requested_at,
  reviewed_by,
  reviewed_at,
  review_note
) on public.device_change_requests to authenticated;

grant insert (
  org_id,
  user_id,
  requested_device_token_hash,
  device_name,
  user_agent,
  reason,
  status,
  previous_device_id
) on public.device_change_requests to authenticated;

grant update (
  status,
  reviewed_by,
  reviewed_at,
  review_note
) on public.device_change_requests to authenticated;

-- 5. Clean SELECT policy on device_change_requests
--    • Students see their own requests
--    • Teachers / Assistants / School Admins see requests for their school & classes
--    • System Admins see all
drop policy if exists "students read own device requests or staff read org requests" on public.device_change_requests;
drop policy if exists "device_change_requests_select" on public.device_change_requests;
create policy "device_change_requests_select"
  on public.device_change_requests
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.can_manage_org_device_requests(org_id))
  );

-- 6. Clean INSERT policy on device_change_requests
--    • Students can only create pending requests for themselves inside a school they belong to
drop policy if exists "device_change_requests_insert_own" on public.device_change_requests;
create policy "device_change_requests_insert_own"
  on public.device_change_requests
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and (select private.is_org_member(org_id))
  );

-- 7. Clean UPDATE policy on device_change_requests
--    • Only Teachers, School Admins (in that org), or System Admins can approve/reject
drop policy if exists "device_change_requests_update_staff" on public.device_change_requests;
create policy "device_change_requests_update_staff"
  on public.device_change_requests
  for update
  to authenticated
  using (
    (select private.can_review_org_device_requests(org_id))
  )
  with check (
    (select private.can_review_org_device_requests(org_id))
    and status in ('pending', 'approved', 'rejected')
  );

-- 8. Align SELECT policy on public.devices so teachers/admins can inspect previous device names
drop policy if exists "students read own devices or staff read org devices" on public.devices;
drop policy if exists "devices_select_own_or_staff" on public.devices;
create policy "devices_select_own_or_staff"
  on public.devices
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.can_manage_org_device_requests(org_id))
  );

-- 9. Helpful composite index for fast teacher queue queries & realtime filtering
create index if not exists idx_device_change_org_pending_recent
  on public.device_change_requests (org_id, requested_at desc)
  where status = 'pending';

-- 10. Enable Supabase Realtime for public.device_change_requests
--     (idempotent — safe to run multiple times)
alter table public.device_change_requests replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'device_change_requests'
    ) then
      alter publication supabase_realtime add table public.device_change_requests;
    end if;
  end if;
end $$;
