-- =====================================================================
-- Eduquench — Role-Based Device Policy Migration
-- Run in Supabase SQL Editor after 20261223_device_binding.sql.
--
-- Policy rules enforced server-side from public.memberships:
--   • Students -> strict single-device binding (one primary active device;
--                 new devices blocked until teacher/admin approves).
--   • Teachers, Assistants, School Admins, System Admins ->
--                 flexible multi-device access (can sign in and operate
--                 from any device freely without approval). Devices are
--                 still recorded in public.devices with is_primary = false
--                 for security visibility and audit trails.
-- =====================================================================

-- 1. Private Helper: Determine device policy directly from DB memberships
--    Never trusts a client-supplied role parameter.
create or replace function private.get_device_policy_mode(
  p_org_id uuid,
  p_user_id uuid
)
returns text
language sql
security definer
set search_path = public, private
stable
as $$
  select case
    when exists (
      select 1
      from public.memberships m
      where m.user_id = p_user_id
        and (
          m.role = 'system_admin'
          or (
            m.org_id = p_org_id
            and m.role in ('teacher', 'assistant', 'school_admin', 'system_admin')
          )
        )
    ) then 'flexible_multi_device'
    else 'strict_single_device'
  end;
$$;

-- 2. RPC: Role-aware device registration & verification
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
  v_policy text;
  v_hash text;
  v_primary public.devices;
  v_existing_req public.device_change_requests;
  v_device public.devices;
  v_clean_name text := left(coalesce(nullif(trim(p_device_name), ''), 'Unknown device'), 120);
  v_clean_ua text := left(coalesce(p_user_agent, ''), 320);
  v_clean_nonce text := nullif(trim(coalesce(p_session_nonce, '')), '');
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'status', 'unauthorized', 'message', 'Sign in required.');
  end if;

  if not private.is_org_member(p_org_id) and not private.is_system_admin() then
    return jsonb_build_object('ok', false, 'status', 'forbidden', 'message', 'Not a member of this school.');
  end if;

  if length(trim(coalesce(p_device_token, ''))) < 32 then
    return jsonb_build_object('ok', false, 'status', 'invalid_token', 'message', 'Invalid device security token.');
  end if;

  v_hash := private.hash_device_token(p_device_token);

  -- STEP 1: Check user role in public.memberships BEFORE applying strict binding
  v_policy := private.get_device_policy_mode(p_org_id, v_uid);

  -- FLEXIBLE STAFF POLICY (Teachers, Assistants, School Admins, System Admins)
  -- Allow any device immediately; record/update device row for security logs.
  if v_policy = 'flexible_multi_device' then
    insert into public.devices (
      org_id, user_id, device_token_hash, device_name, user_agent,
      is_primary, is_active, active_session_id, last_used_at
    )
    values (
      p_org_id, v_uid, v_hash, v_clean_name, v_clean_ua,
      false, true, v_clean_nonce, now()
    )
    on conflict (org_id, user_id, device_token_hash)
    do update set
      is_active = true,
      device_name = excluded.device_name,
      user_agent = case when excluded.user_agent <> '' then excluded.user_agent else public.devices.user_agent end,
      active_session_id = coalesce(excluded.active_session_id, public.devices.active_session_id),
      last_used_at = now()
    returning * into v_device;

    return jsonb_build_object(
      'ok', true,
      'status', 'flexible_allowed',
      'policy', 'flexible_multi_device',
      'device_id', v_device.id,
      'device_name', v_device.device_name,
      'message', 'Flexible staff access enabled — no device approval required.'
    );
  end if;

  -- STRICT STUDENT POLICY (single primary active device + approval required)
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
      true, true, v_clean_nonce, now()
    )
    returning * into v_device;

    return jsonb_build_object(
      'ok', true,
      'status', 'registered',
      'policy', 'strict_single_device',
      'device_id', v_device.id,
      'device_name', v_device.device_name,
      'message', 'Primary device registered for your account.'
    );
  end if;

  -- Existing primary device matches token hash
  if v_primary.device_token_hash = v_hash then
    update public.devices
    set last_used_at = now(),
        active_session_id = coalesce(v_clean_nonce, active_session_id),
        user_agent = case when v_clean_ua <> '' then v_clean_ua else user_agent end
    where id = v_primary.id;

    return jsonb_build_object(
      'ok', true,
      'status', 'matched',
      'policy', 'strict_single_device',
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
      'policy', 'strict_single_device',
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
    'policy', 'strict_single_device',
    'request_id', v_existing_req.id,
    'primary_device_name', v_primary.device_name,
    'message', 'This is a new device. Waiting for teacher approval.'
  );
end;
$$;

revoke all on function public.register_or_verify_device(uuid, text, text, text, text) from public, anon;
grant execute on function public.register_or_verify_device(uuid, text, text, text, text) to authenticated;

-- 3. RPC: Verify device before sensitive actions (role checked first via register_or_verify_device)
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

  -- Only log device_mismatch blocks for strict student policy failures
  if coalesce((v_check->>'ok')::boolean, false) = false
     and coalesce(v_check->>'policy', 'strict_single_device') = 'strict_single_device'
     and p_session_id is not null then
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

-- 4. RPC: Device change request (not required for teachers/admins)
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
  v_clean_reason text := left(coalesce(nullif(trim(p_reason), ''), 'Device change requested by student.'), 400);
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'message', 'Sign in required.');
  end if;
  if not private.is_org_member(p_org_id) and not private.is_system_admin() then
    return jsonb_build_object('ok', false, 'message', 'Not a member of this school.');
  end if;

  -- Teachers & School Admins do not need approval to switch devices
  if private.get_device_policy_mode(p_org_id, v_uid) = 'flexible_multi_device' then
    return jsonb_build_object(
      'ok', true,
      'status', 'not_required',
      'policy', 'flexible_multi_device',
      'message', 'Teachers and school admins can sign in from any device without approval.'
    );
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
    'policy', 'strict_single_device',
    'message', 'Device change request sent for teacher approval.'
  );
end;
$$;

revoke all on function public.request_device_change(uuid, text, text, text, text) from public, anon;
grant execute on function public.request_device_change(uuid, text, text, text, text) to authenticated;
