-- =============================================================================
-- Eduquench Migration: School Admin Account Application & Approval Gate
-- -----------------------------------------------------------------------------
-- Ensures anyone applying to create a new School Admin account creates a
-- `pending` school organization with applicant details attached, notifies

-- platform System Admins, prevents self-approval via a DB trigger, and exposes
-- `review_school_application()` restricted strictly to System Admins.
-- =============================================================================

alter table public.organizations
  add column if not exists applicant_user_id uuid references auth.users(id) on delete set null,
  add column if not exists applicant_name text,
  add column if not exists applicant_email text,
  add column if not exists applicant_phone text,
  add column if not exists approved_by uuid references auth.users(id) on delete set null,
  add column if not exists approved_at timestamptz,
  add column if not exists rejection_reason text;

-- Ensure public.notifications exists (idempotent; matches 20261223_reports_and_notifications.sql)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null default 'general' check (
    category in ('payments', 'classes', 'attendance', 'general', 'security')
  ),
  event_type text not null default 'general.announcement',
  title text not null check (char_length(btrim(title)) between 2 and 160),
  body text not null check (char_length(btrim(body)) between 2 and 2000),
  channel text not null default 'in_app' check (
    channel in ('in_app', 'email', 'push', 'sms', 'whatsapp')
  ),
  critical boolean not null default false,
  is_read boolean not null default false,
  read_at timestamptz,
  action_label text,
  action_target text,
  class_id uuid references public.classes(id) on delete set null,
  session_id uuid references public.sessions(id) on delete set null,
  payment_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  idempotency_key text,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_notifications_idempotency
  on public.notifications (idempotency_key)
  where idempotency_key is not null;
create index if not exists idx_notifications_user_unread
  on public.notifications (user_id, is_read, created_at desc);
create index if not exists idx_notifications_org_created
  on public.notifications (org_id, created_at desc);
create index if not exists idx_notifications_category
  on public.notifications (user_id, category, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "users read own notifications" on public.notifications;
create policy "users read own notifications"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_system_admin()));

drop policy if exists "users mark own notifications read" on public.notifications;
create policy "users mark own notifications read"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on table public.notifications to service_role;
grant select, update on table public.notifications to authenticated;
revoke insert, delete, truncate on public.notifications from public, anon, authenticated;

-- Prevent anyone other than a System Admin (or service_role) from changing an
-- organization's approval status, approved_by, or approved_at.
create or replace function public.prevent_self_org_status_change()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if (
    new.status is distinct from old.status
    or new.approved_by is distinct from old.approved_by
    or new.approved_at is distinct from old.approved_at
  ) then
    if coalesce(auth.role(), '') <> 'service_role'
      and auth.uid() is not null
      and not coalesce(private.is_system_admin(), false)
    then
      raise exception 'Only a System Admin can approve or change a school account status.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_self_org_status_change on public.organizations;
create trigger trg_prevent_self_org_status_change
  before update on public.organizations
  for each row
  execute function public.prevent_self_org_status_change();

-- Authoritative RPC for System Admins to approve or decline/suspend a school application.
create or replace function public.review_school_application(
  p_org_id uuid,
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
  v_org record;
  v_decision text := lower(btrim(coalesce(p_decision, '')));
  v_clean_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_target_user uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not coalesce(private.is_system_admin(), false) then
    raise exception 'Only a System Admin can approve or decline school applications.'
      using errcode = '42501';
  end if;

  if v_decision not in ('approved', 'suspended') then
    raise exception 'Decision must be approved or suspended.' using errcode = '22023';
  end if;

  select * into v_org from public.organizations where id = p_org_id;
  if not found then
    raise exception 'School application not found.' using errcode = 'P0002';
  end if;

  update public.organizations
  set
    status = v_decision,
    approved_by = case when v_decision = 'approved' then v_uid else approved_by end,
    approved_at = case when v_decision = 'approved' then now() else approved_at end,
    rejection_reason = case when v_decision = 'suspended' then v_clean_reason else null end
  where id = p_org_id;

  -- Keep profiles.approved in sync for the applicant and all school_admin members
  update public.profiles
  set approved = (v_decision = 'approved')
  where id = v_org.applicant_user_id
     or id in (
       select m.user_id from public.memberships m
       where m.org_id = p_org_id and m.role = 'school_admin'
     );

  -- Notify the applicant (and any school_admin members of the school)
  for v_target_user in
    select distinct u_id from (
      select v_org.applicant_user_id as u_id where v_org.applicant_user_id is not null
      union
      select m.user_id as u_id from public.memberships m
      where m.org_id = p_org_id and m.role = 'school_admin'
    ) targets
  loop
    insert into public.notifications (
      org_id, user_id, title, body, channel, category, event_type, critical, is_read
    ) values (
      p_org_id,
      v_target_user,
      case when v_decision = 'approved'
        then 'School account approved!'
        else 'School account application declined'
      end,
      case when v_decision = 'approved'
        then format('%s has been approved. You now have full School Admin access.', v_org.name)
        else format('%s was not approved.%s', v_org.name, case when v_clean_reason is not null then ' Reason: ' || v_clean_reason else '' end)
      end,
      'in_app',
      'security',
      case when v_decision = 'approved' then 'security.school_approved' else 'security.school_declined' end,
      true,
      false
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'org_id', p_org_id,
    'status', v_decision,
    'approved_at', case when v_decision = 'approved' then now() else null end
  );
end;
$$;

revoke all on function public.review_school_application(uuid, text, text) from public, anon;
grant execute on function public.review_school_application(uuid, text, text) to authenticated;

-- Update complete_role_signup so new school_admin applications capture applicant details,
-- always start as pending, and notify System Admins for approval.
create or replace function public.complete_role_signup(
  p_role text,
  p_full_name text,
  p_phone text,
  p_school_name text default null,
  p_county text default null,
  p_admission_no text default null,
  p_is_minor boolean default false,
  p_guardian_name text default null,
  p_guardian_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_role text := lower(btrim(coalesce(p_role, '')));
  v_name text := btrim(coalesce(p_full_name, ''));
  v_email text;
  v_org_id uuid;
  v_sys_admin_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if v_role = 'system_admin' then
    raise exception 'System Admin accounts cannot be self-registered.' using errcode = '42501';
  end if;

  if v_role not in ('student', 'parent', 'teacher', 'assistant', 'school_admin') then
    raise exception 'Invalid sign-up role specified.' using errcode = '22023';
  end if;

  if char_length(v_name) < 2 then
    raise exception 'Full name is required.' using errcode = '22023';
  end if;

  v_email := coalesce(
    nullif(lower(btrim(coalesce(auth.jwt() ->> 'email', ''))), ''),
    (select nullif(lower(btrim(u.email)), '') from auth.users u where u.id = v_uid),
    ''
  );

  if v_role = 'school_admin' then
    if btrim(coalesce(p_school_name, '')) = '' then
      raise exception 'School name is required for School Admin registration.'
        using errcode = '22023';
    end if;

    insert into public.organizations (
      name, county, short_code, short_code_type, status, brand_label,
      applicant_user_id, applicant_name, applicant_email, applicant_phone
    )
    values (
      btrim(p_school_name),
      coalesce(nullif(btrim(p_county), ''), 'Nairobi'),
      'PEND-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
      'Paybill',
      'pending',
      btrim(p_school_name),
      v_uid,
      v_name,
      v_email,
      btrim(coalesce(p_phone, ''))
    )
    returning id into v_org_id;

    -- Notify all System Admins of the new pending school application
    if to_regclass('public.notifications') is not null then
      for v_sys_admin_id in
        select distinct user_id from public.memberships where role = 'system_admin'
      loop
        insert into public.notifications (
          org_id, user_id, title, body, channel, category, event_type, critical, is_read
        ) values (
          v_org_id,
          v_sys_admin_id,
          'New school account application',
          format('%s (%s) applied to register %s (%s County). Approval required before access.',
            v_name, v_email, btrim(p_school_name), coalesce(nullif(btrim(p_county), ''), 'Nairobi')),
          'in_app',
          'security',
          'security.school_application',
          true,
          false
        );
      end loop;
    end if;
  else
    if p_school_name is not null and btrim(p_school_name) <> '' then
      select c.org_id into v_org_id
      from public.classes c
      where upper(c.invite_code) = upper(btrim(p_school_name))
      limit 1;
    end if;

    if v_org_id is null and p_school_name is not null and btrim(p_school_name) <> '' then
      select id into v_org_id
      from public.organizations
      where lower(name) like '%' || lower(btrim(p_school_name)) || '%'
      order by created_at asc
      limit 1;
    end if;

    if v_org_id is null then
      select id into v_org_id
      from public.organizations
      where status in ('approved', 'active')
      order by created_at asc
      limit 1;
    end if;
  end if;

  if v_org_id is null then
    raise exception 'No school organization found. Please provide a valid school name or class invite code.'
      using errcode = '22023';
  end if;

  insert into public.profiles (
    id, full_name, phone, email, admission_no, is_minor, guardian_name, guardian_phone, guardian_consent_at
  ) values (
    v_uid,
    v_name,
    btrim(coalesce(p_phone, '')),
    v_email,
    nullif(upper(btrim(coalesce(p_admission_no, ''))), ''),
    coalesce(p_is_minor, false),
    nullif(btrim(coalesce(p_guardian_name, '')), ''),
    nullif(btrim(coalesce(p_guardian_phone, '')), ''),
    case when coalesce(p_is_minor, false) then now() else null end
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    phone = case when excluded.phone <> '' then excluded.phone else public.profiles.phone end,
    email = coalesce(nullif(public.profiles.email, ''), excluded.email),
    admission_no = coalesce(excluded.admission_no, public.profiles.admission_no),
    is_minor = excluded.is_minor,
    guardian_name = coalesce(excluded.guardian_name, public.profiles.guardian_name),
    guardian_phone = coalesce(excluded.guardian_phone, public.profiles.guardian_phone),
    guardian_consent_at = coalesce(public.profiles.guardian_consent_at, excluded.guardian_consent_at);

  insert into public.memberships (user_id, org_id, role)
  values (v_uid, v_org_id, v_role)
  on conflict (user_id, org_id, role) do nothing;

  return jsonb_build_object(
    'ok', true,
    'user_id', v_uid,
    'org_id', v_org_id,
    'role', v_role,
    'school_status', case when v_role = 'school_admin' then 'pending' else 'approved' end
  );
end;
$$;

revoke all on function public.complete_role_signup(
  text, text, text, text, text, text, boolean, text, text
) from public, anon;
grant execute on function public.complete_role_signup(
  text, text, text, text, text, text, boolean, text, text
) to authenticated;

-- Backfill approved = true for school admins whose organization is already approved
update public.profiles p
set approved = true
where p.approved is distinct from true
  and (
    exists (
      select 1 from public.organizations o
      where o.status = 'approved' and o.applicant_user_id = p.id
    )
    or exists (
      select 1
      from public.memberships m
      join public.organizations o on o.id = m.org_id
      where m.user_id = p.id
        and m.role = 'school_admin'
        and o.status = 'approved'
    )
  );

notify pgrst, 'reload schema';
