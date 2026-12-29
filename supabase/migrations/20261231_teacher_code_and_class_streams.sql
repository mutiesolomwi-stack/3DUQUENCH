-- =============================================================================
-- Eduquench Migration: Teacher Unique Login Code & Class Streams Support
-- -----------------------------------------------------------------------------
-- Adds `teacher_login_code`, `teacher_subject`, and `created_by_admin_id` to
-- `public.profiles` so School Admins can create teacher accounts with a unique
-- teacher code used during teacher sign-in. Also adds optional `stream_label`
-- on `public.classes`.
-- =============================================================================

alter table public.profiles
  add column if not exists teacher_login_code text,
  add column if not exists teacher_subject text,
  add column if not exists created_by_admin_id uuid references auth.users(id) on delete set null;

create unique index if not exists idx_profiles_teacher_login_code_unique
  on public.profiles (upper(teacher_login_code))
  where teacher_login_code is not null;

alter table public.classes
  add column if not exists stream_label text;

grant select, insert, update, delete on table public.profiles to service_role;
grant select, insert, update, delete on table public.classes to service_role;
grant select, insert, update, delete on table public.memberships to service_role;

notify pgrst, 'reload schema';
