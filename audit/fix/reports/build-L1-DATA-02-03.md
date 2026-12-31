Build report: L1-DATA-02-03 (batches L-DATA-02-1, L-DATA-03-1)

#489 snap share over 100 percent (built)
- Capped at 100: components/player-profile/game-log-table.tsx (Snap% cell), components/player-profile/defender-scoring.tsx (game log and career cells), lib/player-profile/defender-summary.ts (the same share in the summary sentence).

#490 current season labeled a season-end finish (built)
- New lib/player-profile/finish-to-date.ts: a season is "to date" while the season clock's current week is 18 or lower for it. Not the calendar year.
- lib/player-profile-cache.ts: loadPositionalFinishesCached marks rows outside the day cache (this covers the hero and sidebar with no edit to app/players/[slug]/page.tsx).
- positional-finishes.tsx (visible label and aria-label), stats-tab.tsx (helper), defender-tabs.tsx (career finish list, marked in the component), overview-tab.tsx, summary.ts, defender-summary.ts (summaries no longer say "finished" about the current season).
- On The Clock sentence: lib/on-the-clock/player-brief.ts, rationale.ts, app/tools/on-the-clock/player-spotlight.tsx.
- New or changed visitor text:
  - "2026 to date"
  - "2026 finish to date: WR4" (aria-label; defender: "2026 finish to date: 3rd among linebackers")
  - "2026 positional finishes to date" (aria-label)
  - "Rank within position, per scoring format. The current season is his rank so far." (the old helper stays once the season ends)
  - "Jefferson ranks WR3 so far in 2026, and finished WR4 in 2025 and WR7 in 2024."
  - "ranks LB3 among linebackers so far in 2026 in Sleeper default IDP scoring" followed by "finished LB4 in 2025 and LB7 in 2024"
  - "So far in 2026 he ranks number 6 of 78 receivers." (screen reader, draft room)
  - "He ranks 6th among receivers so far in 2026." then "He finished 3rd in 2025 and 8th in 2024." In that case the second sentence does not repeat the position.

#488 shutouts missing from points allowed (built)
- lib/calculate-defense-splits.ts groupPerformances: a played game (gp above 0) with null points is 0, only for the three PPR bases and non-defenders. idp123 unchanged. Stored splits are fixed by the next nightly rebuild (last three seasons).

#491 old positions on past defender seasons (no code change)
- The brief's fix is a rebuild with the existing command; see DATABASE STEP.

#492 own projections engine (built)
- app/api/cron/sync-weekly-projections/route.ts: after a game-day (near window) sync that wrote rows, and only while the engine is switched on, it runs the FF Beacon build, recorded as build-beacon-projections. No added load while off. A failed build does not fail the sync. Chosen over more vercel.json crons for that reason. Recent builds took about 30 seconds of the 285 second budget.
- Player pages unchanged, per the verifier. Checked: 17 rows are still missing (weeks 4, 5, 6, 7, 10, 11, 12, 14); the settings row has no beaconProjections entry, so the engine is off.
- A hand run of build:projections with --from-week is NOT used for the backfill: in lib/build-beacon-projections.ts a past row with no team and no stat row counts as not started and would be rewritten. The statement below inserts only.

DATABASE STEP
1. #491: done, nothing to run. The rebuild has already been run (every 2020 to 2025 row was computed 2026-12-26 19:41 UTC).
2. #492, immediately before the engine is switched on (not earlier). It covers every finished week: a week whose last kickoff is over 6 hours old. Expected rows if run on 2026-12-30: 17.
insert into player_weekly_projections (source, season, season_type, week, sleeper_player_id, player_id, availability, opponent, team, metadata)
select 'ffbeacon', s.season, s.season_type, s.week, s.sleeper_player_id, s.player_id, 'unprojected', s.opponent, s.team, jsonb_build_object('blend_weight', 0, 'backfilled', true)
from player_weekly_projections s
where s.source = 'sleeper' and s.season = 2026 and s.season_type = 'regular' and s.player_id is not null
  and s.week in (select g.week from nfl_game_odds g where g.season = s.season and g.season_type = s.season_type group by g.week having max(g.kickoff_at) < now() - interval '6 hours')
  and not exists (select 1 from player_weekly_projections b where b.source = 'ffbeacon' and b.season = s.season and b.season_type = s.season_type and b.week = s.week and b.sleeper_player_id = s.sleeper_player_id)
on conflict (source, season_type, season, week, sleeper_player_id) do nothing;
Then run this count. It must be 0 before the engine is switched on.
select count(*) from player_weekly_projections s
where s.source = 'sleeper' and s.season = 2026 and s.season_type = 'regular' and s.player_id is not null
  and s.week in (select g.week from nfl_game_odds g where g.season = s.season and g.season_type = s.season_type group by g.week having max(g.kickoff_at) < now() - interval '6 hours')
  and not exists (select 1 from player_weekly_projections b where b.source = 'ffbeacon' and b.season = s.season and b.season_type = s.season_type and b.week = s.week and b.sleeper_player_id = s.sleeper_player_id);
3. #488, optional (the nightly job does it): npm run calculate:defense-splits

Tests added
- lib/player-profile/finish-to-date.test.ts (new), lib/calculate-defense-splits.test.ts, components/player-profile/game-log-table.test.tsx, app/api/cron/sync-weekly-projections/route.test.ts.
- No unit test for the draft room wording or loadPlayerBriefs marking.

Checks
- tsc clean on the last run. eslint clean on changed files.
- vitest: player profile, defense splits, on-the-clock, cron route and related files pass. After the last change: 23 files, 207 tests pass.
- npm run verify:idp-invariant was started and stopped before it finished (it runs several minutes and no League Pulse loader or engine file was edited). The defense splits feed Power Pulse, so run it after the splits are rebuilt if wanted.

Noticed, not fixed
- Waiver wire and Season Pulse snap shares are not capped.
- The draft room "top-N season in every one of them" line still counts the season in progress.

Review fixes (findings 1 to 4 of review-L1-DATA-02-03.md)
- 1: DATABASE STEP 2 above now covers every finished week, is to be run immediately before switch-on, and is followed by a count that must be 0. The weeks come from nfl_game_odds, which holds kickoffs for weeks 1 to 18 of 2026 (read-only check; missing rows today add up to 17). Nothing was written.
- 2: lib/on-the-clock/rationale.ts, trackRecordPoint: the top-N sentence counts finished seasons only and is left out when there are none. This also covers the second "Noticed, not fixed" item above.
- 3: tests added in lib/on-the-clock/rationale.test.ts (current season with and without past seasons) and the new components/player-profile/positional-finishes.test.tsx (LastThreeFinishes and SeasonFinishesRail labels).
- 4: DATABASE STEP 1 is marked done.
