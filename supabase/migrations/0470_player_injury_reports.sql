-- Weekly injury reports and reserve list spells for past seasons, one row per
-- player and regular season week (mock draft plan 12.16 and 21.3, MD-T104).
-- Our own weekly statuses are real only from 2026, so lib/injury-history/build.ts
-- reads 2024 and 2025 from here. Filled once by
-- scripts/backfill-player-injury-reports.ts and never by a scheduled job.
--
-- Access matrix
--   player_injury_reports  anon: select   authenticated: select   service_role: all
--
-- A row exists only for a week in which the player was named in an injury report
-- or was on a reserve list of any kind, so a suspension has a row too, with
-- missed_through_injury false. No row means neither happened that week.
--
-- missed_through_injury says the player was unavailable through injury that week.
-- It does not look at whether a game was played: the build checks that.
--
-- metadata holds the full original objects: injury_report and weekly_roster,
-- each present only when that file had the player that week.

create table if not exists public.player_injury_reports (
  player_id uuid not null references public.players(id) on delete cascade,
  season integer not null,
  week integer not null check (week between 1 and 18),
  source text not null,
  -- Game status on the final injury report of the week: Out, Doubtful or
  -- Questionable. Null when the player was listed without one, or not listed.
  report_status text,
  -- The reserve list in our own words (lib/injury-history/weekly-reports.ts).
  -- Null when the player was not on one.
  roster_status text,
  missed_through_injury boolean not null,
  metadata jsonb not null,
  synced_at timestamptz not null default now(),
  primary key (player_id, season, week, source)
);

-- The build reads one season at a time in this order.
create index if not exists player_injury_reports_season_idx
  on public.player_injury_reports (season, player_id, week, source)
  include (missed_through_injury);

alter table public.player_injury_reports enable row level security;
create policy player_injury_reports_select_public on public.player_injury_reports
  for select to anon, authenticated using (true);
create policy player_injury_reports_service_role_all on public.player_injury_reports
  for all to service_role using (true) with check (true);
revoke all on table public.player_injury_reports from anon, authenticated;
grant select on table public.player_injury_reports to anon, authenticated;
grant all on table public.player_injury_reports to service_role;

comment on table public.player_injury_reports is
  'Public read, service role writes. Weekly injury reports and reserve list spells for 2024 and 2025, loaded once.';
