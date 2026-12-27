-- =====================================================================
-- Eduquench — Profiles RLS Policies
-- Run in Supabase Dashboard → SQL Editor after enabling RLS on public.profiles.
-- =====================================================================

drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()));

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
