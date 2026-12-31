-- Migration 0452: two read-path indexes on large tables.
--
-- Access matrix: UNCHANGED on both tables. This adds indexes only and touches no
-- table definition, policy or grant.
--
-- WHY
--   player_market_snapshots (created_at desc)
--     The stale data check reads the newest created_at (lib/data-freshness.ts).
--     No index covered the column, so it sorted all 602,000 rows of a 937 MB
--     table: 4.9 seconds on average against the 8 second statement limit. Past
--     the limit the check can only answer "unknown", and /admin waits for it.
--
--   player_weekly_projections (source, season, season_type, team, week)
--     A defender's page reads one team's opponents by week (loadTeamSlate in
--     lib/player-profile/defender.ts). Without team in an index it read all
--     39,660 rows of the season and source to keep about 600: 6,920 calls at 273
--     ms on average, about 32,000 pages each.
--
--     opponent is NOT an included column. The read also orders by id, so it
--     visits the table for each row either way, and an included column turns off
--     the deduplication that keeps this index small on a table the projection
--     jobs rewrite several times a day.
--
-- Run these by hand with CONCURRENTLY, one statement per call, outside a
-- transaction. A plain build blocks every write to the table until it finishes.
--
--   create index concurrently if not exists idx_player_market_snapshots_created_at
--     on public.player_market_snapshots (created_at desc);
--   create index concurrently if not exists idx_player_weekly_projections_source_team
--     on public.player_weekly_projections (source, season, season_type, team, week);
--
-- A concurrent build that fails leaves an INVALID index behind, and "if not
-- exists" would then skip it. Check pg_index.indisvalid, and drop and rebuild an
-- invalid one. The statements below do nothing once both exist; they are here so
-- a database built from these files gets the same indexes.

create index if not exists idx_player_market_snapshots_created_at
  on public.player_market_snapshots (created_at desc);

create index if not exists idx_player_weekly_projections_source_team
  on public.player_weekly_projections (source, season, season_type, team, week);
