-- =============================================================================
-- Eduquench Migration: 20261231_link_parent_student_payments.sql
-- Purpose: Link payments, enrollments, and entitlements across BOTH Parent and
--          Student accounts so paying from either account shows "Lesson paid"
--          on the Parent dashboard and unlocks automatically on the Student dashboard.
-- Safe to re-run (fully idempotent). Run in Supabase Dashboard → SQL Editor.
-- =============================================================================

-- 1. Ensure optional descriptive columns exist on public.payments & public.enrollments
alter table public.payments
  add column if not exists class_title text,
  add column if not exists payer_name text,
  add column if not exists student_name text,
  add column if not exists access_link text;

alter table public.enrollments
  add column if not exists student_name text,
  add column if not exists admission_no text,
  add column if not exists access_code text,
  add column if not exists class_level text,
  add column if not exists enrolled_by_parent_id uuid references public.profiles(id) on delete set null,
  add column if not exists reviewed_by text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists rejection_reason text;

-- Allow 'rejected' in enrollments.status check constraint if needed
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
end $$;

-- 2. Backfill guardian check to cover both guardian_student_links and created_by_parent_id
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_guardian_of(target_student_id uuid)
returns boolean
language sql
security definer
set search_path = public, private
stable
as $$
  select exists (
    select 1 from public.guardian_student_links gsl
    where gsl.parent_id = (select auth.uid())
      and gsl.student_id = target_student_id
  )
  or exists (
    select 1 from public.profiles p
    where p.id = target_student_id
      and p.created_by_parent_id = (select auth.uid())
  );
$$;

revoke all on function private.is_guardian_of(uuid) from public, anon;
grant execute on function private.is_guardian_of(uuid) to authenticated;

-- 3. Backfill enrollments from confirmed payments where missing or still unpaid
--    (DISTINCT ON avoids ERROR 21000 when a student has multiple payments for the same class)
insert into public.enrollments (org_id, class_id, student_id, status, entitlement_status, entitlement_expires_at, access_code)
select distinct on (p.class_id, p.student_id)
  p.org_id,
  p.class_id,
  p.student_id,
  'approved',
  case
    when p.plan_type <> 'per_session' and p.expires_at is not null then 'partial'
    else 'paid'
  end,
  p.expires_at,
  p.access_code
from public.payments p
where p.status = 'confirmed'
  and (p.expires_at is null or p.expires_at > now())
order by
  p.class_id,
  p.student_id,
  case when p.plan_type <> 'per_session' and p.expires_at is not null then 1 else 0 end asc,
  p.expires_at desc nulls first,
  p.created_at desc,
  p.id desc
on conflict (class_id, student_id) do update
set
  status = 'approved',
  entitlement_status = case
    when public.enrollments.entitlement_status in ('paid', 'exempt') then public.enrollments.entitlement_status
    else excluded.entitlement_status
  end,
  entitlement_expires_at = coalesce(excluded.entitlement_expires_at, public.enrollments.entitlement_expires_at),
  access_code = coalesce(excluded.access_code, public.enrollments.access_code);

-- 4. Enable RLS & refresh linked SELECT policies for Student + Parent + Staff
alter table public.payments enable row level security;
alter table public.enrollments enable row level security;
alter table public.entitlements enable row level security;
alter table public.payment_intents enable row level security;

drop policy if exists "students read own enrollments" on public.enrollments;
create policy "students read own enrollments"
  on public.enrollments for select to authenticated
  using (student_id = (select auth.uid()));

drop policy if exists "parents read linked child enrollments" on public.enrollments;
create policy "parents read linked child enrollments"
  on public.enrollments for select to authenticated
  using (
    (select private.is_guardian_of(student_id))
    or enrolled_by_parent_id = (select auth.uid())
  );

drop policy if exists "students read own payments" on public.payments;
create policy "students read own payments"
  on public.payments for select to authenticated
  using (student_id = (select auth.uid()));

drop policy if exists "parents read linked child payments" on public.payments;
create policy "parents read linked child payments"
  on public.payments for select to authenticated
  using (
    (select private.is_guardian_of(student_id))
    or payer_id = (select auth.uid())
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

-- 5. Grants (strictly read-only for clients on billing tables; server writes via service_role)
grant select on table public.payments, public.enrollments, public.entitlements, public.payment_intents to authenticated;
grant select, insert, update, delete on table public.payments, public.enrollments, public.entitlements, public.payment_intents to service_role;

-- 6. Enable Supabase Realtime propagation across Parent & Student devices
do $$
declare
  v_table text;
  v_tables text[] := array['payments', 'enrollments', 'entitlements', 'payment_intents', 'guardian_student_links', 'notifications'];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  foreach v_table in array v_tables loop
    if exists (
      select 1 from information_schema.tables
      where table_schema = 'public' and table_name = v_table
    ) then
      execute format('alter table public.%I replica identity full', v_table);
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
