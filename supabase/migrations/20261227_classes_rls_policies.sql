-- =====================================================================
-- Eduquench — Classes RLS Policies
-- Run in Supabase Dashboard → SQL Editor after 20261227_private_rls_helpers.sql.
-- =====================================================================

drop policy if exists "Org members can view classes" on public.classes;
create policy "Org members can view classes"
  on public.classes for select
  to authenticated
  using (private.is_org_member(org_id));

drop policy if exists "School admins and teachers can create classes" on public.classes;
create policy "School admins and teachers can create classes"
  on public.classes for insert
  to authenticated
  with check (
    private.has_role(org_id, array['school_admin', 'teacher'])
  );
