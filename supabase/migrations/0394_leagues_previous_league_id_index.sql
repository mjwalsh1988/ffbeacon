-- Index for finding the league row that follows a league into the next season:
--   metadata->>'previous_league_id' = '<sleeper league id>'
--
-- A used draft pick in trade history walks the seasons forward to the draft
-- that spent it (lib/pick-outcomes.ts), one lookup per season. The id lives only
-- in the raw league object, so the index is on that expression.
--
-- Access matrix: unchanged. No table, column or policy changes.

create index if not exists idx_leagues_previous_league_id
  on public.leagues ((metadata->>'previous_league_id'));
