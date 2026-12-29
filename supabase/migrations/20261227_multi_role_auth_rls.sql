-- =====================================================================
-- Eduquench — Multi-Role Sign-Up & Membership Security Guard
-- Non-destructive migration aligned with existing org_id / memberships RLS
--
-- Security guarantees:
--   • Clients can NEVER self-assign `system_admin`.
--   • Roles live authoritatively in `public.memberships (user_id, org_id, role)`.
--   • School Admin sign-ups create a `pending` organization awaiting
--     System Admin approval before activation.
--   • One user may hold multiple memberships across roles/schools.
-- =====================================================================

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
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_org_id uuid;
  v_role text := lower(btrim(coalesce(p_role, '')));
  v_name text := btrim(coalesce(p_full_name, ''));
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if v_role = 'system_admin' then
    raise exception 'System Admin accounts can only be provisioned by an existing System Admin.'
      using errcode = '42501';
  end if;

  if v_role not in ('student', 'teacher', 'school_admin', 'parent') then
    raise exception 'Invalid sign-up role specified.' using errcode = '22023';
  end if;

  if char_length(v_name) < 2 then
    raise exception 'Full name is required.' using errcode = '22023';
  end if;

  -- Resolve or create organization record
  if v_role = 'school_admin' then
    if btrim(coalesce(p_school_name, '')) = '' then
      raise exception 'School name is required for School Admin registration.'
        using errcode = '22023';
    end if;

    insert into public.organizations (
      name, county, short_code, short_code_type, status, brand_label
    )
    values (
      btrim(p_school_name),
      coalesce(nullif(btrim(p_county), ''), 'Nairobi'),
      'PEND-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
      'Paybill',
      'pending',
      btrim(p_school_name)
    )
    returning id into v_org_id;
  else
    -- 1. Try matching a class invite code (e.g. SHA-M9E)
    if p_school_name is not null and btrim(p_school_name) <> '' then
      select c.org_id into v_org_id
      from public.classes c
      where upper(c.invite_code) = upper(btrim(p_school_name))
      limit 1;
    end if;

    -- 2. Try matching school name
    if v_org_id is null and p_school_name is not null and btrim(p_school_name) <> '' then
      select id into v_org_id
      from public.organizations
      where lower(name) like '%' || lower(btrim(p_school_name)) || '%'
      order by created_at asc
      limit 1;
    end if;

    -- 3. Fall back to the first approved/active school if none matched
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

  -- Upsert profile record (without trusting user_metadata for roles)
  insert into public.profiles (
    id, full_name, phone, email, admission_no, is_minor, guardian_name, guardian_phone, guardian_consent_at
  ) values (
    v_uid,
    v_name,
    btrim(coalesce(p_phone, '')),
    coalesce(
      nullif(lower(btrim(coalesce(auth.jwt() ->> 'email', ''))), ''),
      (select nullif(lower(btrim(u.email)), '') from auth.users u where u.id = v_uid),
      ''
    ),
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

  -- Create membership row authoritatively
  insert into public.memberships (user_id, org_id, role)
  values (v_uid, v_org_id, v_role)
  on conflict (user_id, org_id, role) do nothing;

  return jsonb_build_object(
    'ok', true,
    'user_id', v_uid,
    'org_id', v_org_id,
    'role', v_role
  );
end;
$$;

revoke all on function public.complete_role_signup(
  text, text, text, text, text, text, boolean, text, text
) from public, anon;
grant execute on function public.complete_role_signup(
  text, text, text, text, text, text, boolean, text, text
) to authenticated;

notify pgrst, 'reload schema';
