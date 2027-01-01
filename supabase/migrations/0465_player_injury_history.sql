-- Games missed to injury per player per season, and the history level worked out
-- from them (mock draft plan 12.16). Both tables are derived: they are rebuilt by
-- lib/injury-history/build.ts from the weekly injury statuses we already store,
-- so neither carries a metadata column.
--
-- Access matrix
--   player_injury_history  anon: select   authenticated: select   service_role: all
--   player_injury_levels   anon: select   authenticated: select   service_role: all
--
-- The summary is its own table and not columns on the season rows, so it is one
-- row per player: a reader takes it in one page and no value is repeated across
-- seasons. history_level is 2 or 3 only. Level 1 ("hurt now") depends on the
-- status at the moment of reading, so it is never stored.

create table if not exists public.player_injury_history (
  player_id uuid not null references public.players(id) on delete cascade,
  season integer not null,
  games_missed integer not null check (games_missed >= 0),
  weeks_with_data integer not null check (weeks_with_data > 0),
  computed_at timestamptz not null default now(),
  primary key (player_id, season),
  check (games_missed <= weeks_with_data)
);

create table if not exists public.player_injury_levels (
  player_id uuid primary key references public.players(id) on delete cascade,
  history_level smallint check (history_level in (2, 3)),
  -- The seasons the last rebuild counted. Season rows outside this list are old.
  counted_seasons integer[] not null,
  seasons_with_data integer not null check (seasons_with_data >= 0),
  seasons_missed integer not null check (seasons_missed >= 0),
  games_missed_total integer not null check (games_missed_total >= 0),
  limited_history boolean not null,
  computed_at timestamptz not null default now()
);

alter table public.player_injury_history enable row level security;
create policy player_injury_history_select_public on public.player_injury_history
  for select to anon, authenticated using (true);
create policy player_injury_history_service_role_all on public.player_injury_history
  for all to service_role using (true) with check (true);
revoke all on table public.player_injury_history from anon, authenticated;
grant select on table public.player_injury_history to anon, authenticated;
grant all on table public.player_injury_history to service_role;

alter table public.player_injury_levels enable row level security;
create policy player_injury_levels_select_public on public.player_injury_levels
  for select to anon, authenticated using (true);
create policy player_injury_levels_service_role_all on public.player_injury_levels
  for all to service_role using (true) with check (true);
revoke all on table public.player_injury_levels from anon, authenticated;
grant select on table public.player_injury_levels to anon, authenticated;
grant all on table public.player_injury_levels to service_role;

comment on table public.player_injury_history is
  'Public read, service role writes. Games missed to injury per player and season. Rebuilt nightly.';
comment on table public.player_injury_levels is
  'Public read, service role writes. Injury history level per player. Rebuilt nightly.';
