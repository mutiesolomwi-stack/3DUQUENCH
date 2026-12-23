-- =====================================================================
-- Eduquench — Device Binding & Single Active Session Migration
-- Run in Supabase SQL Editor after prior setup migrations.
-- Security model:
--   • Raw device tokens are NEVER stored in Postgres — only SHA-256 hashes.
--   • device_token_hash columns are revoked from anon/authenticated SELECT.
--   • All writes go through security-definer RPCs with strict auth.uid()
--     and org_id / role checks.
--   • At most one active primary device per (org_id, user_id).
-- =====================================================================

create extension if not exists pgcrypto;

-- 1. Registered Devices Table
create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  device_token_hash text not null,
  device_name text not null,
  user_agent text,
  is_primary boolean not null default false,
  is_active boolean not null default false,
  active_session_id text,
  last_used_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Enforce one active primary device per student per school
create unique index if not exists idx_devices_one_primary_per_user
  on public.devices (org_id, user_id)
  where is_primary = true and is_active = true;

create unique index if not exists idx_devices_user_token_hash
  on public.devices (org_id, user_id, device_token_hash);

create index if not exists idx_devices_org_user
  on public.devices (org_id, user_id);

-- Never expose raw token hashes to client SELECT queries
revoke select (device_token_hash) on public.devices from anon, authenticated;

-- 2. Device Change Requests Table
create table if not exists public.device_change_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  requested_device_token_hash text not null,
  device_name text not null,
  user_agent text,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  previous_device_id uuid references public.devices(id) on delete set null,
  requested_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text
);

create unique index if not exists idx_device_change_one_pending
  on public.device_change_requests (org_id, user_id, requested_device_token_hash)
  where status = 'pending';

create index if not exists idx_device_change_org_status
  on public.device_change_requests (org_id, status, requested_at desc);

create index if not exists idx_device_change_user
  on public.device_change_requests (user_id, requested_at desc);

revoke select (requested_device_token_hash) on public.device_change_requests from anon, authenticated;

-- 3. Enable RLS (read-only for authorized users; NO direct client writes)
alter table public.devices enable row level security;
alter table public.device_change_requests enable row level security;

drop policy if exists "students read own devices or staff read org devices" on public.devices;
create policy "students read own devices or staff read org devices"
  on public.devices for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_org_admin_or_teacher(org_id))
  );

drop policy if exists "students read own device requests or staff read org requests" on public.device_change_requests;
create policy "students read own device requests or staff read org requests"
  on public.device_change_requests for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_org_admin_or_teacher(org_id))
  );

-- 4. Private Helper: Hash raw device token with SHA-256
create or replace function private.hash_device_token(p_token text)
returns text
language sql
immutable
as $$
  select encode(digest(trim(p_token), 'sha256'), 'hex');
$$;

-- 5. RPC: Register first device automatically OR verify matching primary device on sign-in
create or replace function public.register_or_verify_device(
  p_org_id uuid,
  p_device_token text,
  p_device_name text,
  p_user_agent text default null,
  p_session_nonce text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_hash text;
  v_primary public.devices;
  v_existing_req public.device_change_requests;
  v_device public.devices;
  v_clean_name text := left(coalesce(nullif(trim(p_device_name), ''), 'Unknown device'), 120);
  v_clean_ua text := left(coalesce(p_user_agent, ''), 320);
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'status', 'unauthorized', 'message', 'Sign in required.');
  end if;

  if not private.is_org_member(p_org_id) then
    return jsonb_build_object('ok', false, 'status', 'forbidden', 'message', 'Not a member of this school.');
  end if;

  if length(trim(coalesce(p_device_token, ''))) < 32 then
    return jsonb_build_object('ok', false, 'status', 'invalid_token', 'message', 'Invalid device security token.');
  end if;

  v_hash := private.hash_device_token(p_device_token);

  select * into v_primary
  from public.devices
  where org_id = p_org_id
    and user_id = v_uid
    and is_primary = true
    and is_active = true
  limit 1;

  -- First login ever: automatically bind as primary device
  if not found then
    insert into public.devices (
      org_id, user_id, device_token_hash, device_name, user_agent,
      is_primary, is_active, active_session_id, last_used_at
    )
    values (
      p_org_id, v_uid, v_hash, v_clean_name, v_clean_ua,
      true, true, nullif(trim(coalesce(p_session_nonce, '')), ''), now()
    )
    returning * into v_device;

    return jsonb_build_object(
      'ok', true,
      'status', 'registered',
      'device_id', v_device.id,
      'device_name', v_device.device_name,
      'message', 'Primary device registered for your account.'
    );
  end if;

  -- Existing primary device matches token hash
  if v_primary.device_token_hash = v_hash then
    update public.devices
    set last_used_at = now(),
        active_session_id = coalesce(nullif(trim(coalesce(p_session_nonce, '')), ''), active_session_id),
        user_agent = case when v_clean_ua <> '' then v_clean_ua else user_agent end
    where id = v_primary.id;

    return jsonb_build_object(
      'ok', true,
      'status', 'matched',
      'device_id', v_primary.id,
      'device_name', v_primary.device_name,
      'message', 'Verified primary device.'
    );
  end if;

  -- Mismatch: check whether this device was already rejected
  select * into v_existing_req
  from public.device_change_requests
  where org_id = p_org_id
    and user_id = v_uid
    and requested_device_token_hash = v_hash
  order by requested_at desc
  limit 1;

  if found and v_existing_req.status = 'rejected' then
    return jsonb_build_object(
      'ok', false,
      'status', 'rejected',
      'request_id', v_existing_req.id,
      'primary_device_name', v_primary.device_name,
      'message', 'This device was rejected by your teacher. Sign in from your registered primary device.'
    );
  end if;

  -- Otherwise ensure a pending device change request exists
  if not found or v_existing_req.status <> 'pending' then
    insert into public.device_change_requests (
      org_id, user_id, requested_device_token_hash, device_name, user_agent,
      reason, status, previous_device_id
    )
    values (
      p_org_id, v_uid, v_hash, v_clean_name, v_clean_ua,
      'Sign-in attempt detected from a new browser or device.', 'pending', v_primary.id
    )
    on conflict (org_id, user_id, requested_device_token_hash) where status = 'pending'
    do nothing
    returning * into v_existing_req;

    if v_existing_req.id is null then
      select * into v_existing_req
      from public.device_change_requests
      where org_id = p_org_id
        and user_id = v_uid
        and requested_device_token_hash = v_hash
        and status = 'pending'
      limit 1;
    end if;
  end if;

  return jsonb_build_object(
    'ok', false,
    'status', 'pending_approval',
    'request_id', v_existing_req.id,
    'primary_device_name', v_primary.device_name,
    'message', 'This is a new device. Waiting for teacher approval.'
  );
end;
$$;

revoke all on function public.register_or_verify_device(uuid, text, text, text, text) from public, anon;
grant execute on function public.register_or_verify_device(uuid, text, text, text, text) to authenticated;

-- 6. RPC: Verify device strictly before join, rotating code, or random check
create or replace function public.verify_device_for_action(
  p_org_id uuid,
  p_session_id uuid,
  p_device_token text,
  p_action text,
  p_device_name text default null,
  p_user_agent text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_check jsonb;
  v_ses public.sessions;
begin
  v_check := public.register_or_verify_device(
    p_org_id,
    p_device_token,
    coalesce(p_device_name, 'Unrecognized device'),
    p_user_agent,
    null
  );

  if coalesce((v_check->>'ok')::boolean, false) = false and p_session_id is not null then
    select * into v_ses from public.sessions where id = p_session_id;
    if found then
      insert into public.attendance_events (
        org_id, class_id, session_id, student_id, device_id, event_type, success, reason, meta
      )
      values (
        v_ses.org_id,
        v_ses.class_id,
        v_ses.id,
        auth.uid(),
        left(private.hash_device_token(coalesce(p_device_token, 'missing')), 16),
        'device_mismatch',
        false,
        'Blocked ' || left(coalesce(p_action, 'action'), 32) || ': ' || coalesce(v_check->>'status', 'mismatch'),
        jsonb_build_object('action', p_action, 'request_id', v_check->>'request_id')
      );
    end if;
  end if;

  return v_check;
end;
$$;

revoke all on function public.verify_device_for_action(uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.verify_device_for_action(uuid, uuid, text, text, text, text) to authenticated;

-- 7. RPC: Submit/update reason on a device change request
create or replace function public.request_device_change(
  p_org_id uuid,
  p_device_token text,
  p_device_name text,
  p_user_agent text default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_hash text;
  v_primary public.devices;
  v_req public.device_change_requests;
  v_clean_reason text := left(coalesce(nullif(trim(p_reason), ''), 'Switching to a new device.'), 400);
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Sign in required.');
  end if;
  if not private.is_org_member(p_org_id) then
    return jsonb_build_object('ok', false, 'message', 'Not a member of this school.');
  end if;
  if length(trim(coalesce(p_device_token, ''))) < 32 then
    return jsonb_build_object('ok', false, 'message', 'Invalid device token.');
  end if;

  v_hash := private.hash_device_token(p_device_token);

  select * into v_primary
  from public.devices
  where org_id = p_org_id and user_id = v_uid and is_primary = true and is_active = true
  limit 1;

  insert into public.device_change_requests (
    org_id, user_id, requested_device_token_hash, device_name, user_agent, reason, status, previous_device_id
  )
  values (
    p_org_id,
    v_uid,
    v_hash,
    left(coalesce(nullif(trim(p_device_name), ''), 'New device'), 120),
    left(coalesce(p_user_agent, ''), 320),
    v_clean_reason,
    'pending',
    v_primary.id
  )
  on conflict (org_id, user_id, requested_device_token_hash) where status = 'pending'
  do update set reason = excluded.reason, device_name = excluded.device_name
  returning * into v_req;

  return jsonb_build_object(
    'ok', true,
    'request_id', v_req.id,
    'status', v_req.status,
    'message', 'Device change request sent for teacher approval.'
  );
end;
$$;

revoke all on function public.request_device_change(uuid, text, text, text, text) from public, anon;
grant execute on function public.request_device_change(uuid, text, text, text, text) to authenticated;

-- 8. Staff RPC: Approve or Reject a Device Change Request
create or replace function public.review_device_change_request(
  p_request_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_req public.device_change_requests;
  v_new_device public.devices;
begin
  if p_decision not in ('approved', 'rejected') then
    return jsonb_build_object('ok', false, 'message', 'Decision must be approved or rejected.');
  end if;

  select * into v_req from public.device_change_requests where id = p_request_id;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Device change request not found.');
  end if;

  if not private.is_org_admin_or_teacher(v_req.org_id) then
    raise exception 'Only teachers or school admins can review device change requests.';
  end if;

  if v_req.status <> 'pending' then
    return jsonb_build_object('ok', false, 'message', 'This request has already been reviewed.');
  end if;

  if p_decision = 'approved' then
    -- Deactivate previous primary device(s) to preserve single primary rule
    update public.devices
    set is_primary = false,
        is_active = false,
        active_session_id = null
    where org_id = v_req.org_id
      and user_id = v_req.user_id
      and (is_primary = true or is_active = true);

    -- Activate the approved device as the new primary
    insert into public.devices (
      org_id, user_id, device_token_hash, device_name, user_agent,
      is_primary, is_active, last_used_at
    )
    values (
      v_req.org_id, v_req.user_id, v_req.requested_device_token_hash,
      v_req.device_name, v_req.user_agent, true, true, now()
    )
    on conflict (org_id, user_id, device_token_hash)
    do update set
      is_primary = true,
      is_active = true,
      device_name = excluded.device_name,
      user_agent = excluded.user_agent,
      last_used_at = now()
    returning * into v_new_device;
  end if;

  update public.device_change_requests
  set status = p_decision,
      reviewed_by = v_uid,
      reviewed_at = now(),
      review_note = left(coalesce(nullif(trim(p_note), ''), p_decision), 400)
  where id = p_request_id;

  return jsonb_build_object(
    'ok', true,
    'status', p_decision,
    'device_id', v_new_device.id,
    'message', case
      when p_decision = 'approved' then 'New device approved and activated as primary.'
      else 'Device change request rejected. Student remains blocked on that device.'
    end
  );
end;
$$;

revoke all on function public.review_device_change_request(uuid, text, text) from public, anon;
grant execute on function public.review_device_change_request(uuid, text, text) to authenticated;
