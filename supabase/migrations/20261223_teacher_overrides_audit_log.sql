-- =====================================================================
-- Eduquench — Teacher Override + Immutable Hash-Chained Audit Log
-- Run in Supabase SQL Editor after prior setup migrations.
--
-- Security & immutability model:
--   • Original computed attendance status in public.attendance_records
--     is NEVER deleted or overwritten by an override.
--   • Overrides live in append-only public.overrides; UPDATE, DELETE,
--     and TRUNCATE are revoked and blocked by trigger for ALL roles.
--   • The audit log lives in the unexposed `private` schema with
--     SHA-256 hash chaining serialized via pg_advisory_xact_lock.
--   • Nobody — including system admins and service_role — can UPDATE,
--     DELETE, or TRUNCATE audit log rows.
--   • All writes flow through security-definer RPCs that verify
--     auth.uid(), active role, and school/class assignment.
-- =====================================================================

create schema if not exists private;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Immutable mutation guard trigger function
-- ---------------------------------------------------------------------
create or replace function private.reject_immutable_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Immutable record: % on %.% is permanently forbidden',
    tg_op, tg_table_schema, tg_table_name
    using errcode = '42501';
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Attendance records (safe create-if-not-exists)
-- ---------------------------------------------------------------------
create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  student_name text not null,
  admission_no text not null,
  joined_at timestamptz,
  left_at timestamptz,
  minutes_present integer not null default 0 check (minutes_present >= 0),
  late_minutes integer not null default 0 check (late_minutes >= 0),
  left_early_minutes integer not null default 0 check (left_early_minutes >= 0),
  code_verified boolean not null default false,
  checks_sent integer not null default 0 check (checks_sent >= 0),
  checks_passed integer not null default 0 check (checks_passed >= 0),
  device_matched boolean not null default false,
  computed_status text not null default 'absent' check (
    computed_status in (
      'verified_present', 'late', 'left_early', 'partial',
      'pending_review', 'excused', 'absent'
    )
  ),
  confidence text not null default 'medium' check (confidence in ('high', 'medium', 'low')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, student_id)
);

create index if not exists idx_attendance_records_org on public.attendance_records (org_id);
create index if not exists idx_attendance_records_class on public.attendance_records (class_id);
create index if not exists idx_attendance_records_session on public.attendance_records (session_id);
create index if not exists idx_attendance_records_student on public.attendance_records (student_id);

alter table public.attendance_records enable row level security;

-- Read-only RLS; all writes happen server-side / via RPC
drop policy if exists "students read own attendance or staff read class attendance"
  on public.attendance_records;
create policy "students read own attendance or staff read class attendance"
  on public.attendance_records for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin_or_teacher(org_id))
  );

revoke insert, update, delete, truncate on public.attendance_records from anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Append-only Teacher Overrides layer
-- ---------------------------------------------------------------------
create table if not exists public.overrides (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  attendance_record_id uuid not null references public.attendance_records(id) on delete restrict,
  student_id uuid not null references auth.users(id) on delete cascade,
  computed_status text not null check (
    computed_status in (
      'verified_present', 'late', 'left_early', 'partial',
      'pending_review', 'excused', 'absent'
    )
  ),
  old_status text not null check (
    old_status in (
      'verified_present', 'late', 'left_early', 'partial',
      'pending_review', 'excused', 'absent'
    )
  ),
  new_status text not null check (
    new_status in (
      'verified_present', 'late', 'left_early', 'partial',
      'pending_review', 'excused', 'absent'
    )
  ),
  reason text not null check (char_length(btrim(reason)) between 10 and 500),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_by_name text not null,
  created_by_role text not null check (created_by_role in ('teacher', 'school_admin', 'system_admin')),
  created_at timestamptz not null default now()
);

create index if not exists idx_overrides_record_created
  on public.overrides (attendance_record_id, created_at desc);
create index if not exists idx_overrides_org_created
  on public.overrides (org_id, created_at desc);
create index if not exists idx_overrides_session_student
  on public.overrides (session_id, student_id);

alter table public.overrides enable row level security;

-- Students can see overrides on their own record for transparency;
-- staff/admins can see overrides in their school scope.
drop policy if exists "students read own overrides or staff read org overrides"
  on public.overrides;
create policy "students read own overrides or staff read org overrides"
  on public.overrides for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin_or_teacher(org_id))
  );

-- Strictly append-only: no direct client INSERT, and NO role may UPDATE/DELETE/TRUNCATE
revoke insert, update, delete, truncate on public.overrides from public, anon, authenticated;
revoke update, delete, truncate on public.overrides from service_role;

drop trigger if exists trg_overrides_no_update_delete on public.overrides;
create trigger trg_overrides_no_update_delete
  before update or delete on public.overrides
  for each row execute function private.reject_immutable_mutation();

drop trigger if exists trg_overrides_no_truncate on public.overrides;
create trigger trg_overrides_no_truncate
  before truncate on public.overrides
  for each statement execute function private.reject_immutable_mutation();

-- ---------------------------------------------------------------------
-- 4. Effective Attendance View (security_invoker so RLS applies)
-- ---------------------------------------------------------------------
create or replace view public.effective_attendance_records
with (security_invoker = true) as
select
  ar.id,
  ar.org_id,
  ar.class_id,
  ar.session_id,
  ar.student_id,
  ar.student_name,
  ar.admission_no,
  ar.joined_at,
  ar.left_at,
  ar.minutes_present,
  ar.late_minutes,
  ar.left_early_minutes,
  ar.code_verified,
  ar.checks_sent,
  ar.checks_passed,
  ar.device_matched,
  ar.confidence,
  ar.computed_status,
  ov.id as latest_override_id,
  coalesce(ov.new_status, ar.computed_status) as effective_status,
  (ov.id is not null) as is_overridden,
  ov.reason as override_reason,
  ov.created_by_name as override_by_name,
  ov.created_by_role as override_by_role,
  ov.created_at as override_at
from public.attendance_records ar
left join lateral (
  select o.id, o.new_status, o.reason, o.created_by_name, o.created_by_role, o.created_at
  from public.overrides o
  where o.attendance_record_id = ar.id
  order by o.created_at desc, o.id desc
  limit 1
) ov on true;

grant select on public.effective_attendance_records to authenticated;

-- ---------------------------------------------------------------------
-- 5. Private Hash-Chained Immutable Audit Log
-- ---------------------------------------------------------------------
create table if not exists private.audit_log (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  org_id uuid not null,
  actor_id uuid,
  actor_name text not null,
  actor_role text not null,
  action text not null,
  target text not null,
  class_id uuid,
  session_id uuid,
  student_id uuid,
  old_value text,
  new_value text,
  reason text,
  created_at timestamptz not null default now(),
  prev_hash text not null,
  entry_hash text not null
);

create index if not exists idx_private_audit_org_seq
  on private.audit_log (org_id, seq desc);
create index if not exists idx_private_audit_session
  on private.audit_log (session_id) where session_id is not null;
create index if not exists idx_private_audit_student
  on private.audit_log (student_id) where student_id is not null;

-- Unexposed schema + strict privilege revokes
revoke all on private.audit_log from public, anon, authenticated;
revoke update, delete, truncate on private.audit_log from public, anon, authenticated, service_role;

drop trigger if exists trg_audit_log_no_update_delete on private.audit_log;
create trigger trg_audit_log_no_update_delete
  before update or delete on private.audit_log
  for each row execute function private.reject_immutable_mutation();

drop trigger if exists trg_audit_log_no_truncate on private.audit_log;
create trigger trg_audit_log_no_truncate
  before truncate on private.audit_log
  for each statement execute function private.reject_immutable_mutation();

-- Canonical SHA-256 hash builder for audit rows
create or replace function private.compute_audit_hash(
  p_seq bigint,
  p_org_id uuid,
  p_actor_id uuid,
  p_actor_name text,
  p_actor_role text,
  p_action text,
  p_target text,
  p_session_id uuid,
  p_student_id uuid,
  p_old_value text,
  p_new_value text,
  p_reason text,
  p_created_at timestamptz,
  p_prev_hash text
)
returns text
language sql
immutable
as $$
  select encode(
    digest(
      json_build_object(
        'seq', p_seq,
        'org_id', p_org_id::text,
        'actor_id', coalesce(p_actor_id::text, ''),
        'actor_name', p_actor_name,
        'actor_role', p_actor_role,
        'action', p_action,
        'target', p_target,
        'session_id', coalesce(p_session_id::text, ''),
        'student_id', coalesce(p_student_id::text, ''),
        'old_value', coalesce(p_old_value, ''),
        'new_value', coalesce(p_new_value, ''),
        'reason', coalesce(p_reason, ''),
        'created_at', to_char(p_created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
        'prev_hash', p_prev_hash
      )::text,
      'sha256'
    ),
    'hex'
  );
$$;

-- Serialized append helper (prevents concurrent hash-chain forks)
create or replace function private.append_audit_log(
  p_org_id uuid,
  p_actor_id uuid,
  p_actor_name text,
  p_actor_role text,
  p_action text,
  p_target text,
  p_class_id uuid default null,
  p_session_id uuid default null,
  p_student_id uuid default null,
  p_old_value text default null,
  p_new_value text default null,
  p_reason text default null
)
returns private.audit_log
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_prev_hash text;
  v_next_seq bigint;
  v_now timestamptz := clock_timestamp();
  v_entry_hash text;
  v_inserted private.audit_log;
begin
  -- Advisory transaction lock guarantees a strictly linear hash chain
  perform pg_advisory_xact_lock(hashtext('eduquench_audit_log_chain'));

  select al.entry_hash into v_prev_hash
  from private.audit_log al
  order by al.seq desc
  limit 1;

  if v_prev_hash is null then
    v_prev_hash := repeat('0', 64);
  end if;

  -- Draw the exact sequence value under the advisory lock so we compute the hash once
  -- and execute a single immutable INSERT (no UPDATE ever required).
  v_next_seq := nextval(pg_get_serial_sequence('private.audit_log', 'seq'));

  v_entry_hash := private.compute_audit_hash(
    v_next_seq,
    p_org_id,
    p_actor_id,
    p_actor_name,
    p_actor_role,
    p_action,
    p_target,
    p_session_id,
    p_student_id,
    p_old_value,
    p_new_value,
    p_reason,
    v_now,
    v_prev_hash
  );

  insert into private.audit_log (
    seq, org_id, actor_id, actor_name, actor_role, action, target,
    class_id, session_id, student_id, old_value, new_value, reason,
    created_at, prev_hash, entry_hash
  ) overriding system value values (
    v_next_seq, p_org_id, p_actor_id, p_actor_name, p_actor_role, p_action, p_target,
    p_class_id, p_session_id, p_student_id, p_old_value, p_new_value, p_reason,
    v_now, v_prev_hash, v_entry_hash
  )
  returning * into v_inserted;

  return v_inserted;
end;
$$;

revoke all on function private.append_audit_log(
  uuid, uuid, text, text, text, text, uuid, uuid, uuid, text, text, text
) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Helper: Verify caller can override attendance for a given class
--    Allows: system_admin, school_admin of org, or assigned teacher.
--    Explicitly excludes teaching assistants, students, and parents.
-- ---------------------------------------------------------------------
create or replace function private.get_override_actor_role(p_org_id uuid, p_class_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
begin
  if v_uid is null then
    return null;
  end if;

  -- System admin
  select 'system_admin' into v_role
  from public.memberships m
  where m.user_id = v_uid
    and m.role = 'system_admin'
  limit 1;
  if v_role is not null then
    return v_role;
  end if;

  -- School admin in this org
  select 'school_admin' into v_role
  from public.memberships m
  where m.user_id = v_uid
    and m.org_id = p_org_id
    and m.role = 'school_admin'
  limit 1;
  if v_role is not null then
    return v_role;
  end if;

  -- Assigned teacher for this class (not assistant)
  select 'teacher' into v_role
  from public.classes c
  where c.id = p_class_id
    and c.org_id = p_org_id
    and (
      c.teacher_id = v_uid
      or exists (
        select 1 from public.class_staff cs
        where cs.class_id = p_class_id
          and cs.user_id = v_uid
          and cs.role = 'teacher'
      )
    )
  limit 1;

  return v_role;
end;
$$;

revoke all on function private.get_override_actor_role(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. RPC: Create Teacher Override + Atomic Hash-Chained Audit Entry
-- ---------------------------------------------------------------------
create or replace function public.create_attendance_override(
  p_attendance_record_id uuid,
  p_new_status text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_rec public.attendance_records;
  v_actor_role text;
  v_actor_name text;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_prev_effective text;
  v_override public.overrides;
  v_audit private.audit_log;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_new_status not in (
    'verified_present', 'late', 'left_early', 'partial',
    'pending_review', 'excused', 'absent'
  ) then
    raise exception 'Invalid attendance status: %', p_new_status using errcode = '22023';
  end if;

  if char_length(v_reason) < 10 then
    raise exception 'Override reason must be at least 10 characters' using errcode = '22023';
  end if;

  if char_length(v_reason) > 500 then
    raise exception 'Override reason cannot exceed 500 characters' using errcode = '22023';
  end if;

  select * into v_rec
  from public.attendance_records
  where id = p_attendance_record_id;

  if not found then
    raise exception 'Attendance record not found' using errcode = 'P0002';
  end if;

  v_actor_role := private.get_override_actor_role(v_rec.org_id, v_rec.class_id);
  if v_actor_role is null then
    raise exception 'Only assigned teachers, school admins, or system admins may override attendance'
      using errcode = '42501';
  end if;

  select coalesce(p.full_name, 'Staff member') into v_actor_name
  from public.profiles p
  where p.id = v_uid;
  if v_actor_name is null then
    v_actor_name := 'Staff member';
  end if;

  -- Determine current effective status (latest override or original computed_status)
  select o.new_status into v_prev_effective
  from public.overrides o
  where o.attendance_record_id = v_rec.id
  order by o.created_at desc, o.id desc
  limit 1;
  v_prev_effective := coalesce(v_prev_effective, v_rec.computed_status);

  -- Append override row (NEVER modifies v_rec.computed_status)
  insert into public.overrides (
    org_id, class_id, session_id, attendance_record_id, student_id,
    computed_status, old_status, new_status, reason,
    created_by, created_by_name, created_by_role
  ) values (
    v_rec.org_id, v_rec.class_id, v_rec.session_id, v_rec.id, v_rec.student_id,
    v_rec.computed_status, v_prev_effective, p_new_status, v_reason,
    v_uid, v_actor_name, v_actor_role
  )
  returning * into v_override;

  -- Atomically write immutable hash-chained audit entry
  v_audit := private.append_audit_log(
    v_rec.org_id,
    v_uid,
    v_actor_name,
    v_actor_role,
    'attendance.override',
    format('%s (%s)', v_rec.student_name, v_rec.admission_no),
    v_rec.class_id,
    v_rec.session_id,
    v_rec.student_id,
    v_prev_effective,
    p_new_status,
    v_reason
  );

  return jsonb_build_object(
    'override_id', v_override.id,
    'attendance_record_id', v_rec.id,
    'computed_status', v_rec.computed_status,
    'old_status', v_prev_effective,
    'effective_status', v_override.new_status,
    'reason', v_override.reason,
    'created_by_name', v_override.created_by_name,
    'created_by_role', v_override.created_by_role,
    'created_at', v_override.created_at,
    'audit_seq', v_audit.seq,
    'audit_hash', v_audit.entry_hash
  );
end;
$$;

revoke all on function public.create_attendance_override(uuid, text, text) from public, anon;
grant execute on function public.create_attendance_override(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. RPC: Read-only Audit Log Viewer (school_admin & system_admin only)
-- ---------------------------------------------------------------------
create or replace function public.get_audit_log_entries(
  p_org_id uuid default null,
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  id uuid,
  seq bigint,
  org_id uuid,
  actor_id uuid,
  actor_name text,
  actor_role text,
  action text,
  target text,
  class_id uuid,
  session_id uuid,
  student_id uuid,
  old_value text,
  new_value text,
  reason text,
  created_at timestamptz,
  prev_hash text,
  entry_hash text
)
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_is_sys_admin boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select exists (
    select 1 from public.memberships m
    where m.user_id = v_uid and m.role = 'system_admin'
  ) into v_is_sys_admin;

  if not v_is_sys_admin then
    if p_org_id is null or not private.is_org_admin(p_org_id) then
      raise exception 'Only school admins and system admins can view the audit log'
        using errcode = '42501';
    end if;
  end if;

  return query
  select
    al.id, al.seq, al.org_id, al.actor_id, al.actor_name, al.actor_role,
    al.action, al.target, al.class_id, al.session_id, al.student_id,
    al.old_value, al.new_value, al.reason, al.created_at,
    al.prev_hash, al.entry_hash
  from private.audit_log al
  where (v_is_sys_admin and (p_org_id is null or al.org_id = p_org_id))
     or (not v_is_sys_admin and al.org_id = p_org_id)
  order by al.seq desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function public.get_audit_log_entries(uuid, integer, integer) from public, anon;
grant execute on function public.get_audit_log_entries(uuid, integer, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 9. RPC: Verify SHA-256 Audit Chain Integrity (admins only)
-- ---------------------------------------------------------------------
create or replace function public.verify_audit_chain(p_org_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_is_sys_admin boolean := false;
  v_expected_prev text := repeat('0', 64);
  v_checked integer := 0;
  v_row private.audit_log;
  v_computed text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select exists (
    select 1 from public.memberships m
    where m.user_id = v_uid and m.role = 'system_admin'
  ) into v_is_sys_admin;

  if not v_is_sys_admin then
    if p_org_id is null or not private.is_org_admin(p_org_id) then
      raise exception 'Only school admins and system admins can verify the audit chain'
        using errcode = '42501';
    end if;
  end if;

  -- Verify the complete global chain from genesis so no row can be skipped or altered
  for v_row in
    select * from private.audit_log order by seq asc
  loop
    v_checked := v_checked + 1;

    if v_row.prev_hash <> v_expected_prev then
      return jsonb_build_object(
        'valid', false,
        'checked', v_checked,
        'broken_at_seq', v_row.seq,
        'reason', 'prev_hash_mismatch'
      );
    end if;

    v_computed := private.compute_audit_hash(
      v_row.seq,
      v_row.org_id,
      v_row.actor_id,
      v_row.actor_name,
      v_row.actor_role,
      v_row.action,
      v_row.target,
      v_row.session_id,
      v_row.student_id,
      v_row.old_value,
      v_row.new_value,
      v_row.reason,
      v_row.created_at,
      v_row.prev_hash
    );

    if v_computed <> v_row.entry_hash then
      return jsonb_build_object(
        'valid', false,
        'checked', v_checked,
        'broken_at_seq', v_row.seq,
        'reason', 'entry_hash_mismatch'
      );
    end if;

    v_expected_prev := v_row.entry_hash;
  end loop;

  return jsonb_build_object(
    'valid', true,
    'checked', v_checked,
    'latest_hash', case when v_checked > 0 then v_expected_prev else null end
  );
end;
$$;

revoke all on function public.verify_audit_chain(uuid) from public, anon;
grant execute on function public.verify_audit_chain(uuid) to authenticated;
