Review R5-SYNC-A: C23 commissioner overrides, C21 recheck of finished weeks

VERDICT: the sync, the migration and the recheck rules are correct and match the spec. One Medium finding (false sentences on the Lineups page once an override is stored) should be fixed before release. Three Low. High 0, Medium 1, Low 3.


FINDINGS

1. MEDIUM. The Lineups page states false things about a week with an override. A gap in the spec, not a build slip.
   Where: lib/league-lineups/recap.ts:147-173 (bestPossible = official total + bench deficit; efficiency = official total / that), shown by components/league-lineups/lineup-summary.tsx:59-72 and 160, and components/league-lineups/week-recap.tsx:139-160.
   The arithmetic assumes the official total is what the lineup scored. That was true until C23. With an override it is not.
   Failure case: league 1312825732350607360, week 2, roster 2. The lineup scored 133.45 and the commissioner set 0. After 0437 the page says "Scored 0.0, points scored by the lineup you set", and "Best you had" is only the bench deficit (for example 12.4), described as "points the best legal lineup out of the same roster would have scored". Efficiency reads 0%. If the game was lost, "Your best possible lineup scored 12.4, which still would not have caught ...". The player rows on the same page add to 133.45. The other way round, league 1388744681331892224, week 10, roster 8 (164.34 set to 204.30): "Best you had" starts from 204.30, which no lineup scored.
   The Decisions page takes efficiency from the players' points, so the two pages disagree about the same week.
   The matchup page foot (components/league-schedule/matchup-table.tsx:366-420) has the same mismatch, Final beside Best lineup and Difference, with nothing to explain it. Its labels are not false. The Discord recap line about a team that won under its projection (lib/league-relay/commentary.ts:531-546) also uses the overridden total.
   Fix: pass an "overridden" flag from the row's metadata (already selected in lib/league-lineups/data.ts and lib/league-schedule/data.ts). When set: keep the official score as Scored; take Best and efficiency from the players' points (optimization.optimalTotal and setTotal); leave out the "bench would have won" and "still would not have caught" sentences; show one line such as "The commissioner set this score on Sleeper, so it does not match the players' points." Use the same line under the matchup table. Put the check beside matchupScore so custom_points is still read in one place. Add a recap test with an override of 0.

2. LOW. The "no score at all" protection misses a normal sync in the offseason.
   Where: lib/league-matchups.ts:695.
   It covers weeks being rechecked, and scored final weeks only under force. When Sleeper's state is "off" for the same season, resolveCurrentWeek gives 1, so weeks 1 to 3 are in the ordinary fetch window and are not rechecks. An all-zero answer for week 1 then writes 0 over every stored final score, and is_final stays true.
   Unlikely, but it is the exact case the protection exists for. The code already holds what it needs.
   Fix: drop "force &&", so any week that is stored settled and scored is protected. Add a test with currentWeek 1. The same block could also keep a stored final score when one roster comes back with neither figure; today that roster is written as 0.

3. LOW. A correction can leave Power Pulse on the old score for up to 12 hours if the pass that saw it did not finish.
   Where: lib/league-power-pulse.ts:632 with lib/league-matchups.ts:779-795.
   finalWeeksChanged is the only signal and is not stored. If week 3 is corrected and written while week 8 fails, Power Pulse skips for the failed week. The next pass finds week 3 unchanged, so finalWeeksChanged is empty and the old cached row, still inside its 12 hours, is called fresh. The same follows when the second chunk of an upsert fails.
   It heals by itself. The simple fix is to treat a cached row as stale after a skipped or error verdict once the backoff has passed. Acceptable to leave as a known limit. This is C22 code, so the other reviewer should see it too.

4. LOW. The backlog is larger than the spec says.
   The spec counts rule 1 only (1,774 weeks for active leagues, about 5,100 in all). Counting rule 2 as well, from live data today: 2,261 weeks across the 197 leagues synced in the last 7 days, and 6,182 across 1,479 leagues. The most in one league is still 16, and none is over. It is still spread by views and by the token bucket, so no code change. Correct the figures in the release notes.


C23: EVERY READER OF A MATCHUP SCORE
custom_points is read only in lib/matchup-score.ts and the loadCompletedResults select. All readers below use the stored points column unless stated.
- Matchups board, matchup page, two-leg rounds, bracket scores: lib/league-schedule/data.ts. Stored points.
- Matchup share images: the same view. Stored points.
- Standings and records, finishing places, FAAB chopped order, Manager Pulse: Sleeper's own roster and bracket records, which already count the override. Spec evidence, not rechecked against Sleeper.
- Power Pulse form: loadCompletedResults. Stored points. Schedule strength and simulation read pairings and records, not scores.
- Power Pulse and win chance for a week in progress: add up player points, so an override is ignored until the week is final, while the live score beside them shows it. Accepted in the spec.
- Manager Ledger (Decisions page and its image): lib/manager-ledger/load.ts. Stored points for result and median, players' points for efficiency.
- Leaderboards and their images: loadSettledWeeks. Stored points.
- Lineups page: stored points. See finding 1.
- Activity feed results: stored points; old weeks compared through compareAll.
- Discord relay: the schedule board and matchup view. Stored points.
- Live lineups: matchupScore on the live answer.
- Positional WAR reads no matchup score. Blueprint and the trade finder read none directly.
No reader still shows the original score as the team's score.

Override values: 0 counts; null, missing and a string fall back to points; a negative number is stored as given. No test covers a negative one, and no live row has one.


C23: CACHES
- No cached shape changed, so no key needs a new version.
- Manager Ledger: its fingerprint holds the points total, so it recomputes on the next Decisions visit after 0437.
- Power Pulse: 0437 changes points in SQL, so finalWeeksChanged stays empty for those rows. It recomputes on its 12 hour life. The four frozen leagues among the 12 have no Power Pulse or Ledger rows to be wrong.
- Leaderboards view: Vercel data cache, 10 minutes, survives the deploy, and an expired entry can be served once more. The first view of an affected league may show the old score, the next does not.
- Live lineups: the minute is in the key, so an old object is never found.
- Matchup share image: up to 1 hour at the edge, then possibly one stale copy within a day.
Nothing needs a manual rebuild. To clear one league at once, use its Refresh button.


MIGRATION 0437
- SELECT form run now: total 81, to_change 71, leagues 12, all as stated. 5 are overrides of 0, none negative. Every other row has custom_points null.
- It touches only points, and only rows with a numeric custom_points. Running it twice changes nothing the second time.
- Rounding: I compared round(numeric, 2) with the code's Math.round formula on all 81 rows. Identical, so the next sync does not flip a value. The two could differ by 0.01 only on a negative half cent.
- 38 rows are not final, as the spec says. They then count as scored and open, and the next sync finalizes them.
- After the deploy is the right order: old code would write the original score back.


C21: CONFIRMED
- When a week is owed: all three rules match the spec, each turns off from synced_at, and an unknown time never makes a week owed.
- No endless loop. Rule 1 ends with the first fetch 72 hours after kickoff. Rule 3 ends with one fetch. Rule 2 in a league that never agrees asks at most once a day, up to 14 requests, and only when someone syncs it. Today 258 bracket leagues disagree and only 1 of them had every week fetched late enough, so nearly all should clear on one recheck.
- A failed recheck is null, writes nothing, keeps synced_at, stays out of failedWeeks and leaves ok true. An empty or all-zero recheck only moves synced_at.
- Budget: every request goes through getSleeperMatchups, mapLimit and the token bucket. No sleep, no script, no cron added.
- A complete league is not stamped while a recheck failed. The final capture runs with force, so a failed week there is a real failure and the league is not frozen.
- Week in progress: never a recheck. Offseason: none (see finding 2 for the ordinary window). Past season not yet frozen: rules 2 and 3 when the calendar is unknown, then the forced final capture. No playoffs and chopped: rules 1 and 3. Best ball: the same rules. Frozen: returns first.
- Every return path sets both new fields.
- A cached Power Pulse run that rechecks a week leaves the feed for the next real sync, where compareAll finds the difference.
- Core writes to rosters and league_users are all in lib/league-pulse.ts. These two changes add no write to leagues, rosters, league_users or league_transactions.


CHECKS RUN
- npx vitest run on the matchup-score, league-matchups, power-pulse/load, live-lineups, league-power-pulse, footprint, capture-set, league-pulse and league-activity tests: 20 files, 432 passed.
- npx tsc --noEmit -p .: no errors.
- npm run verify:idp-invariant: "RESULT: every sampled ordinary league is identical."
- Tests: the new ones assert the real rules. The one changed fixture (gapSlate) replaces an impossible sync time and the old expected lists are unchanged. None weakened, no guard test touched.


NOT CHECKED
- Sleeper's live API. The place of custom_points was confirmed from 81 stored raw answers, not a new request.
- How long after a game Sleeper applies stat corrections.
- Pages in a browser. Finding 1 comes from the code and the stored rows; the 12.4 is an illustration.
- Migration 0437 was not run, only its SELECT form.
