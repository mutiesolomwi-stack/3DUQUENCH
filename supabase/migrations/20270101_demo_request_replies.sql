-- =============================================================================
-- Eduquench Migration: Demo Request Replies (Email, WhatsApp & SMS)
-- -----------------------------------------------------------------------------
-- Logs outbound replies sent or recorded by System Admins when following up
-- with schools that requested a demo. Strictly restricted to System Admins.
-- =============================================================================

create table if not exists public.demo_request_replies (
  id uuid primary key default gen_random_uuid(),
  demo_request_id uuid not null references public.demo_requests(id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp', 'sms')),
  recipient text not null check (char_length(btrim(recipient)) between 3 and 200),
  subject text,
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  delivery_status text not null default 'sent' check (
    delivery_status in ('sent', 'logged_manual', 'failed')
  ),
  provider text,
  provider_message_id text,
  error_message text,
  sent_by uuid references auth.users(id) on delete set null,
  sent_by_name text,
  created_at timestamptz not null default now()
);

create index if not exists idx_demo_request_replies_request_created
  on public.demo_request_replies (demo_request_id, created_at desc);

alter table public.demo_request_replies enable row level security;

drop policy if exists "system admins read demo request replies" on public.demo_request_replies;
create policy "system admins read demo request replies"
  on public.demo_request_replies for select to authenticated
  using (coalesce((select private.is_system_admin()), false));

drop policy if exists "system admins insert demo request replies" on public.demo_request_replies;
create policy "system admins insert demo request replies"
  on public.demo_request_replies for insert to authenticated
  with check (coalesce((select private.is_system_admin()), false));

grant select, insert, update, delete on table public.demo_request_replies to service_role;
grant select, insert on table public.demo_request_replies to authenticated;
revoke update, delete, truncate on table public.demo_request_replies from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.demo_request_replies;
    exception
      when duplicate_object then null;
    end;
  end if;
end $$;

notify pgrst, 'reload schema';
