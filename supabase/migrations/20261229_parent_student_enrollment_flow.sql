-- ============================================================================
-- Eduquench — Parent-First Student Enrollment, Courses, Entitlements & RLS
-- Safe, idempotent migration aligned with existing schema.sql
--
-- Tables added / extended:
--   • public.organizations          (public read for school dropdown on sign-up)
--   • public.profiles               (adds student_invite_code, class_level, created_by_parent_id)
--   • public.guardian_student_links (authoritative parent ↔ student mapping)
--   • public.payment_intents        (M-Pesa / Daraja checkout records)
--   • public.entitlements           (explicit lesson/course access grants after payment)
--
-- RPCs added:
--   • public.list_registered_schools()         (safe anon/auth dropdown list)
--   • public.complete_parent_signup(...)       (parent sign-up w/ existing OR manual school)
--   • public.complete_role_signup(...)         (unchanged compatibility)
--
-- Security guarantees:
--   • Parents can ONLY view and pay for their own linked children.
--   • Students can ONLY view their own enrollments, lessons, attendance, payments, and alerts.
--   • Students CANNOT self-mark enrollments as paid — only confirmed server payments grant entitlements.
--   • School Admin / System Admin roles remain strictly protected.
-- ============================================================================

create extension if not exists pgcrypto;
create schema if not exists private;

-- 1. Extend public.profiles for student invite code username & class level
alter table public.profiles
  add column if not exists student_invite_code text,
  add column if not exists class_level text,
  add column if not exists created_by_parent_id uuid references public.profiles (id) on delete set null;

create unique index if not exists idx_profiles_student_invite_code_unique
  on public.profiles (upper(student_invite_code))
  where student_invite_code is not null;

-- 2. Extend public.enrollments with class_level & parent metadata
alter table public.enrollments
  add column if not exists class_level text,
  add column if not exists enrolled_by_parent_id uuid references public.profiles (id) on delete set null;

-- Allow 'rejected' status on enrollments if existing check only had approved/pending
do $$
begin
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.enrollments'::regclass
      and conname = 'enrollments_status_check'
  ) then
    alter table public.enrollments drop constraint enrollments_status_check;
  end if;
  alter table public.enrollments
    add constraint enrollments_status_check check (status in ('approved', 'pending', 'rejected'));
exception
  when others then null;
end;
$$;

-- 3. Authoritative Parent ↔ Student relationship table
create table if not exists public.guardian_student_links (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  parent_id uuid not null references public.profiles (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  relationship text not null default 'parent' check (relationship in ('parent', 'guardian')),
  consent_verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (parent_id, student_id)
);

create index if not exists idx_gsl_parent on public.guardian_student_links (parent_id);
create index if not exists idx_gsl_student on public.guardian_student_links (student_id);
create index if not exists idx_gsl_org on public.guardian_student_links (org_id);

-- 4. Payment intents & authoritative lesson entitlements (server-managed)
create table if not exists public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  payer_id uuid references public.profiles (id) on delete set null,
  student_id uuid not null references public.profiles (id) on delete cascade,
  class_ids uuid[] not null default '{}',
  plan_type text not null check (plan_type in ('full_course', 'per_session', 'monthly', 'installment')),
  amount_kes numeric(12, 2) not null check (amount_kes >= 0),
  payer_phone text not null,
  mpesa_checkout_request_id text unique,
  mpesa_receipt text unique,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'failed', 'cancelled')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create table if not exists public.entitlements (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  payment_id uuid references public.payments (id) on delete set null,
  status text not null default 'active' check (status in ('active', 'partial', 'exempt', 'expired', 'revoked')),
  granted_at timestamptz not null default now(),
  expires_at timestamptz,
  unique (student_id, class_id)
);

-- 5. Helper: Is the current user a verified guardian of this student?
create or replace function private.is_guardian_of(target_student_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.guardian_student_links gsl
    where gsl.parent_id = (select auth.uid())
      and gsl.student_id = target_student_id
  );
$$;

-- 6. Helper: Safe school directory RPC for the Parent Sign-Up dropdown
create or replace function public.list_registered_schools()
returns table (
  id uuid,
  name text,
  county text,
  status text
)
language sql
security definer
set search_path = public
stable
as $$
  select o.id, o.name, o.county, o.status
  from public.organizations o
  where o.status in ('approved', 'pending')
  order by case when o.status = 'approved' then 0 else 1 end, o.name asc;
$$;

revoke all on function public.list_registered_schools() from public;
grant execute on function public.list_registered_schools() to anon, authenticated;

-- 7. Atomic Parent Sign-Up RPC (supports picking an existing school OR typing a new school name)
create or replace function public.complete_parent_signup(
  p_full_name text,
  p_phone text,
  p_org_id uuid default null,
  p_manual_school_name text default null,
  p_county text default 'Nairobi'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid := p_org_id;
  v_name text := btrim(coalesce(p_full_name, ''));
  v_manual_school text := btrim(coalesce(p_manual_school_name, ''));
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if char_length(v_name) < 2 then
    raise exception 'Full name is required.' using errcode = '22023';
  end if;

  if v_org_id is not null then
    select id into v_org_id from public.organizations where id = v_org_id;
  end if;

  if v_org_id is null and v_manual_school <> '' then
    select id into v_org_id
    from public.organizations
    where lower(name) = lower(v_manual_school)
    limit 1;

    if v_org_id is null then
      insert into public.organizations (
        name, county, short_code, short_code_type, status, brand_label
      ) values (
        v_manual_school,
        coalesce(nullif(btrim(p_county), ''), 'Nairobi'),
        'PEND-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
        'Paybill',
        'pending',
        v_manual_school
      )
      returning id into v_org_id;
    end if;
  end if;

  if v_org_id is null then
    raise exception 'Please select a registered school or enter your school name.'
      using errcode = '22023';
  end if;

  insert into public.profiles (id, full_name, phone, email, approved)
  values (
    v_uid,
    v_name,
    btrim(coalesce(p_phone, '')),
    coalesce(
      nullif(lower(btrim(coalesce(auth.jwt() ->> 'email', ''))), ''),
      (select nullif(lower(btrim(u.email)), '') from auth.users u where u.id = v_uid),
      ''
    ),
    true
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone = case when excluded.phone <> '' then excluded.phone else public.profiles.phone end,
    email = coalesce(nullif(public.profiles.email, ''), excluded.email);

  insert into public.memberships (user_id, org_id, role)
  values (v_uid, v_org_id, 'parent')
  on conflict (user_id, org_id, role) do nothing;

  return jsonb_build_object(
    'ok', true,
    'user_id', v_uid,
    'org_id', v_org_id,
    'role', 'parent'
  );
end;
$$;

revoke all on function public.complete_parent_signup(text, text, uuid, text, text) from public, anon;
grant execute on function public.complete_parent_signup(text, text, uuid, text, text) to authenticated;

-- 8. Row Level Security on new tables + parent read-only policies
alter table public.guardian_student_links enable row level security;
alter table public.payment_intents enable row level security;
alter table public.entitlements enable row level security;

drop policy if exists "parents read own child links" on public.guardian_student_links;
create policy "parents read own child links"
  on public.guardian_student_links for select to authenticated
  using (
    parent_id = (select auth.uid())
    or student_id = (select auth.uid())
    or (select private.is_org_admin_or_teacher(org_id))
  );

drop policy if exists "parents and students read own entitlements" on public.entitlements;
create policy "parents and students read own entitlements"
  on public.entitlements for select to authenticated
  using (
    student_id = (select auth.uid())
    or (select private.is_guardian_of(student_id))
    or (select private.is_org_admin_or_teacher(org_id))
  );

drop policy if exists "parents read own payment intents" on public.payment_intents;
create policy "parents read own payment intents"
  on public.payment_intents for select to authenticated
  using (
    payer_id = (select auth.uid())
    or student_id = (select auth.uid())
    or (select private.is_guardian_of(student_id))
    or (select private.is_org_admin_or_teacher(org_id))
  );

-- Extend parent read-only access on core tables strictly to linked children
drop policy if exists "parents read linked child profile" on public.profiles;
create policy "parents read linked child profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_guardian_of(id)));

drop policy if exists "parents read linked child enrollments" on public.enrollments;
create policy "parents read linked child enrollments"
  on public.enrollments for select to authenticated
  using ((select private.is_guardian_of(student_id)));

drop policy if exists "parents read linked child attendance" on public.attendance_records;
create policy "parents read linked child attendance"
  on public.attendance_records for select to authenticated
  using ((select private.is_guardian_of(student_id)));

drop policy if exists "parents read linked child payments" on public.payments;
create policy "parents read linked child payments"
  on public.payments for select to authenticated
  using ((select private.is_guardian_of(student_id)) or payer_id = (select auth.uid()));

-- Ensure explicit least-privilege grants (RLS still restricts every row)
grant select on public.memberships to authenticated;
grant select on public.guardian_student_links to authenticated;
grant select on public.payment_intents to authenticated;
grant select on public.entitlements to authenticated;

grant select, insert, update, delete on public.memberships to service_role;
grant select, insert, update, delete on public.guardian_student_links to service_role;
grant select, insert, update, delete on public.payment_intents to service_role;
grant select, insert, update, delete on public.entitlements to service_role;

-- Revoke direct client writes to server-managed billing/link tables
revoke insert, update, delete on public.guardian_student_links from anon, authenticated;
revoke insert, update, delete on public.payment_intents from anon, authenticated;
revoke insert, update, delete on public.entitlements from anon, authenticated;

notify pgrst, 'reload schema';
