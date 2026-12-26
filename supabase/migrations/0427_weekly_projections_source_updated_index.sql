-- The stale data check reads the newest Sleeper projection row:
--   where source = 'sleeper' order by updated_at desc limit 1
-- No index starts with source and then updated_at, so that sorts every Sleeper
-- row (about 205,000, 1.1 seconds on 2026-12-26) against an 8 second timeout.
--
-- Access matrix: unchanged. This adds an index only, no table and no policy.
create index if not exists idx_player_weekly_projections_source_updated
  on public.player_weekly_projections (source, updated_at desc);
