-- =====================================================================
-- Eduquench — Attendance Records RLS Policies
-- Run in Supabase Dashboard → SQL Editor after 20261227_private_rls_helpers.sql.
--
-- Note: `public.attendance_records` uses `student_id` (not `user_id`), so
-- the student SELECT policy is aligned to `student_id` below.
-- =====================================================================

drop policy if exists "Students can view their own attendance" on public.attendance_records;
create policy "Students can view their own attendance"
  on public.attendance_records for select
  to authenticated
  using (student_id = (select auth.uid()));

drop policy if exists "Teachers can view attendance of their classes" on public.attendance_records;
create policy "Teachers can view attendance of their classes"
  on public.attendance_records for select
  to authenticated
  using (private.is_class_staff(class_id));
