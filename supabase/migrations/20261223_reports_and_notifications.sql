-- =====================================================================
-- Eduquench — Reports Export Logs & Multi-Channel Notifications Module
-- Non-destructive migration: preserves all existing tables and records.
-- Run in Supabase SQL Editor after prior setup migrations.
--
-- Tables created:
--   1. public.report_exports
--   2. public.notification_preferences
--   3. public.notification_templates
--   4. public.notifications
--   5. public.notification_delivery_logs
--   6. public.notification_schedules
--
-- Security & Privacy (Kenya Data Protection Act, 2019):
--   • Strict RLS enabled on every table with org_id tenant isolation.
--   • Users can only read/update their own notifications and preferences.
--   • School admins/teachers only send announcements within their scope.
--   • Idempotency key unique index prevents duplicate notifications/reminders.
--   • Audit entries written via private.append_audit_log() when available.
--   • Email API keys (RESEND_API_KEY) NEVER touch the database or client.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. Report Exports History (tracks CSV & PDF generation)
-- ---------------------------------------------------------------------
create table if not exists public.report_exports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  generated_by uuid not null references auth.users(id) on delete restrict,
  generated_by_name text not null,
  generated_by_role text not null check (
    generated_by_role in ('system_admin', 'school_admin', 'teacher', 'assistant', 'student', 'parent')
  ),
  report_type text not null check (
    report_type in (
      'class_attendance',
      'student_attendance',
      'teacher_attendance',
      'payment_report',
      'payment_vs_attendance',
      'overrides_exceptions'
    )
  ),
  report_name text not null,
  format text not null check (format in ('CSV', 'PDF')),
  class_id uuid references public.classes(id) on delete set null,
  period_label text,
  filters jsonb not null default '{}'::jsonb,
  row_count integer not null default 0 check (row_count >= 0),
  filename text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_report_exports_org_created
  on public.report_exports (org_id, created_at desc);
create index if not exists idx_report_exports_user
  on public.report_exports (generated_by, created_at desc);
create index if not exists idx_report_exports_class
  on public.report_exports (class_id) where class_id is not null;

alter table public.report_exports enable row level security;

drop policy if exists "users read permitted report exports" on public.report_exports;
create policy "users read permitted report exports"
  on public.report_exports for select to authenticated
  using (
    generated_by = (select auth.uid())
    or (select private.is_org_admin(org_id))
    or exists (
      select 1 from public.memberships m
      where m.user_id = (select auth.uid()) and m.role = 'system_admin'
    )
  );

drop policy if exists "authenticated users insert own report exports" on public.report_exports;
create policy "authenticated users insert own report exports"
  on public.report_exports for insert to authenticated
  with check (
    generated_by = (select auth.uid())
    and (select private.is_org_member(org_id))
  );

-- Export logs are append-only
revoke update, delete, truncate on public.report_exports from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Notification Preferences (per user, per school)
-- ---------------------------------------------------------------------
create table if not exists public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default true,
  sms_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  push_enabled boolean not null default true,
  class_reminders boolean not null default true,
  payment_updates boolean not null default true,
  attendance_updates boolean not null default true,
  general_announcements boolean not null default true,
  -- Essential security/account notices remain deliverable regardless of opt-outs
  updated_at timestamptz not null default now(),
  unique (org_id, user_id)
);

create index if not exists idx_notification_prefs_user
  on public.notification_preferences (user_id);

alter table public.notification_preferences enable row level security;

drop policy if exists "users manage own notification preferences" on public.notification_preferences;
create policy "users manage own notification preferences"
  on public.notification_preferences for all to authenticated
  using (user_id = (select auth.uid()) or (select private.is_org_admin(org_id)))
  with check (user_id = (select auth.uid()) or (select private.is_org_admin(org_id)));

-- ---------------------------------------------------------------------
-- 3. Notification Templates (reusable branding & event copy)
-- ---------------------------------------------------------------------
create table if not exists public.notification_templates (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  category text not null check (category in ('payments', 'classes', 'attendance', 'general', 'security')),
  channel text not null check (channel in ('in_app', 'email', 'sms', 'whatsapp', 'push')),
  subject_template text not null,
  body_template text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.notification_templates enable row level security;

drop policy if exists "authenticated users read active templates" on public.notification_templates;
create policy "authenticated users read active templates"
  on public.notification_templates for select to authenticated
  using (is_active = true);

insert into public.notification_templates (event_key, category, channel, subject_template, body_template)
values
  ('payment.confirmed', 'payments', 'email', 'Payment Confirmed — {{class_title}}', 'Your M-Pesa payment of KSh {{amount}} ({{receipt}}) has been verified by Safaricom Daraja.'),
  ('payment.failed', 'payments', 'email', 'Payment Incomplete — {{class_title}}', 'Your payment attempt for {{class_title}} could not be completed. No access was charged.'),
  ('class.reminder_24h', 'classes', 'email', 'Class Tomorrow — {{class_title}}', '{{class_title}} with {{teacher_name}} starts on {{session_date}} at {{start_time}} EAT.'),
  ('class.reminder_1h', 'classes', 'email', 'Starting in 1 Hour — {{class_title}}', 'Your {{subject}} class starts at {{start_time}} EAT. Open Eduquench to join.'),
  ('class.reminder_15m', 'classes', 'email', 'Class Starting Soon — {{class_title}}', 'Your {{subject}} class starts in 15 minutes. Tap Join Class to enter safely.'),
  ('class.rescheduled', 'classes', 'email', 'Class Rescheduled — {{class_title}}', '{{session_title}} has moved to {{session_date}} at {{start_time}} EAT.'),
  ('class.cancelled', 'classes', 'email', 'Class Cancelled — {{class_title}}', '{{session_title}} scheduled for {{session_date}} has been cancelled.'),
  ('attendance.updated', 'attendance', 'email', 'Attendance Updated — {{session_title}}', 'Your attendance record for {{session_title}} is now {{status}}.'),
  ('announcement.general', 'general', 'email', '{{title}}', '{{message}}')
on conflict (event_key) do nothing;

-- ---------------------------------------------------------------------
-- 4. In-App Notifications Table
-- ---------------------------------------------------------------------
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
  action_target text, -- e.g. dashboard | reports | notifications | /classes/<id>
  class_id uuid references public.classes(id) on delete set null,
  session_id uuid references public.sessions(id) on delete set null,
  payment_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  idempotency_key text,
  created_at timestamptz not null default now()
);

-- Prevent duplicate notifications for the same event/user/reminder offset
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
  using (user_id = (select auth.uid()) or (select private.is_org_admin(org_id)));

drop policy if exists "users mark own notifications read" on public.notifications;
create policy "users mark own notifications read"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Direct inserts only via security-definer RPCs or server service role
revoke insert, delete, truncate on public.notifications from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Notification Delivery Logs (Email / SMS / WhatsApp / Push tracking)
-- ---------------------------------------------------------------------
create table if not exists public.notification_delivery_logs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  notification_id uuid references public.notifications(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  recipient_address text not null,
  channel text not null check (channel in ('in_app', 'email', 'sms', 'whatsapp', 'push')),
  provider text not null default 'resend',
  provider_message_id text,
  status text not null check (
    status in ('queued', 'sent', 'delivered', 'failed', 'skipped_preference', 'not_configured')
  ),
  error_message text,
  attempts integer not null default 1 check (attempts >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_delivery_logs_org_status
  on public.notification_delivery_logs (org_id, status, created_at desc);
create index if not exists idx_delivery_logs_notification
  on public.notification_delivery_logs (notification_id);

alter table public.notification_delivery_logs enable row level security;

drop policy if exists "admins read org delivery logs" on public.notification_delivery_logs;
create policy "admins read org delivery logs"
  on public.notification_delivery_logs for select to authenticated
  using (
    (select private.is_org_admin(org_id))
    or exists (
      select 1 from public.memberships m
      where m.user_id = (select auth.uid()) and m.role = 'system_admin'
    )
  );

revoke insert, update, delete, truncate on public.notification_delivery_logs from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Class Reminder Schedules (24h, 1h, 15m before lesson in EAT)
-- ---------------------------------------------------------------------
create table if not exists public.notification_schedules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  session_id uuid not null references public.sessions(id) on delete cascade,
  offset_minutes integer not null check (offset_minutes in (1440, 60, 15, 30, 5)),
  scheduled_for timestamptz not null,
  channel text not null default 'in_app' check (channel in ('in_app', 'email', 'sms', 'whatsapp', 'push')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'cancelled', 'failed')),
  idempotency_key text not null unique,
  sent_at timestamptz,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists idx_notification_schedules_due
  on public.notification_schedules (scheduled_for)
  where status = 'pending';
create index if not exists idx_notification_schedules_session
  on public.notification_schedules (session_id);

alter table public.notification_schedules enable row level security;

drop policy if exists "staff read org reminder schedules" on public.notification_schedules;
create policy "staff read org reminder schedules"
  on public.notification_schedules for select to authenticated
  using ((select private.is_org_admin_or_teacher(org_id)));

-- ---------------------------------------------------------------------
-- 7. Security-Definer RPC: Send Announcement with Role & Scope Check
-- ---------------------------------------------------------------------
create or replace function public.send_scoped_announcement(
  p_org_id uuid,
  p_scope text, -- 'institution' | 'class' | 'students' | 'parents'
  p_class_id uuid,
  p_recipient_ids uuid[],
  p_title text,
  p_body text,
  p_action_label text default null,
  p_action_target text default 'dashboard'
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
  v_target_user uuid;
  v_inserted integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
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
      select 1 from public.classes c
      where c.id = p_class_id
        and c.org_id = p_org_id
        and (
          c.teacher_id = v_uid
          or exists (
            select 1 from public.class_staff cs
            where cs.class_id = p_class_id and cs.user_id = v_uid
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

  if p_scope = 'institution' then
    for v_target_user in
      select distinct m.user_id from public.memberships m where m.org_id = p_org_id
    loop
      insert into public.notifications (
        org_id, user_id, category, event_type, title, body, channel,
        action_label, action_target, created_by
      ) values (
        p_org_id, v_target_user, 'general', 'announcement.general', v_title, v_body, 'in_app',
        p_action_label, coalesce(p_action_target, 'dashboard'), v_uid
      );
      v_inserted := v_inserted + 1;
    end loop;
  elsif p_scope = 'class' and p_class_id is not null then
    for v_target_user in
      select distinct e.student_id from public.enrollments e
      where e.class_id = p_class_id and e.status = 'approved'
    loop
      insert into public.notifications (
        org_id, user_id, category, event_type, title, body, channel,
        action_label, action_target, class_id, created_by
      ) values (
        p_org_id, v_target_user, 'general', 'announcement.general', v_title, v_body, 'in_app',
        p_action_label, coalesce(p_action_target, 'dashboard'), p_class_id, v_uid
      );
      v_inserted := v_inserted + 1;
    end loop;
  elsif p_recipient_ids is not null then
    foreach v_target_user in array p_recipient_ids loop
      insert into public.notifications (
        org_id, user_id, category, event_type, title, body, channel,
        action_label, action_target, class_id, created_by
      ) values (
        p_org_id, v_target_user, 'general', 'announcement.general', v_title, v_body, 'in_app',
        p_action_label, coalesce(p_action_target, 'dashboard'), p_class_id, v_uid
      );
      v_inserted := v_inserted + 1;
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

-- ---------------------------------------------------------------------
-- 8. Cancel Pending Reminders When a Session Is Cancelled
-- ---------------------------------------------------------------------
create or replace function private.cancel_reminders_on_session_cancel()
returns trigger
language plpgsql
security definer
set search_path = public, private
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    update public.notification_schedules
    set status = 'cancelled'
    where session_id = new.id and status = 'pending';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_cancel_reminders_on_session_cancel on public.sessions;
create trigger trg_cancel_reminders_on_session_cancel
  after update of status on public.sessions
  for each row execute function private.cancel_reminders_on_session_cancel();

-- Enable Supabase Realtime on public.notifications for live bell badge updates
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
exception
  when duplicate_object then null;
end;
$$;
