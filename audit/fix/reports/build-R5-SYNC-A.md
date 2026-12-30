Build report R5-SYNC-A: C23 commissioner overrides, then C21 recheck of finished weeks

Design: audit/fix/reports/spec-R5-SYNC.md, sections 3 and 4. C22, C27 and C28 not started.

C23
- New lib/matchup-score.ts (matchupScore) and lib/matchup-score.test.ts.
- lib/league-matchups.ts: stored points and weekHasScoring use matchupScore.
- lib/league-schedule/live-lineups.ts: points is matchupScore(m).
- lib/power-pulse/load.ts loadCompletedResults: also selects custom_points; skips a row only when both raw values are null.
- lib/sleeper.ts: comment on SleeperMatchup.custom_points.
- Migration 0437, unapplied.
- Checked: grep shows custom_points is read only in matchup-score.ts and the load.ts select (plus the type in sleeper.ts).

C21
- lib/league-matchups.ts: the four constants, StoredWeekState.recheck, weeksOwedRecheck, the playoff_week_start select, the three recheck reads, recheckFailedWeeks and finalWeeksChanged on every return path, the no-score protection (recheck weeks, and scored final weeks under force), file header.
- lib/league-pulse.ts: SETTLING_PERIOD_MS replaced by STAT_CORRECTION_MS; a recheck failure holds capture_completed_at on a complete league (includeMatchups branch only; C22 does the other).
- Fixtures: gapSlate final weeks are now synced four days after their kickoff; the fake clients in league-matchups.test.ts and league-power-pulse.test.ts have rosters and league_activity; the footprint mock has the two new fields.

For the C22 builder
- MatchupSyncResult now requires recheckFailedWeeks and finalWeeksChanged.
- The recheckFailed flag in captureLeagueRawData is declared above the includeMatchups branch; set it from the slate in the else branch.
- The footprint sync mock already carries both fields.

DEPARTURES
- None from the design. One test beyond the list in league-footprint-sync.test.ts covers the held stamp (C21's league-pulse change).

DATABASE STEP
Apply supabase/migrations/0437_matchup_points_use_commissioner_override.sql about 15 minutes AFTER the deploy.
Count, before, after and the next day:
  select count(*) as total, count(*) filter (where points is distinct from round((metadata->>'custom_points')::numeric, 2)) as to_change, count(distinct league_id) as leagues from public.league_matchups where jsonb_typeof(metadata->'custom_points') = 'number';
Before, read on 2026-12-30 during this build: total 81, to_change 71, leagues 12.
After applying: to_change must be 0. Next day: still 0.

DASHBOARD STEP
None.

Visitor-facing sentences
None new or changed.

Checks
- npx vitest run (matchup-score, league-matchups, power-pulse/load, live-lineups, league-power-pulse, league-power-pulse-final-result, league-footprint-sync, league-capture-set, lib/league-relay, lib/league-pulse*): 34 files, 560 tests passed.
- npx tsc --noEmit -p .: no errors.
- npx eslint on the changed files: no errors, no warnings.
- npm run verify:idp-invariant: exit 0, "RESULT: every sampled ordinary league is identical."

Noticed, not fixed
- A forced sync whose probe week answers with an empty list still sets noScheduleYet on a league that already has stored rows. Existing behavior, outside these two changes.
