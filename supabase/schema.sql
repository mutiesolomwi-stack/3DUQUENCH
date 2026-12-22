-- ============================================================================
-- Eduquench — Supabase Postgres Schema, RLS, Auto-Profile Trigger & Seed Data
-- Copy and paste this entire script into:
--   Supabase Dashboard -> SQL Editor -> New query -> Run
-- Safe to re-run (idempotent).
-- ============================================================================

create extension if not exists pgcrypto;

-- Private schema for RLS helpers and tamper-resistant triggers
create schema if not exists private;

-- 1. Organizations (Multi-tenant root)
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  county text not null,
  short_code text not null unique,
  short_code_type text not null check (short_code_type in ('Paybill', 'Till')),
  status text not null default 'pending' check (status in ('approved', 'pending', 'suspended')),
  brand_label text not null,
  accent_hex text not null default '#0B3D91',
  commission_pct numeric(5, 2) not null default 4.5,
  sms_budget_kes numeric(12, 2) not null default 12000,
  sms_spent_kes numeric(12, 2) not null default 0,
  whatsapp_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. User Profiles (1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  admission_no text,
  learner_upi text,
  guardian_name text,
  guardian_phone text,
  guardian_consent_at timestamptz,
  is_minor boolean not null default false,
  registered_device text,
  device_id text,
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

-- 3. Memberships (Roles live here, NEVER in editable user_metadata)
create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null check (
    role in ('student', 'teacher', 'assistant', 'school_admin', 'system_admin', 'parent')
  ),
  created_at timestamptz not null default now(),
  unique (org_id, user_id, role)
);

-- 4. Classes / Courses
create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  period_name text not null,
  program_name text not null,
  title text not null,
  cohort text not null,
  type text not null check (type in ('one_off', 'weekly', 'multi_week', 'bootcamp')),
  teacher_id uuid references public.profiles (id),
  assistant_id uuid references public.profiles (id),
  schedule_summary text not null,
  fee_full_kes numeric(12, 2) not null default 0,
  fee_per_session_kes numeric(12, 2) not null default 0,
  fee_monthly_kes numeric(12, 2) not null default 0,
  fee_installment_kes numeric(12, 2) not null default 0,
  invite_code text unique not null,
  meeting_platform text not null default 'google_meet' check (
    meeting_platform in ('google_meet', 'microsoft_teams', 'zoom', 'custom_link')
  ),
  meeting_url text,
  rules jsonb not null default '{
    "minPresencePct": 75,
    "lateThresholdMinutes": 20,
    "earlyDepartureMinutes": 20,
    "disconnectGraceMinutes": 10,
    "requiredChecksPassed": 2,
    "rotatingCodeSeconds": 30,
    "strictMode": true,
    "optionalSelfieCheck": false,
    "recordingCountsAsAttendance": true
  }'::jsonb,
  created_at timestamptz not null default now()
);

-- 5. Sessions
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  title text not null,
  topic text,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  duration_minutes int not null default 75,
  status text not null default 'scheduled' check (
    status in ('scheduled', 'live', 'closed', 'cancelled', 'rescheduled')
  ),
  window_open boolean not null default false,
  window_opened_at timestamptz,
  session_secret text not null default encode(gen_random_bytes(16), 'hex'),
  meeting_platform text not null default 'google_meet',
  meeting_url text,
  recording_url text,
  checks_sent int not null default 0
);

-- 6. Enrollments
create table if not exists public.enrollments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('approved', 'pending')),
  entitlement_status text not null default 'unpaid' check (
    entitlement_status in ('paid', 'partial', 'exempt', 'unpaid', 'late_pending')
  ),
  entitlement_expires_at timestamptz,
  access_code_hash text,
  exemption_reason text,
  requested_at timestamptz not null default now(),
  unique (class_id, student_id)
);

-- 7. Attendance Records (one per student per session)
create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz,
  left_at timestamptz,
  minutes_present int not null default 0,
  late_minutes int not null default 0,
  left_early_minutes int not null default 0,
  code_verified boolean not null default false,
  checks_sent int not null default 0,
  checks_passed int not null default 0,
  device_matched boolean not null default false,
  computed_status text not null default 'absent',
  override_status text,
  override_reason text,
  override_by uuid references public.profiles (id),
  override_at timestamptz,
  status text not null default 'absent',
  confidence text not null default 'low' check (confidence in ('high', 'medium', 'low')),
  unique (session_id, student_id)
);

-- 8. Payments (Daraja receipts are strictly unique)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  payer_id uuid references public.profiles (id),
  payer_phone text not null,
  student_id uuid not null references public.profiles (id),
  paid_for_other boolean not null default false,
  plan_type text not null check (plan_type in ('full_course', 'per_session', 'monthly', 'installment')),
  amount_kes numeric(12, 2) not null,
  commission_kes numeric(12, 2) not null,
  school_share_kes numeric(12, 2) not null,
  mpesa_receipt text unique not null,
  status text not null default 'confirmed' check (
    status in ('confirmed', 'pending', 'unmatched', 'refund_requested', 'refund_teacher_approved', 'refunded')
  ),
  access_code text not null,
  refund_reason text,
  created_at timestamptz not null default now(),
  expires_at timestamptz
);

-- 9. Review Requests (connection issues, device changes, late payments, joins)
create table if not exists public.review_requests (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  session_id uuid references public.sessions (id) on delete set null,
  student_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in ('connection_issue', 'device_change', 'late_payment', 'join_request')),
  detail text not null,
  meta_value text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  resolved_by uuid references public.profiles (id),
  resolved_at timestamptz,
  resolution_note text,
  created_at timestamptz not null default now()
);

-- 10. Class Chat Messages
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  channel text not null check (channel in ('announcements', 'discussion', 'private_teacher')),
  author_id uuid not null references public.profiles (id) on delete cascade,
  recipient_teacher_id uuid references public.profiles (id),
  body text not null,
  attachment_name text,
  pinned boolean not null default false,
  created_at timestamptz not null default now()
);

-- 11. Verifiable Certificates
create table if not exists public.certificates (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  code text unique not null,
  student_id uuid not null references public.profiles (id) on delete cascade,
  class_title text not null,
  period_label text not null,
  status text not null default 'valid' check (status in ('valid', 'revoked')),
  guardian_consented boolean not null default false,
  attendance_pct int not null,
  issued_at timestamptz not null default now()
);

-- 12. Immutable Hash-Chained Audit Log (Insert-only; no role can edit or delete)
create table if not exists public.audit_log (
  seq bigint generated always as identity primary key,
  id uuid unique not null default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  actor_name text not null,
  actor_role text not null,
  action text not null,
  target text not null,
  old_value text,
  new_value text,
  reason text,
  prev_hash text not null,
  hash text not null,
  created_at timestamptz not null default now()
);

create or replace function private.reject_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Eduquench audit_log is strictly append-only.';
end;
$$;

drop trigger if exists audit_log_no_mutation on public.audit_log;
create trigger audit_log_no_mutation
  before update or delete on public.audit_log
  for each row execute function private.reject_audit_mutation();

-- Auto-create profile row when a user signs up via Supabase Auth
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
declare
  default_org uuid;
begin
  insert into public.profiles (
    id,
    full_name,
    email,
    phone,
    admission_no,
    is_minor,
    guardian_name,
    guardian_phone,
    guardian_consent_at,
    approved
  )
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.email,
    new.raw_user_meta_data ->> 'phone',
    new.raw_user_meta_data ->> 'admission_no',
    coalesce((new.raw_user_meta_data ->> 'is_minor')::boolean, false),
    new.raw_user_meta_data ->> 'guardian_name',
    new.raw_user_meta_data ->> 'guardian_phone',
    case
      when coalesce((new.raw_user_meta_data ->> 'is_minor')::boolean, false) then now()
      else null
    end,
    false
  )
  on conflict (id) do nothing;

  select id into default_org from public.organizations where short_code = '522533' limit 1;
  if default_org is not null then
    insert into public.memberships (org_id, user_id, role)
    values (default_org, new.id, 'student')
    on conflict (org_id, user_id, role) do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Helpful Indexes for RLS Performance
create index if not exists idx_memberships_user_org on public.memberships (user_id, org_id);
create index if not exists idx_classes_org on public.classes (org_id);
create index if not exists idx_sessions_org_class on public.sessions (org_id, class_id);
create index if not exists idx_attendance_org_student on public.attendance_records (org_id, student_id);
create index if not exists idx_payments_org_student on public.payments (org_id, student_id);
create index if not exists idx_audit_org on public.audit_log (org_id, seq desc);

-- Private RLS helper functions
create or replace function private.is_org_member(target_org uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1 from public.memberships
    where org_id = target_org and user_id = (select auth.uid())
  );
$$;

create or replace function private.is_org_admin_or_teacher(target_org uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1 from public.memberships
    where org_id = target_org
      and user_id = (select auth.uid())
      and role in ('teacher', 'assistant', 'school_admin', 'system_admin')
  );
$$;

-- Enable Row Level Security on every exposed table
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.classes enable row level security;
alter table public.sessions enable row level security;
alter table public.enrollments enable row level security;
alter table public.attendance_records enable row level security;
alter table public.payments enable row level security;
alter table public.review_requests enable row level security;
alter table public.chat_messages enable row level security;
alter table public.certificates enable row level security;
alter table public.audit_log enable row level security;

-- Core Tenant Policies (idempotent)
drop policy if exists "members read own organizations" on public.organizations;
create policy "members read own organizations"
  on public.organizations for select to authenticated
  using ((select private.is_org_member(id)));

drop policy if exists "users read own profile" on public.profiles;
create policy "users read own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists "users update own profile" on public.profiles;
create policy "users update own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists "users insert own profile" on public.profiles;
create policy "users insert own profile"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists "users read own memberships" on public.memberships;
create policy "users read own memberships"
  on public.memberships for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "members read org classes" on public.classes;
create policy "members read org classes"
  on public.classes for select to authenticated
  using ((select private.is_org_member(org_id)));

drop policy if exists "members read org sessions" on public.sessions;
create policy "members read org sessions"
  on public.sessions for select to authenticated
  using ((select private.is_org_member(org_id)));

drop policy if exists "students read own enrollments or staff read org" on public.enrollments;
create policy "students read own enrollments or staff read org"
  on public.enrollments for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin_or_teacher(org_id))
  );

drop policy if exists "students read own attendance or staff read org" on public.attendance_records;
create policy "students read own attendance or staff read org"
  on public.attendance_records for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin_or_teacher(org_id))
  );

drop policy if exists "students read own payments or staff read org" on public.payments;
create policy "students read own payments or staff read org"
  on public.payments for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin_or_teacher(org_id))
  );

drop policy if exists "students read own reviews or staff read org" on public.review_requests;
create policy "students read own reviews or staff read org"
  on public.review_requests for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_org_admin_or_teacher(org_id))
  );

drop policy if exists "students submit own review requests" on public.review_requests;
create policy "students submit own review requests"
  on public.review_requests for insert to authenticated
  with check (
    student_id = (select auth.uid())
    and (select private.is_org_member(org_id))
  );

drop policy if exists "members read class chat" on public.chat_messages;
create policy "members read class chat"
  on public.chat_messages for select to authenticated
  using (
    (select private.is_org_member(org_id))
    and (
      channel <> 'private_teacher'
      or author_id = (select auth.uid())
      or (select private.is_org_admin_or_teacher(org_id))
    )
  );

drop policy if exists "members post class chat" on public.chat_messages;
create policy "members post class chat"
  on public.chat_messages for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (select private.is_org_member(org_id))
  );

drop policy if exists "public verify valid certificate codes" on public.certificates;
create policy "public verify valid certificate codes"
  on public.certificates for select to anon, authenticated
  using (true);

drop policy if exists "admins read org audit log" on public.audit_log;
create policy "admins read org audit log"
  on public.audit_log for select to authenticated
  using ((select private.is_org_admin_or_teacher(org_id)));

-- Seed Starter Organizations & Term 1 Classes
insert into public.organizations (name, county, short_code, short_code_type, status, brand_label, accent_hex, commission_pct, sms_budget_kes, sms_spent_kes, whatsapp_enabled)
values
  ('Starehe Horizon Academy', 'Nairobi', '522533', 'Paybill', 'approved', 'Starehe Horizon', '#0B3D91', 4.5, 12000, 3480, true),
  ('Kisumu Lakeview Secondary', 'Kisumu', '842910', 'Till', 'pending', 'Lakeview Sec', '#0F7F9E', 4.5, 6000, 0, false)
on conflict (short_code) do nothing;

insert into public.classes (org_id, period_name, program_name, title, cohort, type, schedule_summary, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes, invite_code, meeting_platform, meeting_url)
select
  o.id,
  'Term 1, 2027',
  'Grade 9 Revision Programme',
  'Grade 9 East — Mathematics',
  'Junior Secondary · Stream East',
  'multi_week',
  'Mon & Wed · 4:00 PM – 5:15 PM EAT',
  2400, 250, 900, 1200,
  'SHA-M9E',
  'google_meet',
  'https://meet.google.com/edu-math-g9e'
from public.organizations o
where o.short_code = '522533'
on conflict (invite_code) do nothing;

insert into public.classes (org_id, period_name, program_name, title, cohort, type, schedule_summary, fee_full_kes, fee_per_session_kes, fee_monthly_kes, fee_installment_kes, invite_code, meeting_platform, meeting_url)
select
  o.id,
  'Term 1, 2027',
  'Form 3 Sciences Bootcamp',
  'Form 3 — Chemistry Practical Prep',
  'Senior Secondary · Cohort B',
  'bootcamp',
  'Tue & Thu · 5:00 PM – 6:15 PM EAT',
  3000, 300, 1100, 1500,
  'SHA-C3B',
  'microsoft_teams',
  'https://teams.microsoft.com/l/meetup-join/edu-chem-f3'
from public.organizations o
where o.short_code = '522533'
on conflict (invite_code) do nothing;
