-- Migration 0453: drop three indexes no query can use.
--
-- Access matrix: UNCHANGED. No table, column, policy or grant is touched.
--
-- WHY
--   Supabase's advisor listed 61 unused indexes on 2026-12-30. Only four sit on
--   tables over 50 MB. Usage counts alone are not a reason to drop one: they
--   start at the 2026-11-27 restart and miss draft season. Each index below was
--   checked against every query in app/, lib/ and scripts/ and every database
--   function, and nothing has a filter it could serve in any season.
--
-- APPLY
--   Apply this file whole, in one call. The lock timeout below is "set local",
--   so a drop run by itself does not have it and can queue readers behind it.
--
-- UNDO
--   Each undo builds concurrently, so syncs can keep writing to the table. Run
--   one statement per call, outside a transaction. A failed build leaves an
--   invalid index: drop it and run the statement again.
--
-- 1. idx_league_transactions_waiver_season_week (7.3 MB).
--    Built for waiver_claim_market(int, int, int) in 0332. The site calls the
--    four-argument version, which reads faab_prior_auctions since 0377. Nothing
--    else filters waivers by season, week and status without a league.
--    Undo: create index concurrently idx_league_transactions_waiver_season_week
--            on public.league_transactions (season, week)
--            where type = 'waiver' and status in ('complete', 'failed');
--
-- 2. idx_players_external_ids_gin (1.3 MB).
--    Serves containment filters on the whole object. Every lookup compares
--    external_ids->>'sleeper', which idx_players_external_sleeper answers.
--    Undo: create index concurrently idx_players_external_ids_gin
--            on public.players using gin (external_ids);
--
-- 3. idx_players_search_last_name (360 kB).
--    Only the Ask BEAM player search filtered on it, and 0434 dropped that
--    function. The column stays.
--    Undo: create index concurrently idx_players_search_last_name
--            on public.players (search_last_name);
--
-- KEPT: idx_lprc_format_config, the fourth. It covers a foreign key that
-- cascades (0275), so deleting a format would scan the whole table without it.
--
-- A drop needs a brief exclusive lock. The timeout makes it fail and leave
-- everything as it was, in place of queueing every reader behind a slow query.
set local lock_timeout = '3s';

drop index if exists public.idx_league_transactions_waiver_season_week;
drop index if exists public.idx_players_external_ids_gin;
drop index if exists public.idx_players_search_last_name;
