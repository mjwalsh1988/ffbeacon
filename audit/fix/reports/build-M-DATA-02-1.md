Batch M-DATA-02-1: issues 86 and 87. Built. Issue 86 takes effect only when 0410 is applied and finishes are rebuilt. Nothing applied, committed or written to the database.

ISSUE 86, players who never played are given a finish

Changed: supabase/migrations/0410_idp_finishes_missing_snaps.sql (edited, still unapplied; no new migration).
- rebuild_positional_finishes, offensive half: added "having bool_or(ps.gp > 0)" after the group by. Defender half is as issue 8 left it.
- get_player_positional_finishes: replaced with the 0298 body (the latest definition) plus the same having line. Security invoker kept, execute granted to anon and authenticated.
- Header comment now describes both changes and the access matrix.
No application code changed. calculate-positional-finishes.ts, positional-finishes.tsx and player-spotlight.tsx need none.

Empty text check (brief risk): a player with no finish at all reads "No positional finishes yet" (hero, overview) or "No scored seasons on file to compute positional finishes." (statistics tab). The On The Clock spotlight hides the strip. The custom rankings card reads "No finishes in the last three seasons" or "Rookie, no NFL finishes". All read correctly; none changed.

The function has not been executed with this change. The rule was checked with the read-only query below.

Count select (rows the rule changes in the stored table, by season; run before the rebuild):

with played as (
  select player_id, season, bool_or(gp > 0) as played
  from player_stats where season_type = 'regular'
  group by player_id, season
),
stored as (
  select f.season, f.scoring, f.position, f.finish, f.players_ranked, f.total_points,
         coalesce(pl.played, false) as keep
  from player_positional_finishes f
  left join played pl on pl.player_id = f.player_id and pl.season = f.season
  where f.scoring in ('pts_ppr','pts_half_ppr','pts_std')
),
after as (
  select s.*,
    count(*) filter (where keep) over (partition by season, scoring, position) as new_ranked,
    rank() over (partition by season, scoring, position, keep order by total_points desc) as new_finish
  from stored s
)
select season,
  count(*) filter (where not keep) as rows_removed,
  count(*) filter (where not keep and scoring = 'pts_ppr') as ppr_rows_removed,
  count(*) filter (where keep and new_ranked <> players_ranked) as rows_with_new_out_of,
  count(*) filter (where keep and new_finish <> finish) as rows_with_new_finish
from after
group by season order by season

Result today (season: rows removed / of those PPR / new "out of" / new finish):
- 2020: 117 / 39 / 2106 / 42
- 2021: 573 / 191 / 2244 / 68
- 2022: 639 / 213 / 2082 / 29
- 2023: 621 / 207 / 2022 / 29
- 2024: 651 / 217 / 2025 / 29
- 2025: 630 / 210 / 2058 / 44
- 2026: 618 / 206 / 2088 / 24
PPR rows removed total 1,283, the same as the brief.

DATABASE STEP
Same release order as issue 8, no extra step:
1. Apply 0410.
2. npm run calculate:finishes
3. npm run calculate:idp-seasons -- --all, from this working tree.
4. Deploy before the next 09:00 UTC job.
No table, column or type change. The "player-positional-finishes" cache key is already v2 (issue 8) and not yet deployed. Other caches that read offensive finishes may show the old counts until they expire or the nightly job clears them.

ISSUE 87, the game log shows a missed game as zeros

Changed: components/player-profile/game-log-table.tsx (both the Overview and Statistics tabs use it).
- A row is missed only when gp is not above 0, snap_pct is not above 0, and PPR and active-scoring points are both 0 (verifier rule).
- It keeps week and opponent, adds "Did not play" as real text in the opponent cell, and prints one dash cell for every other column. That includes Proj and +/- (the brief says dashes for figures). No per-stat beat/miss line.

Check of the data (read-only): gp 0 with offensive snaps is 18 rows, gp 0 with points is 2 rows, matching the verifier. Defenses have no gp 0 rows. Kickers usually have no snap share but have gp above 0 when they play. 2026 week 16 has stat rows only for the two teams that have played, so no "Did not play" appears ahead of a game.

New visitor-facing text: "Did not play".

Tests added (game-log-table.test.tsx): missed row (text, dashes, one cell per column), scoreless played game keeps figures, gp 0 with snaps keeps figures, gp 0 with points keeps figures.

CHECKS
- npx vitest run components/player-profile lib/player-profile: 12 files, 107 tests passed.
- npx eslint on the two files: clean.
- npx tsc --noEmit -p .: two errors in files I did not touch: app/my-beacon/rankings/actions.ts(386) ("replace_ranking_board" not in the RPC types) and lib/donate/money-events.ts(3) (buildDonationDisputeAlert not exported). None in my files.
- Not run: full suite, build, browser check, review sub-agents. progress.md not edited.

Noticed, not fixed
- SeasonFinishesRail and the game log still use "-" for missing values, not words.

Review fixes
- Finding 1: a "Did not play" row now shows the stored projection in the Proj cell, as the defender log does. +/- stays a dash. With no projection the cell is a dash. This replaces the "includes Proj" statement under issue 87 above. Files: components/player-profile/game-log-table.tsx and its test.
- Finding 2: updated the PLAYED comment in lib/player-profile/game-log.ts.
- 0410 was not touched.
- npx vitest run components/player-profile/game-log-table.test.tsx: 7 passed. eslint on the three files: clean. No typecheck rerun, nothing committed.
