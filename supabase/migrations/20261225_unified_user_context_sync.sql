-- =====================================================================
-- Eduquench — Unified Cross-Device Account Context & Preferences Migration
-- Run in Supabase SQL Editor after prior setup migrations.
--
-- Fixes cross-device inconsistency (mobile vs laptop vs web):
--   1. Stores account-level preferences (active_role, active_org_id,
--      theme, font_pref, font_scale, preferred_language, notifications)
--      in Postgres so they follow the user across every device.
--   2. Provides a single authoritative RPC `get_my_account_context()`
--      returning profile + real memberships + organizations + preferences
--      so clients never default teachers/admins to 'student' / 'org-1'.
--   3. Enables Supabase Realtime on user_preferences and memberships so
--      role, institution, or preference changes sync instantaneously.
--   4. Strictly enforces RLS: users can ONLY read/write their own preferences
--      and can never elevate their own role or access another school.
-- =====================================================================

-- 1. Account-level synced preferences (separate from device-local cache)
create table if not exists public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  active_org_id uuid references public.organizations(id) on delete set null,
  active_role text check (
    active_role is null or active_role in (
      'student', 'teacher', 'assistant', 'school_admin', 'system_admin', 'parent'
    )
  ),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  font_pref text not null default 'editorial' check (font_pref in ('editorial', 'system')),
  font_scale text not null default 'default' check (font_scale in ('default', 'large', 'xlarge')),
  preferred_language text not null default 'en-KE',
  notifications_enabled jsonb not null default '{"push":true,"email":true,"sms":false,"whatsapp":false}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_preferences enable row level security;

drop policy if exists "users read own preferences" on public.user_preferences;
create policy "users read own preferences"
  on public.user_preferences
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "users insert own preferences" on public.user_preferences;
create policy "users insert own preferences"
  on public.user_preferences
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists "users update own preferences" on public.user_preferences;
create policy "users update own preferences"
  on public.user_preferences
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 2. Authoritative RPC: Save user preferences while verifying role/org authorization
create or replace function public.upsert_my_preferences(
  p_active_org_id uuid default null,
  p_active_role text default null,
  p_theme text default null,
  p_font_pref text default null,
  p_font_scale text default null,
  p_preferred_language text default null,
  p_notifications_enabled jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_is_sysadmin boolean := false;
  v_allowed_role boolean := false;
  v_row public.user_preferences;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Sign in required.');
  end if;

  select exists (
    select 1 from public.memberships m
    where m.user_id = v_uid and m.role = 'system_admin'
  ) into v_is_sysadmin;

  -- Never allow a user to persist a role they do not actually hold
  if p_active_role is not null then
    if v_is_sysadmin then
      v_allowed_role := true;
    else
      select exists (
        select 1 from public.memberships m
        where m.user_id = v_uid
          and m.role = p_active_role
          and (p_active_org_id is null or m.org_id = p_active_org_id)
      ) into v_allowed_role;
    end if;

    if not v_allowed_role then
      return jsonb_build_object(
        'ok', false,
        'message', 'You are not authorized to switch to that role or institution.'
      );
    end if;
  end if;

  -- Validate institution access when switching org without specifying role
  if p_active_org_id is not null and not v_is_sysadmin then
    if not exists (
      select 1 from public.memberships m
      where m.user_id = v_uid and m.org_id = p_active_org_id
    ) then
      return jsonb_build_object(
        'ok', false,
        'message', 'You do not belong to the selected institution.'
      );
    end if;
  end if;

  insert into public.user_preferences (
    user_id, active_org_id, active_role, theme, font_pref, font_scale,
    preferred_language, notifications_enabled, updated_at
  )
  values (
    v_uid,
    p_active_org_id,
    p_active_role,
    coalesce(p_theme, 'light'),
    coalesce(p_font_pref, 'editorial'),
    coalesce(p_font_scale, 'default'),
    coalesce(p_preferred_language, 'en-KE'),
    coalesce(p_notifications_enabled, '{"push":true,"email":true,"sms":false,"whatsapp":false}'::jsonb),
    now()
  )
  on conflict (user_id) do update set
    active_org_id = coalesce(p_active_org_id, public.user_preferences.active_org_id),
    active_role = coalesce(p_active_role, public.user_preferences.active_role),
    theme = coalesce(p_theme, public.user_preferences.theme),
    font_pref = coalesce(p_font_pref, public.user_preferences.font_pref),
    font_scale = coalesce(p_font_scale, public.user_preferences.font_scale),
    preferred_language = coalesce(p_preferred_language, public.user_preferences.preferred_language),
    notifications_enabled = coalesce(p_notifications_enabled, public.user_preferences.notifications_enabled),
    updated_at = now()
  returning * into v_row;

  return jsonb_build_object(
    'ok', true,
    'preferences', to_jsonb(v_row)
  );
end;
$$;

revoke all on function public.upsert_my_preferences(uuid, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.upsert_my_preferences(uuid, text, text, text, text, text, jsonb) to authenticated;

-- 3. Authoritative RPC: Fetch complete signed-in user context in one query
--    Used by mobile, laptop/desktop, and web immediately after authentication.
create or replace function public.get_my_account_context()
returns jsonb
language plpgsql
security definer
set search_path = public, private
stable
as $$
declare
  v_uid uuid := auth.uid();
  v_profile jsonb;
  v_memberships jsonb;
  v_orgs jsonb;
  v_prefs jsonb;
  v_is_sysadmin boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'status', 'unauthorized', 'message', 'Sign in required.');
  end if;

  select to_jsonb(p.*)
  into v_profile
  from public.profiles p
  where p.id = v_uid
  limit 1;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'org_id', m.org_id,
        'role', m.role
      )
      order by case m.role
        when 'system_admin' then 1
        when 'school_admin' then 2
        when 'teacher' then 3
        when 'assistant' then 4
        when 'parent' then 5
        else 6
      end
    ),
    '[]'::jsonb
  )
  into v_memberships
  from public.memberships m
  where m.user_id = v_uid;

  select exists (
    select 1 from public.memberships m
    where m.user_id = v_uid and m.role = 'system_admin'
  ) into v_is_sysadmin;

  select coalesce(jsonb_agg(to_jsonb(o.*) order by o.name), '[]'::jsonb)
  into v_orgs
  from public.organizations o
  where v_is_sysadmin
     or exists (
       select 1 from public.memberships m
       where m.user_id = v_uid and m.org_id = o.id
     );

  select to_jsonb(up.*)
  into v_prefs
  from public.user_preferences up
  where up.user_id = v_uid
  limit 1;

  return jsonb_build_object(
    'ok', true,
    'user_id', v_uid,
    'profile', v_profile,
    'memberships', v_memberships,
    'organizations', v_orgs,
    'preferences', v_prefs,
    'synced_at', now()
  );
end;
$$;

revoke all on function public.get_my_account_context() from public, anon;
grant execute on function public.get_my_account_context() to authenticated;

-- 4. Enable Realtime propagation for account preferences & role memberships
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'user_preferences'
    ) then
      alter publication supabase_realtime add table public.user_preferences;
    end if;

    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'memberships'
    ) then
      alter publication supabase_realtime add table public.memberships;
    end if;
  end if;
end $$;
