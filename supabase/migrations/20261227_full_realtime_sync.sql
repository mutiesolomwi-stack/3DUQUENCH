-- =====================================================================
-- Eduquench — Full Cross-Device Supabase Realtime Publication Migration
--
-- Ensures instant propagation across mobile PWA, laptop PWA, and web
-- browsers for ALL critical synchronization tables:
--   • device_change_requests
--   • attendance_records
--   • attendance_events
--   • overrides
--   • sessions
--   • notifications
--   • enrollments
--   • payments
--   • memberships
--   • user_preferences
--
-- Safe & idempotent: checks table existence before altering replica
-- identity or adding to the `supabase_realtime` publication.
-- =====================================================================

do $$
declare
  v_table text;
  v_tables text[] := array[
    'device_change_requests',
    'attendance_records',
    'attendance_events',
    'overrides',
    'sessions',
    'notifications',
    'enrollments',
    'payments',
    'memberships',
    'user_preferences'
  ];
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise notice 'Publication supabase_realtime does not exist; skipping.';
    return;
  end if;

  foreach v_table in array v_tables loop
    if exists (
      select 1
      from information_schema.tables
      where table_schema = 'public'
        and table_name = v_table
    ) then
      -- FULL replica identity guarantees filtered UPDATE/DELETE events deliver complete row keys
      execute format('alter table public.%I replica identity full', v_table);

      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end if;
  end loop;
end $$;
