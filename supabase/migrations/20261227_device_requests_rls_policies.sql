-- =====================================================================
-- Eduquench — Device Change Requests RLS Policies
-- Run in Supabase Dashboard → SQL Editor after 20261227_private_rls_helpers.sql.
-- =====================================================================

drop policy if exists "Students can create their own device requests" on public.device_change_requests;
create policy "Students can create their own device requests"
  on public.device_change_requests for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "Students can view their own device requests" on public.device_change_requests;
create policy "Students can view their own device requests"
  on public.device_change_requests for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Teachers and school admins can view device requests in their school" on public.device_change_requests;
create policy "Teachers and school admins can view device requests in their school"
  on public.device_change_requests for select
  to authenticated
  using (
    private.has_role(org_id, array['school_admin', 'teacher'])
  );

drop policy if exists "Teachers and school admins can update device requests" on public.device_change_requests;
create policy "Teachers and school admins can update device requests"
  on public.device_change_requests for update
  to authenticated
  using (
    private.has_role(org_id, array['school_admin', 'teacher'])
  )
  with check (
    private.has_role(org_id, array['school_admin', 'teacher'])
  );
