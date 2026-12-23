-- ============================================================================
-- Eduquench Migration: 20261223_invitation_links_approvals.sql
-- Feature: Invitation Links + Approval Queue (Access Control Gate)
-- Safe to re-run (idempotent). Run in Supabase SQL Editor.
-- Prerequisite: schema.sql + 20261223_school_class_session_setup.sql
-- ============================================================================

-- 1. Invitation Links table (stores SHA-256 token hash, NEVER the raw secret)
create table if not exists public.invitation_links (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  token_hash text not null unique,
  token_preview text not null,
  label text,
  expires_at timestamptz not null,
  max_uses int check (max_uses is null or max_uses > 0),
  uses_count int not null default 0 check (uses_count >= 0),
  revoked_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_invitation_links_class on public.invitation_links (class_id, org_id);
create index if not exists idx_invitation_links_hash on public.invitation_links (token_hash);
create index if not exists idx_invitation_links_active
  on public.invitation_links (class_id, expires_at)
  where revoked_at is null;

-- 2. Extend enrollments to support public invitation join requests & approval lifecycle
alter table public.enrollments
  add column if not exists student_name text,
  add column if not exists phone text,
  add column if not exists email text,
  add column if not exists admission_no text,
  add column if not exists rejection_reason text,
  add column if not exists invitation_link_id uuid references public.invitation_links (id) on delete set null,
  add column if not exists reviewed_by uuid references public.profiles (id) on delete set null,
  add column if not exists reviewed_at timestamptz;

-- Allow unauthenticated invitation requests before a student creates an auth profile
alter table public.enrollments
  alter column student_id drop not null;

-- Expand status check constraint to include 'rejected'
alter table public.enrollments
  drop constraint if exists enrollments_status_check;

alter table public.enrollments
  add constraint enrollments_status_check
  check (status in ('pending', 'approved', 'rejected'));

-- Prevent duplicate active requests for the same phone number in the same class
create unique index if not exists idx_enrollments_unique_phone_class
  on public.enrollments (class_id, phone)
  where phone is not null and status in ('pending', 'approved');

create index if not exists idx_enrollments_queue
  on public.enrollments (org_id, class_id, status, requested_at desc);

-- Backfill display details on existing enrollment rows
update public.enrollments e
set
  student_name = coalesce(e.student_name, p.full_name),
  phone = coalesce(e.phone, p.phone),
  email = coalesce(e.email, p.email),
  admission_no = coalesce(e.admission_no, p.admission_no)
from public.profiles p
where e.student_id = p.id
  and (e.student_name is null or e.admission_no is null);

-- 3. Row Level Security on invitation_links
alter table public.invitation_links enable row level security;

drop policy if exists "staff read class invitation links" on public.invitation_links;
create policy "staff read class invitation links"
  on public.invitation_links for select to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

drop policy if exists "staff create class invitation links" on public.invitation_links;
create policy "staff create class invitation links"
  on public.invitation_links for insert to authenticated
  with check (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

drop policy if exists "staff update class invitation links" on public.invitation_links;
create policy "staff update class invitation links"
  on public.invitation_links for update to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  )
  with check (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

-- 4. Tighten enrollments RLS: students read own ONLY; only org admin / assigned class staff read & review
drop policy if exists "students read own enrollments or staff read org" on public.enrollments;
create policy "students read own enrollments or staff read org"
  on public.enrollments for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

drop policy if exists "staff update class enrollments" on public.enrollments;
create policy "staff update class enrollments"
  on public.enrollments for update to authenticated
  using (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  )
  with check (
    (select private.is_org_admin(org_id))
    or (select private.is_class_staff(class_id))
  );

-- Note: Anon and Students have NO direct INSERT or UPDATE policies on enrollments
-- or invitation_links. All public link validation and request submission goes
-- through tightly scoped security-definer RPCs below.

-- 5. Helper: normalize Kenyan phone number to +254XXXXXXXXX
create or replace function private.normalize_ke_phone(p_phone text)
returns text
language plpgsql
immutable
as $$
declare
  v_clean text := regexp_replace(coalesce(p_phone, ''), '\s+|-', '', 'g');
begin
  if v_clean ~ '^\+254[17]\d{8}$' then
    return v_clean;
  elsif v_clean ~ '^254[17]\d{8}$' then
    return '+' || v_clean;
  elsif v_clean ~ '^0[17]\d{8}$' then
    return '+254' || substring(v_clean from 2);
  end if;
  return v_clean;
end;
$$;

-- 6. Public RPC: validate invitation token and return minimal non-sensitive preview
create or replace function public.get_invitation_preview(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_hash text;
  v_link public.invitation_links;
  v_class public.classes;
  v_org public.organizations;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('valid', false, 'reason', 'not_found');
  end if;

  v_hash := encode(digest(trim(p_token), 'sha256'), 'hex');

  select * into v_link
  from public.invitation_links
  where token_hash = v_hash
  limit 1;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'not_found');
  end if;

  if v_link.revoked_at is not null then
    return jsonb_build_object('valid', false, 'reason', 'revoked');
  end if;

  if v_link.expires_at <= now() then
    return jsonb_build_object('valid', false, 'reason', 'expired');
  end if;

  if v_link.max_uses is not null and v_link.uses_count >= v_link.max_uses then
    return jsonb_build_object('valid', false, 'reason', 'max_uses_reached');
  end if;

  select * into v_class from public.classes where id = v_link.class_id limit 1;
  select * into v_org from public.organizations where id = v_link.org_id limit 1;

  if v_class.id is null or v_class.archived_at is not null then
    return jsonb_build_object('valid', false, 'reason', 'class_unavailable');
  end if;

  return jsonb_build_object(
    'valid', true,
    'link_id', v_link.id,
    'org_id', v_org.id,
    'school_name', v_org.name,
    'class_id', v_class.id,
    'class_title', v_class.title,
    'subject', v_class.subject,
    'academic_level', v_class.academic_level,
    'schedule_summary', v_class.schedule_summary,
    'expires_at', v_link.expires_at,
    'uses_remaining', case when v_link.max_uses is null then null else greatest(0, v_link.max_uses - v_link.uses_count) end
  );
end;
$$;

revoke all on function public.get_invitation_preview(text) from public;
grant execute on function public.get_invitation_preview(text) to anon, authenticated;

-- 7. Public RPC: submit a PENDING enrollment request via a valid invitation token
create or replace function public.submit_invitation_request(
  p_token text,
  p_full_name text,
  p_phone text,
  p_email text default null,
  p_admission_no text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_hash text;
  v_link public.invitation_links;
  v_phone text := private.normalize_ke_phone(p_phone);
  v_name text := trim(coalesce(p_full_name, ''));
  v_adm text := upper(trim(coalesce(p_admission_no, '')));
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_enrollment public.enrollments;
  v_class public.classes;
  v_prev_hash text;
  v_audit_hash text;
begin
  if length(v_name) < 2 then
    return jsonb_build_object('ok', false, 'message', 'Enter your full name.');
  end if;

  if v_phone !~ '^\+254[17]\d{8}$' then
    return jsonb_build_object('ok', false, 'message', 'Enter a valid Kenyan phone number (+254...).');
  end if;

  if length(v_adm) < 2 then
    return jsonb_build_object('ok', false, 'message', 'Enter your school admission number.');
  end if;

  v_hash := encode(digest(trim(coalesce(p_token, '')), 'sha256'), 'hex');

  -- Lock link row to enforce max_uses atomically
  select * into v_link
  from public.invitation_links
  where token_hash = v_hash
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'message', 'This invitation link is invalid.');
  end if;

  if v_link.revoked_at is not null then
    return jsonb_build_object('ok', false, 'message', 'This invitation link has been revoked.');
  end if;

  if v_link.expires_at <= now() then
    return jsonb_build_object('ok', false, 'message', 'This invitation link has expired.');
  end if;

  if v_link.max_uses is not null and v_link.uses_count >= v_link.max_uses then
    return jsonb_build_object('ok', false, 'message', 'This invitation link has reached its maximum number of uses.');
  end if;

  select * into v_class from public.classes where id = v_link.class_id limit 1;
  if v_class.id is null or v_class.archived_at is not null then
    return jsonb_build_object('ok', false, 'message', 'This class is no longer accepting requests.');
  end if;

  if exists (
    select 1 from public.enrollments
    where class_id = v_link.class_id
      and phone = v_phone
      and status in ('pending', 'approved')
  ) then
    return jsonb_build_object('ok', false, 'message', 'A request with this phone number already exists for this class.');
  end if;

  insert into public.enrollments (
    org_id,
    class_id,
    student_id,
    student_name,
    phone,
    email,
    admission_no,
    status,
    entitlement_status,
    invitation_link_id,
    requested_at
  )
  values (
    v_link.org_id,
    v_link.class_id,
    auth.uid(),
    v_name,
    v_phone,
    v_email,
    v_adm,
    'pending',
    'unpaid',
    v_link.id,
    now()
  )
  returning * into v_enrollment;

  update public.invitation_links
  set uses_count = uses_count + 1
  where id = v_link.id;

  select hash into v_prev_hash
  from public.audit_log
  where org_id = v_link.org_id
  order by seq desc
  limit 1;

  v_prev_hash := coalesce(v_prev_hash, '000000000000000000000000');
  v_audit_hash := encode(digest(v_prev_hash || v_enrollment.id::text || 'enrollment.requested', 'sha256'), 'hex');

  insert into public.audit_log (
    org_id, actor_name, actor_role, action, target, new_value, reason, prev_hash, hash
  )
  values (
    v_link.org_id,
    v_name,
    'student',
    'enrollment.requested',
    v_name || ' (' || v_adm || ') · ' || v_class.title,
    'pending approval',
    'Submitted via invitation link ' || v_link.token_preview,
    v_prev_hash,
    v_audit_hash
  );

  return jsonb_build_object(
    'ok', true,
    'enrollment_id', v_enrollment.id,
    'status', 'pending',
    'message', 'Request submitted. Your teacher or School Admin must approve it before M-Pesa payment.'
  );
end;
$$;

revoke all on function public.submit_invitation_request(text, text, text, text, text) from public;
grant execute on function public.submit_invitation_request(text, text, text, text, text) to anon, authenticated;

-- 8. Staff RPC: Approve or Reject an enrollment request with audit log entry
create or replace function public.review_enrollment_request(
  p_enrollment_id uuid,
  p_decision text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_enr public.enrollments;
  v_actor_name text;
  v_class_title text;
  v_prev_hash text;
  v_audit_hash text;
begin
  if v_uid is null then
    raise exception 'Authentication required.';
  end if;

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision. Must be approved or rejected.';
  end if;

  select * into v_enr from public.enrollments where id = p_enrollment_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Enrollment request not found.');
  end if;

  if not (private.is_org_admin(v_enr.org_id) or private.is_class_staff(v_enr.class_id)) then
    raise exception 'Only School Admins or assigned Teachers can review requests for this class.';
  end if;

  select full_name into v_actor_name from public.profiles where id = v_uid limit 1;
  select title into v_class_title from public.classes where id = v_enr.class_id limit 1;

  update public.enrollments
  set
    status = p_decision,
    reviewed_by = v_uid,
    reviewed_at = now(),
    rejection_reason = case when p_decision = 'rejected' then nullif(trim(coalesce(p_reason, '')), '') else null end
  where id = p_enrollment_id;

  select hash into v_prev_hash
  from public.audit_log
  where org_id = v_enr.org_id
  order by seq desc
  limit 1;

  v_prev_hash := coalesce(v_prev_hash, '000000000000000000000000');
  v_audit_hash := encode(digest(v_prev_hash || p_enrollment_id::text || p_decision, 'sha256'), 'hex');

  insert into public.audit_log (
    org_id, actor_name, actor_role, action, target, old_value, new_value, reason, prev_hash, hash
  )
  values (
    v_enr.org_id,
    coalesce(v_actor_name, 'Staff'),
    case when private.is_org_admin(v_enr.org_id) then 'school_admin' else 'teacher' end,
    'enrollment.' || p_decision,
    coalesce(v_enr.student_name, 'Student') || ' · ' || coalesce(v_class_title, 'Class'),
    v_enr.status,
    p_decision,
    nullif(trim(coalesce(p_reason, '')), ''),
    v_prev_hash,
    v_audit_hash
  );

  return jsonb_build_object(
    'ok', true,
    'status', p_decision,
    'message', case
      when p_decision = 'approved' then 'Student approved. They can now proceed to M-Pesa payment.'
      else 'Request rejected.'
    end
  );
end;
$$;

revoke all on function public.review_enrollment_request(uuid, text, text) from public, anon;
grant execute on function public.review_enrollment_request(uuid, text, text) to authenticated;
