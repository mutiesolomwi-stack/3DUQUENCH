-- ============================================================================
-- Eduquench Migration: 20261223_live_code_random_checks.sql
-- Feature: Live Rotating 6-digit Code + Random Pop-up Checks + Event Evidence
-- Safe to re-run (idempotent). Run in Supabase SQL Editor.
-- Prerequisite: schema.sql + 20261223_school_class_session_setup.sql
-- ============================================================================

create extension if not exists pgcrypto;
create schema if not exists private;

-- 1. Move session secrets into a private table so clients can NEVER read them
create table if not exists private.session_secrets (
  session_id uuid primary key references public.sessions (id) on delete cascade,
  secret text not null default encode(gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now()
);

-- Copy existing session_secret values into private.session_secrets
insert into private.session_secrets (session_id, secret)
select id, session_secret
from public.sessions
where session_secret is not null
on conflict (session_id) do nothing;

-- Revoke direct client reads of session_secret column on public.sessions
revoke select (session_secret) on public.sessions from anon, authenticated;

-- Keep private.session_secrets populated whenever a new session is inserted
create or replace function private.sync_session_secret()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  insert into private.session_secrets (session_id, secret)
  values (new.id, coalesce(nullif(new.session_secret, ''), encode(gen_random_bytes(24), 'hex')))
  on conflict (session_id) do nothing;
  return new;
end;
$$;

drop trigger if exists trg_sync_session_secret on public.sessions;
create trigger trg_sync_session_secret
  after insert on public.sessions
  for each row execute function private.sync_session_secret();

-- 2. Attendance Windows
create table if not exists public.attendance_windows (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  opened_by uuid references public.profiles (id) on delete set null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  status text not null default 'open' check (status in ('open', 'closed'))
);

create index if not exists idx_attendance_windows_open
  on public.attendance_windows (session_id, status)
  where status = 'open';

-- 3. Challenges (short checks with due_at, expires_at, optional correct_answer kept server-side)
create table if not exists public.challenges (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  window_id uuid references public.attendance_windows (id) on delete set null,
  type text not null check (type in ('tap', 'question', 'optional_selfie')),
  prompt text not null,
  correct_answer text,
  duration_seconds int not null default 60 check (duration_seconds between 15 and 180),
  due_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_challenges_session_expires
  on public.challenges (session_id, expires_at desc);

-- Never let students read correct_answer directly
revoke select (correct_answer) on public.challenges from anon, authenticated;

-- 4. Challenge Responses (one answer per student per challenge)
create table if not exists public.challenge_responses (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  device_id text,
  answer_text text,
  is_correct boolean,
  status text not null check (status in ('answered', 'late', 'missed')),
  latency_ms int,
  submitted_at timestamptz not null default now(),
  unique (challenge_id, student_id)
);

-- 5. Append-only Attendance Events (every attempt, success or failure, recorded)
create table if not exists public.attendance_events (
  id bigint generated always as identity primary key,
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  student_id uuid references public.profiles (id) on delete set null,
  device_id text,
  event_type text not null check (
    event_type in (
      'join',
      'leave',
      'heartbeat',
      'code_submitted',
      'challenge_sent',
      'challenge_answered',
      'challenge_missed',
      'device_mismatch',
      'rate_limited',
      'window_opened',
      'window_closed'
    )
  ),
  round_number bigint,
  success boolean not null default false,
  reason text,
  latency_ms int,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_att_events_session_time
  on public.attendance_events (session_id, created_at desc);

create index if not exists idx_att_events_rate_limit
  on public.attendance_events (session_id, student_id, created_at desc)
  where event_type = 'code_submitted';

create index if not exists idx_att_events_round_unique
  on public.attendance_events (session_id, student_id, round_number)
  where event_type = 'code_submitted' and success = true;

-- Prevent any mutation of attendance_events (append-only evidence)
drop trigger if exists attendance_events_no_mutation on public.attendance_events;
create trigger attendance_events_no_mutation
  before update or delete on public.attendance_events
  for each row execute function private.reject_audit_mutation();

-- 6. Enable RLS & Strict Policies
alter table public.attendance_windows enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_responses enable row level security;
alter table public.attendance_events enable row level security;

drop policy if exists "org members read attendance windows" on public.attendance_windows;
create policy "org members read attendance windows"
  on public.attendance_windows for select to authenticated
  using ((select private.is_org_member(org_id)));

drop policy if exists "org members read challenges" on public.challenges;
create policy "org members read challenges"
  on public.challenges for select to authenticated
  using ((select private.is_org_member(org_id)));

drop policy if exists "students read own challenge responses or staff" on public.challenge_responses;
create policy "students read own challenge responses or staff"
  on public.challenge_responses for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin(org_id))
    or (select private.is_org_admin_or_teacher(org_id))
  );

drop policy if exists "students read own events or staff read org events" on public.attendance_events;
create policy "students read own events or staff read org events"
  on public.attendance_events for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

-- Note: NO direct INSERT/UPDATE/DELETE policies for students on attendance_events,
-- challenges, challenge_responses, or attendance_windows. All writes go through
-- security-definer RPCs below.

-- 7. Exact Server-Side Code Derivation Helper (NEVER stored per round)
--    round = floor(unix_seconds / 30)
--    code  = last 6 digits of unsigned 32-bit tail of HMAC-SHA256(session_secret, round::text)
create or replace function private.derive_session_code(p_secret text, p_round bigint)
returns text
language sql
immutable
as $$
  select lpad(
    (
      (
        (
          'x00000000' || right(encode(hmac(p_round::text, p_secret, 'sha256'), 'hex'), 8)
        )::bit(64)::bigint
      ) % 1000000
    )::text,
    6,
    '0'
  );
$$;

-- 8. Staff RPC: get current live code & round stats (NEVER exposed to students)
create or replace function public.get_live_session_code(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_ses public.sessions;
  v_secret text;
  v_now bigint := floor(extract(epoch from now()))::bigint;
  v_round bigint := floor(extract(epoch from now()) / 30)::bigint;
  v_remaining int := 30 - (v_now % 30);
  v_code text;
  v_round_submissions int := 0;
begin
  select * into v_ses from public.sessions where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Session not found.');
  end if;

  if not (private.is_org_admin(v_ses.org_id) or private.is_class_staff(v_ses.class_id)) then
    raise exception 'Only assigned teachers or school admins can read the live rotating code.';
  end if;

  if not v_ses.window_open then
    return jsonb_build_object(
      'ok', true,
      'window_open', false,
      'round', v_round,
      'seconds_remaining', v_remaining
    );
  end if;

  select secret into v_secret from private.session_secrets where session_id = p_session_id;
  if v_secret is null then
    raise exception 'Session secret not initialized.';
  end if;

  v_code := private.derive_session_code(v_secret, v_round);

  select count(distinct student_id) into v_round_submissions
  from public.attendance_events
  where session_id = p_session_id
    and event_type = 'code_submitted'
    and success = true
    and round_number = v_round;

  return jsonb_build_object(
    'ok', true,
    'window_open', true,
    'code', v_code,
    'round', v_round,
    'seconds_remaining', v_remaining,
    'round_submissions', v_round_submissions
  );
end;
$$;

revoke all on function public.get_live_session_code(uuid) from public, anon;
grant execute on function public.get_live_session_code(uuid) to authenticated;

-- 9. Student RPC: Submit rotating 6-digit code with device binding, rate limit & round ±1 check
create or replace function public.submit_rotating_code(
  p_session_id uuid,
  p_code text,
  p_device_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_ses public.sessions;
  v_profile public.profiles;
  v_secret text;
  v_clean text := regexp_replace(coalesce(p_code, ''), '\s+', '', 'g');
  v_round bigint := floor(extract(epoch from now()) / 30)::bigint;
  v_recent_attempts int := 0;
  v_matched_round bigint := null;
  r bigint;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'status', 'unauthorized', 'message', 'Sign in required.');
  end if;

  select * into v_ses from public.sessions where id = p_session_id;
  if not found or not v_ses.window_open then
    return jsonb_build_object('ok', false, 'status', 'window_closed', 'message', 'Attendance window is closed.');
  end if;

  -- Check approved enrollment
  if not exists (
    select 1 from public.enrollments
    where class_id = v_ses.class_id
      and student_id = v_uid
      and status = 'approved'
  ) then
    return jsonb_build_object('ok', false, 'status', 'not_enrolled', 'message', 'Approved enrollment is required.');
  end if;

  -- Rate limit: max 5 submissions per 60 seconds per student per session
  select count(*) into v_recent_attempts
  from public.attendance_events
  where session_id = p_session_id
    and student_id = v_uid
    and event_type in ('code_submitted', 'rate_limited')
    and created_at >= now() - interval '60 seconds';

  if v_recent_attempts >= 5 then
    insert into public.attendance_events (org_id, class_id, session_id, student_id, device_id, event_type, round_number, success, reason)
    values (v_ses.org_id, v_ses.class_id, p_session_id, v_uid, p_device_id, 'rate_limited', v_round, false, 'Too many attempts within 60 seconds');
    return jsonb_build_object('ok', false, 'status', 'rate_limited', 'message', 'Too many code attempts. Wait a minute before trying again.');
  end if;

  -- Device binding check
  select * into v_profile from public.profiles where id = v_uid;
  if v_profile.device_id is not null and coalesce(trim(p_device_id), '') <> v_profile.device_id then
    insert into public.attendance_events (org_id, class_id, session_id, student_id, device_id, event_type, round_number, success, reason)
    values (v_ses.org_id, v_ses.class_id, p_session_id, v_uid, p_device_id, 'device_mismatch', v_round, false, 'Submitted from unregistered device');
    return jsonb_build_object('ok', false, 'status', 'device_mismatch', 'message', 'This device is not registered to your account. Request a device change from your teacher.');
  end if;

  if v_clean !~ '^\d{6}$' then
    insert into public.attendance_events (org_id, class_id, session_id, student_id, device_id, event_type, round_number, success, reason)
    values (v_ses.org_id, v_ses.class_id, p_session_id, v_uid, p_device_id, 'code_submitted', v_round, false, 'Malformed code format');
    return jsonb_build_object('ok', false, 'status', 'invalid', 'message', 'Enter the 6-digit numeric code shown by your teacher.');
  end if;

  select secret into v_secret from private.session_secrets where session_id = p_session_id;
  for r in v_round - 1 .. v_round + 1 loop
    if private.derive_session_code(v_secret, r) = v_clean then
      v_matched_round := r;
      exit;
    end if;
  end loop;

  if v_matched_round is null then
    insert into public.attendance_events (org_id, class_id, session_id, student_id, device_id, event_type, round_number, success, reason)
    values (v_ses.org_id, v_ses.class_id, p_session_id, v_uid, p_device_id, 'code_submitted', v_round, false, 'Code did not match current round +/- 1');
    return jsonb_build_object('ok', false, 'status', 'expired_or_invalid', 'message', 'Code expired or incorrect. Check your teacher''s screen and try again.');
  end if;

  -- Enforce once per round per student
  if exists (
    select 1 from public.attendance_events
    where session_id = p_session_id
      and student_id = v_uid
      and event_type = 'code_submitted'
      and success = true
      and round_number = v_matched_round
  ) then
    return jsonb_build_object('ok', false, 'status', 'already_submitted', 'message', 'You already verified the code for this 30-second round.');
  end if;

  insert into public.attendance_events (org_id, class_id, session_id, student_id, device_id, event_type, round_number, success, reason)
  values (v_ses.org_id, v_ses.class_id, p_session_id, v_uid, p_device_id, 'code_submitted', v_matched_round, true, 'Verified on registered device');

  return jsonb_build_object(
    'ok', true,
    'status', 'verified',
    'round', v_matched_round,
    'message', 'Live code verified and logged to your registered device.'
  );
end;
$$;

revoke all on function public.submit_rotating_code(uuid, text, text) from public, anon;
grant execute on function public.submit_rotating_code(uuid, text, text) to authenticated;

-- 10. Staff RPC: Create a random check challenge (stores correct_answer server-side only)
create or replace function public.create_random_challenge(
  p_session_id uuid,
  p_type text,
  p_prompt text,
  p_correct_answer text default null,
  p_duration_seconds int default 60
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_ses public.sessions;
  v_uid uuid := auth.uid();
  v_challenge public.challenges;
  v_dur int := greatest(45, least(120, coalesce(p_duration_seconds, 60)));
begin
  select * into v_ses from public.sessions where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Session not found.');
  end if;

  if not (private.is_org_admin(v_ses.org_id) or private.is_class_staff(v_ses.class_id)) then
    raise exception 'Only assigned teachers or school admins can send random checks.';
  end if;

  insert into public.challenges (
    org_id, class_id, session_id, type, prompt, correct_answer, duration_seconds, due_at, expires_at, created_by
  )
  values (
    v_ses.org_id,
    v_ses.class_id,
    p_session_id,
    p_type,
    trim(p_prompt),
    nullif(lower(trim(coalesce(p_correct_answer, ''))), ''),
    v_dur,
    now(),
    now() + make_interval(secs => v_dur),
    v_uid
  )
  returning * into v_challenge;

  update public.sessions set checks_sent = checks_sent + 1 where id = p_session_id;

  insert into public.attendance_events (org_id, class_id, session_id, student_id, event_type, success, reason, meta)
  values (
    v_ses.org_id,
    v_ses.class_id,
    p_session_id,
    v_uid,
    'challenge_sent',
    true,
    p_type || ' check sent (' || v_dur || 's window)',
    jsonb_build_object('challenge_id', v_challenge.id)
  );

  return jsonb_build_object(
    'ok', true,
    'challenge_id', v_challenge.id,
    'type', v_challenge.type,
    'prompt', v_challenge.prompt,
    'due_at', v_challenge.due_at,
    'expires_at', v_challenge.expires_at,
    'duration_seconds', v_challenge.duration_seconds
  );
end;
$$;

revoke all on function public.create_random_challenge(uuid, text, text, text, int) from public, anon;
grant execute on function public.create_random_challenge(uuid, text, text, text, int) to authenticated;

-- 11. Student RPC: Answer challenge (validates deadline, device & optional answer)
create or replace function public.answer_challenge(
  p_challenge_id uuid,
  p_answer_text text default null,
  p_device_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_chl public.challenges;
  v_latency_ms int;
  v_is_correct boolean := true;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'status', 'unauthorized', 'message', 'Sign in required.');
  end if;

  select * into v_chl from public.challenges where id = p_challenge_id;
  if not found then
    return jsonb_build_object('ok', false, 'status', 'not_found', 'message', 'Challenge not found.');
  end if;

  if exists (select 1 from public.challenge_responses where challenge_id = p_challenge_id and student_id = v_uid) then
    return jsonb_build_object('ok', false, 'status', 'already_submitted', 'message', 'You already responded to this check.');
  end if;

  v_latency_ms := greatest(0, floor(extract(epoch from (now() - v_chl.due_at)) * 1000)::int);

  if now() > v_chl.expires_at then
    insert into public.challenge_responses (org_id, challenge_id, session_id, student_id, device_id, answer_text, is_correct, status, latency_ms)
    values (v_chl.org_id, p_challenge_id, v_chl.session_id, v_uid, p_device_id, p_answer_text, false, 'missed', v_latency_ms)
    on conflict do nothing;

    insert into public.attendance_events (org_id, class_id, session_id, student_id, device_id, event_type, success, latency_ms, reason, meta)
    values (v_chl.org_id, v_chl.class_id, v_chl.session_id, v_uid, p_device_id, 'challenge_missed', false, v_latency_ms, 'Response arrived after expiry window', jsonb_build_object('challenge_id', p_challenge_id));

    return jsonb_build_object('ok', false, 'status', 'too_late', 'message', 'Time expired. This check was recorded as missed.');
  end if;

  if v_chl.type = 'question' and v_chl.correct_answer is not null then
    v_is_correct := lower(trim(coalesce(p_answer_text, ''))) = v_chl.correct_answer;
  end if;

  insert into public.challenge_responses (org_id, challenge_id, session_id, student_id, device_id, answer_text, is_correct, status, latency_ms)
  values (v_chl.org_id, p_challenge_id, v_chl.session_id, v_uid, p_device_id, trim(p_answer_text), v_is_correct, 'answered', v_latency_ms);

  insert into public.attendance_events (org_id, class_id, session_id, student_id, device_id, event_type, success, latency_ms, reason, meta)
  values (
    v_chl.org_id,
    v_chl.class_id,
    v_chl.session_id,
    v_uid,
    p_device_id,
    'challenge_answered',
    v_is_correct,
    v_latency_ms,
    case when v_is_correct then 'Challenge passed within window' else 'Incorrect answer submitted' end,
    jsonb_build_object('challenge_id', p_challenge_id)
  );

  return jsonb_build_object(
    'ok', v_is_correct,
    'status', case when v_is_correct then 'passed' else 'incorrect' end,
    'latency_ms', v_latency_ms,
    'message', case when v_is_correct then 'Presence confirmed and logged.' else 'Answer recorded, though it did not match the expected response.' end
  );
end;
$$;

revoke all on function public.answer_challenge(uuid, text, text) from public, anon;
grant execute on function public.answer_challenge(uuid, text, text) to authenticated;
