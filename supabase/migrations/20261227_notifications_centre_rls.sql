-- =====================================================================
-- Eduquench — In-App Notifications Centre (RLS Hardening & RPCs)
-- Non-destructive migration aligned with 20261223_reports_and_notifications.sql
--
-- MVP Notification Types (stored in public.notifications.event_type):
--   • payment.confirmed         -> category: 'payments'
--   • device.approved           -> category: 'security'
--   • device.rejected           -> category: 'security'
--   • class.starting_soon       -> category: 'classes'
--   • class.reminder_15m        -> category: 'classes'
--   • class.reminder_1h         -> category: 'classes'
--   • attendance.marked         -> category: 'attendance'
--   • attendance.updated        -> category: 'attendance'
--   • invitation.new            -> category: 'general'
--   • approval.needed           -> category: 'security' | 'general'
-- =====================================================================

-- 1. Fast newest-first index for dropdown & inbox queries
create index if not exists idx_notifications_user_recent
  on public.notifications (user_id, created_at desc);

-- 2. Strict RLS: users can ONLY read their own notifications
drop policy if exists "users read own notifications" on public.notifications;
create policy "users read own notifications"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

-- 3. Strict column-level update guard via policy + RPCs
drop policy if exists "users mark own notifications read" on public.notifications;
create policy "users mark own notifications read"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Revoke broad update and allow only read-state columns for direct client updates
revoke update on public.notifications from public, anon, authenticated;
grant update (is_read, read_at) on public.notifications to authenticated;

-- 4. RPC: Mark a single notification as read (owned by caller)
create or replace function public.mark_notification_read(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_updated integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  update public.notifications
  set
    is_read = true,
    read_at = coalesce(read_at, now())
  where id = p_notification_id
    and user_id = v_uid
    and is_read = false;

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

revoke all on function public.mark_notification_read(uuid) from public, anon;
grant execute on function public.mark_notification_read(uuid) to authenticated;

-- 5. RPC: Mark all unread notifications for the signed-in user as read
create or replace function public.mark_all_notifications_read()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_updated integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  update public.notifications
  set
    is_read = true,
    read_at = coalesce(read_at, now())
  where user_id = v_uid
    and is_read = false;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke all on function public.mark_all_notifications_read() from public, anon;
grant execute on function public.mark_all_notifications_read() to authenticated;

-- 6. Seed MVP notification templates for in-app events
insert into public.notification_templates (event_key, category, channel, subject_template, body_template)
values
  ('device.approved', 'security', 'in_app', 'Device Change Approved', 'Your new device ({{device_name}}) has been approved. You can now join live lessons and submit attendance codes.'),
  ('device.rejected', 'security', 'in_app', 'Device Change Declined', 'Your request to switch to {{device_name}} was declined. Contact your teacher if you need assistance.'),
  ('class.starting_soon', 'classes', 'in_app', 'Class Starting Soon — {{class_title}}', '{{class_title}} begins at {{start_time}} EAT. Open Eduquench to join on time.'),
  ('attendance.marked', 'attendance', 'in_app', 'Attendance Marked — {{session_title}}', 'Your attendance for {{session_title}} has been recorded as {{status}}.'),
  ('invitation.new', 'general', 'in_app', 'New Class Invitation — {{class_title}}', 'You have been invited to join {{class_title}}. Open Eduquench to review and respond.'),
  ('approval.needed', 'security', 'in_app', 'Approval Needed — {{student_name}}', '{{student_name}} has submitted a request awaiting your review.')
on conflict (event_key) do nothing;

-- 7. Ensure Realtime broadcasts live inserts/updates to bell badges across devices
alter table public.notifications replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notifications;
  end if;
exception
  when duplicate_object then null;
end;
$$;
