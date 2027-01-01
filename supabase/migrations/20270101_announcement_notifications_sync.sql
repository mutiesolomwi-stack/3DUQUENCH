-- ---------------------------------------------------------------------
-- Upgrade send_scoped_announcement so every sent announcement persists
-- to public.notifications (triggering live Supabase Realtime delivery
-- on every recipient's dashboard), includes linked parents for class
-- announcements, deduplicates recipients, and validates recipient org
-- membership strictly on the server.
-- ---------------------------------------------------------------------

create or replace function public.send_scoped_announcement(
  p_org_id uuid,
  p_scope text, -- 'institution' | 'program' | 'class' | 'students' | 'parents'
  p_class_id uuid,
  p_recipient_ids uuid[],
  p_title text,
  p_body text,
  p_action_label text default null,
  p_action_target text default 'notifications'
)
returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_is_teacher boolean := false;
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_action_target text := coalesce(nullif(btrim(p_action_target), ''), 'notifications');
  v_target_user uuid;
  v_inserted integer := 0;
  v_has_approved boolean := false;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_org_id is null then
    raise exception 'Organization is required' using errcode = '22023';
  end if;

  if p_scope not in ('institution', 'program', 'class', 'students', 'parents') then
    raise exception 'Invalid announcement scope' using errcode = '22023';
  end if;

  if v_action_target not in ('dashboard', 'reports', 'chat', 'notifications') then
    v_action_target := 'notifications';
  end if;

  if char_length(v_title) < 3 or char_length(v_title) > 160 then
    raise exception 'Announcement title must be between 3 and 160 characters' using errcode = '22023';
  end if;

  if char_length(v_body) < 5 or char_length(v_body) > 2000 then
    raise exception 'Announcement message must be between 5 and 2000 characters' using errcode = '22023';
  end if;

  v_is_admin := private.is_org_admin(p_org_id) or exists (
    select 1 from public.memberships m where m.user_id = v_uid and m.role = 'system_admin'
  );

  if p_class_id is not null then
    select exists (
      select 1
      from public.classes c
      where c.id = p_class_id
        and c.org_id = p_org_id
        and (
          c.teacher_id = v_uid
          or c.assistant_id = v_uid
          or exists (
            select 1
            from public.class_staff cs
            where cs.class_id = p_class_id
              and cs.user_id = v_uid
          )
        )
    ) into v_is_teacher;
  end if;

  if p_scope = 'institution' and not v_is_admin then
    raise exception 'Only school or system admins can send institution-wide announcements'
      using errcode = '42501';
  end if;

  if not v_is_admin and not v_is_teacher then
    raise exception 'You are not authorized to send announcements to this group'
      using errcode = '42501';
  end if;

  -- Prevent duplicate delivery within the same hour for identical sender/title/target
  if p_scope = 'institution' then
    for v_target_user in
      select distinct m.user_id
      from public.memberships m
      where m.org_id = p_org_id
        and m.user_id <> v_uid
    loop
      insert into public.notifications (
        org_id, user_id, category, event_type, title, body, channel,
        action_label, action_target, created_by, idempotency_key
      ) values (
        p_org_id,
        v_target_user,
        'general',
        'announcement',
        v_title,
        v_body,
        'in_app',
        coalesce(nullif(btrim(p_action_label), ''), 'View announcement'),
        v_action_target,
        v_uid,
        format('ann:%s:inst:%s:%s:%s', p_org_id, v_target_user, md5(v_title || '|' || v_body), to_char(now(), 'YYYYMMDDHH24MI'))
      )
      on conflict (idempotency_key) where idempotency_key is not null do nothing;

      if found then
        v_inserted := v_inserted + 1;
      end if;
    end loop;

  elsif p_scope = 'class' and p_class_id is not null then
    select exists (
      select 1
      from public.enrollments e
      where e.class_id = p_class_id
        and e.org_id = p_org_id
        and e.status = 'approved'
    ) into v_has_approved;

    for v_target_user in
      with class_students as (
        select distinct e.student_id
        from public.enrollments e
        where e.class_id = p_class_id
          and e.org_id = p_org_id
          and (
            (v_has_approved and e.status = 'approved')
            or (not v_has_approved and e.status <> 'rejected')
          )
      ),
      linked_parents as (
        select distinct gsl.parent_id as user_id
        from public.guardian_student_links gsl
        join class_students cs on cs.student_id = gsl.student_id
        where gsl.org_id = p_org_id
        union
        select distinct pr.created_by_parent_id as user_id
        from public.profiles pr
        join class_students cs on cs.student_id = pr.id
        where pr.created_by_parent_id is not null
      ),
      all_recipients as (
        select student_id as user_id from class_students
        union
        select user_id from linked_parents
      )
      select distinct ar.user_id
      from all_recipients ar
      where ar.user_id is not null
        and ar.user_id <> v_uid
    loop
      insert into public.notifications (
        org_id, user_id, category, event_type, title, body, channel,
        action_label, action_target, class_id, created_by, idempotency_key
      ) values (
        p_org_id,
        v_target_user,
        'general',
        'announcement',
        v_title,
        v_body,
        'in_app',
        coalesce(nullif(btrim(p_action_label), ''), 'Open lesson'),
        v_action_target,
        p_class_id,
        v_uid,
        format('ann:%s:cls:%s:%s:%s', p_org_id, p_class_id, v_target_user, md5(v_title || '|' || v_body || '|' || to_char(now(), 'YYYYMMDDHH24MI')))
      )
      on conflict (idempotency_key) where idempotency_key is not null do nothing;

      if found then
        v_inserted := v_inserted + 1;
      end if;
    end loop;

  elsif p_recipient_ids is not null and array_length(p_recipient_ids, 1) > 0 then
    for v_target_user in
      select distinct r.uid
      from unnest(p_recipient_ids) as r(uid)
      where r.uid is not null
        and r.uid <> v_uid
        and (
          exists (
            select 1
            from public.memberships m
            where m.org_id = p_org_id
              and m.user_id = r.uid
          )
          or exists (
            select 1
            from public.guardian_student_links gsl
            where gsl.org_id = p_org_id
              and gsl.parent_id = r.uid
          )
        )
    loop
      insert into public.notifications (
        org_id, user_id, category, event_type, title, body, channel,
        action_label, action_target, class_id, created_by, idempotency_key
      ) values (
        p_org_id,
        v_target_user,
        'general',
        'announcement',
        v_title,
        v_body,
        'in_app',
        coalesce(nullif(btrim(p_action_label), ''), 'View announcement'),
        v_action_target,
        p_class_id,
        v_uid,
        format('ann:%s:%s:%s:%s', p_org_id, p_scope, v_target_user, md5(v_title || '|' || v_body || '|' || to_char(now(), 'YYYYMMDDHH24MI')))
      )
      on conflict (idempotency_key) where idempotency_key is not null do nothing;

      if found then
        v_inserted := v_inserted + 1;
      end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'recipients_notified', v_inserted);
end;
$$;

revoke all on function public.send_scoped_announcement(
  uuid, text, uuid, uuid[], text, text, text, text
) from public, anon;
grant execute on function public.send_scoped_announcement(
  uuid, text, uuid, uuid[], text, text, text, text
) to authenticated;

-- Ensure Realtime broadcasts new announcements immediately to recipient dashboards
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'notifications'
    ) then
      alter publication supabase_realtime add table public.notifications;
    end if;
  end if;
end $$;
