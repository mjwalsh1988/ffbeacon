-- Migration 0381: league view refusal counters, alert cooldown and alert settings
--
-- What this backs
--   The league page budget (lib/league-view-gate.ts) refuses a reader when a cap
--   is spent. Until now nothing recorded a refusal, so a crawl that hit a cap
--   all day looked the same as a quiet day. These three tables let a 15-minute
--   job (app/api/cron/league-view-alerts) email the owner when one cap is hit
--   repeatedly.
--
--   league_view_refusals
--     COUNTERS, never one row per refusal: one row per (hour, cap reason,
--     audience, league) with a count. The database disk is nearly full, so the
--     table is bounded three ways. A refusal only increments. One hour of one
--     cap tracks at most 40 leagues by name and folds the rest into a single
--     'other' row, so a crawl walking made-up league ids cannot mint a row per
--     request. And the job deletes rows older than 7 days on every run.
--   league_view_alert_sends
--     When an alert email last went out per cap key (reason plus audience).
--     At most eight rows. The cooldown reads it.
--   league_view_alert_settings
--     Single row (id = 'global') of JSONB: the refusals-per-hour threshold, the
--     cooldown in hours and the recipient. Edited at
--     /admin/system/league-view-alerts. Code fallbacks live in
--     lib/league-view-alert-settings.ts, so a missing row degrades safely.
--
--   record_league_view_refusal(p_reason, p_audience, p_sleeper_league_id)
--     The atomic upsert-and-increment the page calls after a refusal.
--
-- Access matrix (all three tables are internal)
--   anon          : none
--   authenticated : none
--   service_role  : ALL (the league page writes counters through the function;
--                   the cron and the admin server action use the service-role
--                   client, server-side)
--   client writes : BLOCKED
--
--   record_league_view_refusal: EXECUTE for service_role only. Revoked from
--   public, anon and authenticated BY NAME, because a bare revoke from public
--   leaves Supabase's own grants to anon and authenticated in place.
--
-- Rollback note (no down migration ships):
--   drop function if exists public.record_league_view_refusal(text, text, text);
--   drop table if exists public.league_view_refusals;
--   drop table if exists public.league_view_alert_sends;
--   drop table if exists public.league_view_alert_settings;

-- ---------------------------------------------------------------------------
-- Counters
-- ---------------------------------------------------------------------------

create table if not exists public.league_view_refusals (
  hour_bucket timestamptz not null,
  reason text not null check (reason in ('member', 'address', 'league', 'site')),
  audience text not null check (audience in ('anonymous', 'member')),
  -- The league that was asked for, or 'other' (see the function below).
  sleeper_league_id text not null,
  refusal_count integer not null default 0 check (refusal_count >= 0),
  primary key (hour_bucket, reason, audience, sleeper_league_id)
);

alter table public.league_view_refusals enable row level security;

drop policy if exists league_view_refusals_service_role_all
  on public.league_view_refusals;
create policy league_view_refusals_service_role_all
  on public.league_view_refusals
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.league_view_refusals from public, anon, authenticated;

comment on table public.league_view_refusals is
  'Hourly counters of league page loads the view budget refused, one row per (hour, cap reason, audience, league). Counters only, never one row per refusal. Written by record_league_view_refusal, read and pruned to 7 days by the league-view-alerts cron. Service-role only.';

-- ---------------------------------------------------------------------------
-- Cooldown record
-- ---------------------------------------------------------------------------

create table if not exists public.league_view_alert_sends (
  -- reason, a colon, audience. For example 'site:anonymous'.
  cap_key text primary key,
  last_sent_at timestamptz not null,
  -- The count the last alert reported, for whoever reads the row later.
  last_refusal_count integer not null default 0
);

alter table public.league_view_alert_sends enable row level security;

drop policy if exists league_view_alert_sends_service_role_all
  on public.league_view_alert_sends;
create policy league_view_alert_sends_service_role_all
  on public.league_view_alert_sends
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.league_view_alert_sends from public, anon, authenticated;

comment on table public.league_view_alert_sends is
  'When a league view cap alert email last went out, one row per cap key (reason:audience). The league-view-alerts cron reads it for the cooldown. Service-role only.';

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------

create table if not exists public.league_view_alert_settings (
  id text primary key default 'global' check (id = 'global'),
  settings jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.league_view_alert_settings enable row level security;

drop policy if exists league_view_alert_settings_service_role_all
  on public.league_view_alert_settings;
create policy league_view_alert_settings_service_role_all
  on public.league_view_alert_settings
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.league_view_alert_settings from public, anon, authenticated;

comment on table public.league_view_alert_settings is
  'Single-row (id=global) JSONB config for the league view cap alert: refusals-per-hour threshold, cooldown hours and recipient. Service-role only. Code fallbacks in lib/league-view-alert-settings.ts. Admin-editable at /admin/system/league-view-alerts.';

-- ---------------------------------------------------------------------------
-- The increment
-- ---------------------------------------------------------------------------

create or replace function public.record_league_view_refusal(
  p_reason text,
  p_audience text,
  p_sleeper_league_id text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bucket timestamptz := date_trunc('hour', now());
  v_league text := p_sleeper_league_id;
begin
  -- An unknown reason or audience is dropped, not raised: the caller is a page
  -- that has already refused a reader and has nothing to do with an error.
  if p_reason is null or p_reason not in ('member', 'address', 'league', 'site') then
    return;
  end if;
  if p_audience is null or p_audience not in ('anonymous', 'member') then
    return;
  end if;

  -- The league id comes from the address bar. Anything that is not a plain
  -- numeric id is counted under 'other', and so is a league beyond the 40
  -- already tracked for this hour and cap. Two requests racing past the count
  -- can add a row or two over 40, which costs nothing.
  if v_league is null or v_league !~ '^[0-9]{1,24}$' then
    v_league := 'other';
  elsif not exists (
    select 1
      from public.league_view_refusals r
     where r.hour_bucket = v_bucket
       and r.reason = p_reason
       and r.audience = p_audience
       and r.sleeper_league_id = v_league
  ) and (
    select count(*)
      from public.league_view_refusals r
     where r.hour_bucket = v_bucket
       and r.reason = p_reason
       and r.audience = p_audience
       and r.sleeper_league_id <> 'other'
  ) >= 40 then
    v_league := 'other';
  end if;

  insert into public.league_view_refusals as r
    (hour_bucket, reason, audience, sleeper_league_id, refusal_count)
  values (v_bucket, p_reason, p_audience, v_league, 1)
  on conflict (hour_bucket, reason, audience, sleeper_league_id) do update
    set refusal_count = r.refusal_count + 1;
end;
$$;

revoke all on function public.record_league_view_refusal(text, text, text)
  from public, anon, authenticated;
grant execute on function public.record_league_view_refusal(text, text, text)
  to service_role;

comment on function public.record_league_view_refusal(text, text, text) is
  'Atomic upsert-and-increment of one league view refusal counter for the current hour. Unknown reasons and audiences are ignored; a non-numeric league id, or a league past the 40 tracked per hour and cap, counts under other. service_role EXECUTE only.';
