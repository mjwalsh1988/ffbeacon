-- 0434_drop_ask_beam.sql
--
-- Removes the database side of the Ask BEAM assistant. Its pages, routes and
-- scripts left the site on 2026-12-25, and nothing in the code reads these
-- objects any more.
--
-- Access matrix: this migration creates no table and no policy. It drops four
-- tables (with their policies) and two functions, and deletes the Ask BEAM
-- page of the Signal Guide with its entries.
--
-- Kept on purpose, because player search still uses them:
--   players.search_name, players.search_last_name,
--   idx_players_search_name_trgm, the pg_trgm extension,
--   try_claim_rate_limit.
--
-- No cascade anywhere: if a drop is refused, something still depends on the
-- object and the migration must stop.
--
-- Row counts recorded before the drop on 2026-12-30: beam_queries 83,
-- beam_learning_requests 0, beam_player_aliases 74, beam_settings 1, guide
-- entries on the ask-beam page 9, guide pages 1. No guide question pointed at
-- those entries.

drop function if exists public.beam_search_players(text, integer, real);
drop function if exists public.cleanup_beam_queries(integer);
drop table if exists public.beam_learning_requests;
drop table if exists public.beam_queries;
drop table if exists public.beam_player_aliases;
drop table if exists public.beam_settings;
delete from public.guide_entries
  where page_id in (select id from public.guide_pages where page_key = 'ask-beam');
delete from public.guide_pages where page_key = 'ask-beam';
