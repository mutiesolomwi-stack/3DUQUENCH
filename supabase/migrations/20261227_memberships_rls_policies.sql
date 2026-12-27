-- =====================================================================
-- Eduquench — Memberships RLS Policies
-- Run in Supabase Dashboard → SQL Editor after 20261227_private_rls_helpers.sql.
-- =====================================================================

drop policy if exists "Users can see memberships of their organizations" on public.memberships;
create policy "Users can see memberships of their organizations"
  on public.memberships for select
  to authenticated
  using (private.is_org_member(org_id));
