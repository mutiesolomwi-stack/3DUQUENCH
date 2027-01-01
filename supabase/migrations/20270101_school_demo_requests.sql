-- =============================================================================
-- Eduquench Migration: School Demo Requests & System Admin Notifications
-- -----------------------------------------------------------------------------
-- Stores public school demo booking requests submitted from the landing page,
-- restricts direct reads/updates strictly to platform System Admins, enables
-- Supabase Realtime for instant dashboard visibility, and provides a validated
-- SECURITY DEFINER RPC (`submit_school_demo_request`) that saves the request
-- and notifies every System Admin inside `public.notifications`.
-- =============================================================================

create table if not exists public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  school_name text not null check (char_length(btrim(school_name)) between 2 and 160),
  contact_name text not null check (char_length(btrim(contact_name)) between 2 and 120),
  contact_role text not null check (char_length(btrim(contact_role)) between 2 and 80),
  phone text not null check (char_length(btrim(phone)) between 9 and 24),
  email text not null check (char_length(btrim(email)) between 5 and 180),
  student_count text not null check (char_length(btrim(student_count)) between 2 and 40),
  billing_model text not null check (char_length(btrim(billing_model)) between 2 and 80),
  notes text,
  status text not null default 'new' check (
    status in ('new', 'contacted', 'scheduled', 'converted', 'archived')
  ),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_demo_requests_status_created
  on public.demo_requests (status, created_at desc);

create index if not exists idx_demo_requests_created_at
  on public.demo_requests (created_at desc);

alter table public.demo_requests enable row level security;

drop policy if exists "system admins read demo requests" on public.demo_requests;
create policy "system admins read demo requests"
  on public.demo_requests for select to authenticated
  using (coalesce((select private.is_system_admin()), false));

drop policy if exists "system admins update demo requests" on public.demo_requests;
create policy "system admins update demo requests"
  on public.demo_requests for update to authenticated
  using (coalesce((select private.is_system_admin()), false))
  with check (coalesce((select private.is_system_admin()), false));

grant select, insert, update, delete on table public.demo_requests to service_role;
grant select, update on table public.demo_requests to authenticated;
revoke insert, delete, truncate on table public.demo_requests from public, anon, authenticated;

-- Keep updated_at current on updates
create or replace function public.touch_demo_requests_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_touch_demo_requests_updated_at on public.demo_requests;
create trigger trg_touch_demo_requests_updated_at
  before update on public.demo_requests
  for each row
  execute function public.touch_demo_requests_updated_at();

-- Enable Supabase Realtime so System Admins see new bookings instantly
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.demo_requests;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;

-- Validated fallback RPC for environments without a Node service-role backend.
-- Saves the demo request and creates an in-app notification for every System Admin.
create or replace function public.submit_school_demo_request(
  p_school_name text,
  p_contact_name text,
  p_contact_role text,
  p_phone text,
  p_email text,
  p_student_count text,
  p_billing_model text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school text := btrim(coalesce(p_school_name, ''));
  v_contact text := btrim(coalesce(p_contact_name, ''));
  v_role text := btrim(coalesce(p_contact_role, ''));
  v_phone text := regexp_replace(coalesce(p_phone, ''), '\s+', '', 'g');
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_students text := btrim(coalesce(p_student_count, ''));
  v_model text := btrim(coalesce(p_billing_model, ''));
  v_notes text := nullif(left(btrim(coalesce(p_notes, '')), 1000), '');
  v_demo_id uuid;
  v_created_at timestamptz;
  v_fallback_org_id uuid;
  v_admin record;
  v_notified_count integer := 0;
begin
  if char_length(v_school) < 2 or char_length(v_school) > 160 then
    raise exception 'Please enter a valid school or programme name.' using errcode = '22023';
  end if;
  if char_length(v_contact) < 2 or char_length(v_contact) > 120 then
    raise exception 'Please enter the contact person''s name.' using errcode = '22023';
  end if;
  if v_phone !~ '^(?:\+254|254|0)[17]\d{8}$' then
    raise exception 'Please enter a valid Kenyan mobile number.' using errcode = '22023';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Please enter a valid email address.' using errcode = '22023';
  end if;
  if v_role = '' or char_length(v_role) > 80 then
    v_role := 'Principal / Deputy';
  end if;
  if v_students = '' or char_length(v_students) > 40 then
    v_students := '150–400';
  end if;
  if v_model = '' or char_length(v_model) > 80 then
    v_model := 'School term subscription';
  end if;

  -- Basic burst dedupe: prevent identical spam submissions within 60 seconds
  if exists (
    select 1
    from public.demo_requests
    where lower(email) = v_email
      and lower(school_name) = lower(v_school)
      and created_at > now() - interval '60 seconds'
  ) then
    raise exception 'A demo request for this school was just submitted. Please wait a minute before trying again.'
      using errcode = '22023';
  end if;

  if v_phone ~ '^0[17]\d{8}$' then
    v_phone := '+254' || substr(v_phone, 2);
  elsif v_phone ~ '^254[17]\d{8}$' then
    v_phone := '+' || v_phone;
  end if;

  insert into public.demo_requests (
    school_name, contact_name, contact_role, phone, email, student_count, billing_model, notes, status
  ) values (
    v_school, v_contact, v_role, v_phone, v_email, v_students, v_model, v_notes, 'new'
  )
  returning id, created_at into v_demo_id, v_created_at;

  -- Notify every platform System Admin
  if to_regclass('public.notifications') is not null then
    select id into v_fallback_org_id
    from public.organizations
    order by created_at asc
    limit 1;

    for v_admin in
      select distinct on (m.user_id) m.user_id, m.org_id
      from public.memberships m
      where m.role = 'system_admin'
      order by m.user_id, m.created_at asc
    loop
      if coalesce(v_admin.org_id, v_fallback_org_id) is not null then
        insert into public.notifications (
          org_id,
          user_id,
          title,
          body,
          channel,
          category,
          event_type,
          action_label,
          action_target,
          critical,
          is_read,
          idempotency_key
        ) values (
          coalesce(v_admin.org_id, v_fallback_org_id),
          v_admin.user_id,
          'New school demo request',
          format(
            '%s — %s (%s) requested a walkthrough (%s learners · %s). Phone: %s · Email: %s.%s',
            v_school,
            v_contact,
            v_role,
            v_students,
            v_model,
            v_phone,
            v_email,
            case when v_notes is not null then ' Notes: ' || left(v_notes, 240) else '' end
          ),
          'in_app',
          'general',
          'demo.requested',
          'Review demo',
          'dashboard',
          true,
          false,
          format('demo_request:%s:%s', v_demo_id, v_admin.user_id)
        )
        on conflict (idempotency_key) where idempotency_key is not null do nothing;

        v_notified_count := v_notified_count + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_demo_id,
    'created_at', v_created_at,
    'notified_count', v_notified_count
  );
end;
$$;

revoke all on function public.submit_school_demo_request(
  text, text, text, text, text, text, text, text
) from public;
grant execute on function public.submit_school_demo_request(
  text, text, text, text, text, text, text, text
) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
