-- =====================================================================
-- Eduquench — Enable Row Level Security (RLS) on Core Tables
-- Safe, idempotent script: checks each table exists before altering.
-- Run in Supabase Dashboard → SQL Editor.
--
-- Note: `audit_log` exists as `private.audit_log` in
-- `20261223_teacher_overrides_audit_log.sql` and `public.audit_log` in
-- older setups — both are checked safely below.
-- =====================================================================

do $$
declare
  v_table text;
  v_tables text[] := array[
    'public.organizations',
    'public.profiles',
    'public.memberships',
    'public.classes',
    'public.sessions',
    'public.enrollments',
    'public.devices',
    'public.device_change_requests',
    'public.attendance_records',
    'public.attendance_events',
    'public.audit_log',
    'private.audit_log'
  ];
begin
  foreach v_table in array v_tables loop
    if to_regclass(v_table) is not null then
      execute format('alter table %s enable row level security', v_table);
      raise notice 'RLS enabled on %', v_table;
    else
      raise notice 'Skipped % (table does not exist yet)', v_table;
    end if;
  end loop;
end;
$$;
