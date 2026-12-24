-- Errors readers' browsers report, for the owner to investigate.
--
-- Access matrix:
--   table                   anon    authenticated    service_role
--   client_error_reports    none    none             ALL
--
-- Written by app/api/client-errors through the service role. No user id, email
-- or cookie: the caller's network is kept only as a salted hash.

create table if not exists public.client_error_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('hydration', 'error', 'rejection')),
  message text not null check (char_length(message) <= 500),
  path text not null check (char_length(path) <= 300 and path !~ '[?#]'),
  deployment_id text,
  user_agent text check (char_length(user_agent) <= 300),
  ip_hash text,
  noise text check (noise in ('extension_stack', 'script_error', 'browser_notice')),
  emailed_at timestamptz,
  details jsonb not null default '{}'::jsonb
);

comment on table public.client_error_reports is
  'Errors reported by readers'' browsers. Service role only.';
comment on column public.client_error_reports.noise is
  'Set when the error is not ours. Such a report is kept and never emailed.';
comment on column public.client_error_reports.emailed_at is
  'When the owner was emailed about this report. The email throttle reads it.';

create index if not exists idx_client_error_reports_created
  on public.client_error_reports (created_at desc);
create index if not exists idx_client_error_reports_path
  on public.client_error_reports (path, created_at desc);

alter table public.client_error_reports enable row level security;
revoke all on table public.client_error_reports from anon, authenticated;
grant all on table public.client_error_reports to service_role;

drop policy if exists client_error_reports_service_role_all on public.client_error_reports;
create policy client_error_reports_service_role_all
  on public.client_error_reports
  for all to service_role
  using (true)
  with check (true);
