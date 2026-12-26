-- Migration 0429: the graded weeks of finished seasons, kept in a small form.
--
-- The nightly accuracy job (lib/calculate-projection-accuracy.ts) read every
-- projection and stat line of every season to grade the current one. A finished
-- season no longer changes, but the job still needs its weeks: the figure every
-- engine reads blends all seasons, and so does each position's average.
--
-- finished_projection_weeks
--   One row per player, source and finished season. `weeks` lists each week he
--   was projected with the exact points projected and scored, so grading from it
--   gives the same result as grading from the full tables. Written by
--   lib/finished-projection-weeks.ts, which describes the list.
--   Built only from our own tables, so there is no metadata column.
--
-- finished_projection_seasons
--   One row per finished season whose weeks are completely saved: how many rows,
--   the save they belong to, and the grading rules they were built with. A
--   season without a matching row here is read from the full tables again.
--
-- Access matrix (both tables)
--   anon           : none
--   authenticated  : none
--   service_role   : ALL (the accuracy job)
--
-- Additive. Safe before or after the code deploys: until both tables exist the
-- job reads everything, as it does today.

create table if not exists public.finished_projection_weeks (
  season integer not null,
  source text not null,
  player_id uuid not null references public.players(id) on delete cascade,
  weeks jsonb not null,
  saved_at timestamptz not null,
  primary key (season, source, player_id)
);

create index if not exists finished_projection_weeks_player_id_idx
  on public.finished_projection_weeks (player_id);

create table if not exists public.finished_projection_seasons (
  season integer primary key,
  row_count integer not null check (row_count >= 0),
  grading_rules text not null,
  saved_at timestamptz not null
);

alter table public.finished_projection_weeks enable row level security;
alter table public.finished_projection_seasons enable row level security;

drop policy if exists finished_projection_weeks_service_role_all
  on public.finished_projection_weeks;
create policy finished_projection_weeks_service_role_all
  on public.finished_projection_weeks
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists finished_projection_seasons_service_role_all
  on public.finished_projection_seasons;
create policy finished_projection_seasons_service_role_all
  on public.finished_projection_seasons
  for all
  to service_role
  using (true)
  with check (true);

revoke all on table public.finished_projection_weeks from public, anon, authenticated;
revoke all on table public.finished_projection_seasons from public, anon, authenticated;
grant all on table public.finished_projection_weeks to service_role;
grant all on table public.finished_projection_seasons to service_role;

comment on table public.finished_projection_weeks is
  'Projected and actual points per week for each player, source and finished season, read by the nightly accuracy job in place of the full tables. Service role only.';
comment on table public.finished_projection_seasons is
  'Which finished seasons are completely saved in finished_projection_weeks, and under which grading rules. Service role only.';
