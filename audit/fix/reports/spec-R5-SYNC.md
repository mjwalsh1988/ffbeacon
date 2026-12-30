SPEC R5-SYNC: FIVE LEAGUE SYNC CHANGES (C21, C22, C23, C27, C28)

Written 2026-12-30 against commit d13f8598. Read-only work: code trace, SELECT queries on production, and GET requests to Sleeper's public API for 15 leagues. Line numbers are from that commit and will move as the pieces land, so find code by function name.

No OWNER QUESTION. All five can be built from the answers given.


1. BUILD ORDER

Build one after another, never at the same time. Each is its own task and its own commit.

1. C23 overrides. First, because C21 adds up stored points and is wrong until overrides are in them.
2. C21 recheck final weeks. Adds two result fields that C22 uses.
3. C22 scores on every real sync.
4. C27 three week look back.
5. C28 mascot lines.

Files shared between pieces:
- lib/league-matchups.ts and its test: C23, C21, C22
- lib/league-power-pulse.ts and its test: C21 (test stub only), C22
- lib/power-pulse/load.ts: C23 only
- lib/league-pulse.ts: C22, C27, C28
- lib/league-activity/project.ts and its tests: C22 (results half), C27 (moves half)

Migrations: 0437 for C23, 0438 for C28. Both only change data, and both run AFTER the deploy. C21, C22 and C27 need none. No new table, column or policy, so no types to regenerate.

Every piece ends with npx tsc, eslint on its files, its own test files, and npm run verify:idp-invariant. C28 can skip the last one.


2. FACTS CHECKED THAT THE DESIGN RESTS ON

- Overrides. 81 stored rows in 12 leagues carry a numeric custom_points. All other rows have the key set to null. For the rosters in finished regular seasons, stored points with the override swapped in equal Sleeper's own season points exactly. That includes the overrides of 0, so 0 is a real override. Null means none.
- Override values carry float noise, such as 88.41000366210938. They must be rounded to 2 decimals. After rounding, 71 of the 81 rows change.
- Sleeper's season points (rosters.points_for) cover regular season weeks only.
- 5,058 final league-weeks, in 1,478 leagues, were last fetched less than 72 hours after the week's last kickoff. 197 leagues synced in the last 7 days hold 1,774 of them. The most in one league is 16.
- Season points as a check: where every final week was fetched late enough, 98 leagues agree and 12 do not. Six of the 12 are chopped, and the four I asked Sleeper about all have playoffs off and disagree on Sleeper itself. So the check is used only for leagues with a playoff bracket.
- Of six bracket leagues with a stored mismatch that I asked Sleeper about live, five now agree exactly, so a recheck fixes those. The sixth (1315039157147402240) still disagrees by 1 to 4 points on Sleeper itself.
- A case the check cannot see is league 1307055300896911360. Its commissioner changed scoring mid-season. Sleeper rescored the weeks but not the season points, so the season check cannot see it. The league does have a stored scoring_change activity row, which is why C21 has rule 3.
- Float drift in season points never passes 0.02 in the exact cases. Real corrections of 0.1 are common. The tolerance is 0.05.
- Trades in 2026 that went through more than 14 days after the offer: 74 stored. More than 21 days: 47. More than 28: 36. Many are from the offseason, when the week does not move.
- Mascot text keys: 202 league_users rows in 73 leagues hold a mascot_message_leg_N key; 103 of them have text. No other table I searched holds one (rosters, leagues, league_activity, On The Clock draft cache and snapshots, Manager Pulse cache and live reports). There are no triggers on league_users or league_matchups.


3. C23, COMMISSIONER OVERRIDES

Today
- lib/league-matchups.ts syncLeagueMatchups stores m.points (line 498 and 506) and tests weekHasScoring on m.points (489). custom_points survives only in metadata.
- lib/league-schedule/live-lineups.ts:86 already uses custom_points, unrounded.
- lib/power-pulse/load.ts loadCompletedResults (1077, 1085) leaves out a row whose metadata.points is null.

Rule
- A team's score for a week is custom_points when that is a finite number, 0 included, rounded to 2 decimals. Otherwise it is points, as today. Null, missing or non-numeric custom_points means no override.
- Applied once, when the row is written. league_matchups.points is the result everywhere. metadata keeps both of Sleeper's numbers.

Changes
1. New file lib/matchup-score.ts, pure, no imports:
   export function matchupScore(m: { points?: number | null; custom_points?: number | null }): number | null
   Returns the rounded override, else points if finite, else null.
   It is its own file because live-lineups.test.ts mocks all of lib/sleeper.
2. lib/league-matchups.ts: use matchupScore(m) ?? 0 for the stored points and for weekHasScoring. Never read m.points directly there again.
3. lib/league-schedule/live-lineups.ts:86: points: matchupScore(m).
4. lib/power-pulse/load.ts loadCompletedResults: also select custom_points:metadata->custom_points. Skip a row only when both raw values are null or undefined.
5. Comment on SleeperMatchup.custom_points in lib/sleeper.ts: the commissioner's override; read it through matchupScore.

Do not change starter_points, player_points or any page. The lineup and Decisions pages already show the stored official total beside the players' own points, so with an override the players will not add up to the total. Sleeper shows the same.

Calls: none added.

Caches: no version bump. The Manager Ledger fingerprint already includes the points total. Power Pulse recomputes within its 12 hour life; C22 makes later changes immediate. The live-lineups cache lives 60 seconds.

Migration 0437_matchup_points_use_commissioner_override.sql. Yes, a one-time repair is needed: frozen leagues are never fetched again, and old final weeks may not be.
  Header comment: what it does, "apply after the new code is deployed", and the unchanged access matrix for league_matchups copied from 0162.
  update public.league_matchups
     set points = round((metadata->>'custom_points')::numeric, 2)
   where jsonb_typeof(metadata->'custom_points') = 'number'
     and points is distinct from round((metadata->>'custom_points')::numeric, 2);
- Leave is_final and synced_at alone. 38 of the 81 rows are not final (weeks stored as 0 that the commissioner filled in by hand). With points they count as scored and open, so the next sync fetches and finalizes them.
- Record first:
  select count(*) as total, count(*) filter (where points is distinct from round((metadata->>'custom_points')::numeric, 2)) as to_change, count(distinct league_id) as leagues from public.league_matchups where jsonb_typeof(metadata->'custom_points') = 'number';
  On 2026-12-30: 81, 71, 12.
- Run about 15 minutes after the deploy, so no old-code request can write the original score back. Then to_change must be 0. Check once more the next day.
- The activity log is not repaired by SQL. 21 recorded games touch an overridden score. C22 rewrites them the next time each league syncs, and on the next view for the one frozen league (one game).

Edge cases
- Failed read (null): unchanged, nothing written.
- Override entered for a week not yet played: points are stored, is_final stays false because the week is not past.
- Week in progress with an override: the total shows it. Power Pulse's live week (loadLiveWeek) adds up player points and ignores it until the week is final. Accepted.
- Best ball, chopped and no-playoff leagues: same rule. The chopped cut line uses the override, as Sleeper does.
- An absurd override (one league stores 800085) is still what Sleeper counts. Do not clamp.

Tests
- lib/matchup-score.test.ts: override wins; 0 wins over 133.45; null, missing and a string fall back; 88.41000366210938 gives 88.41; both null gives null.
- league-matchups.test.ts: an override is stored in points while metadata keeps both; a past week with points 0 and an override becomes final.
- power-pulse/load.test.ts: null points with an override is kept; null with none is still left out.
- live-lineups.test.ts: the override is rounded.

Reviewer: grep that nothing outside matchup-score.ts reads custom_points except the load.ts select; the SQL and matchupScore agree on 0, null and rounding.


4. C21, RECHECK FINISHED WEEKS

Today
- weekAwaitsScore (lib/league-matchups.ts:177) returns false for a settled week, so weeksToFetch (199) never asks for it again. Only force does.

Rule. In a normal (not forced) sync, a week is OWED A RECHECK when it is before currentWeek, every stored row is final, the league is not frozen, and any of these is true. "Fetched" means the week's stored synced_at.

1. Stat corrections. The last fetch was less than 72 hours after the week's last kickoff, AND either 72 hours have now passed since that kickoff, or the last fetch is at least 12 hours old.
   So a week is looked at up to about twice a day until the correction window closes, then once more, then never again under this rule. Unknown kickoff: not owed.
2. Season points disagree. The league has a playoff bracket (playoff_week_start a positive integer) and a valid last_scored_leg. Take weeks start_week to the smallest of last_scored_leg, playoff_week_start - 1 and currentWeek - 1. If every one of those weeks is stored and final, and for any roster with points_for above 0 the sum of stored points differs from points_for by more than 0.05, then each of those weeks last fetched at least 24 hours ago is owed. Round the sum to 2 decimals before comparing. Skip a roster whose points_for is not finite. If any week is missing or open, this rule says nothing.
3. Scoring edited. The league's newest league_activity row with kind 'scoring_change' has an occurred_at later than the week's last fetch.

Why no new column: a recheck updates synced_at, and all three rules turn themselves off from that.

A RECHECK CAN NEVER MAKE A GOOD WEEK WORSE:
- Failed request: write nothing for the week and leave its synced_at, so it is asked again. Do NOT add it to failedWeeks and do not set ok to false. Add it to the new field recheckFailedWeeks. Otherwise one timeout on an old week would stop Power Pulse.
- Empty answer, or an answer where no team has a score: keep the stored rows and update only synced_at, through the existing emptyPlayedWeeks path.
- The "no team has a score" protection also applies to a forced sync for a week whose stored rows are final with points.
- is_final stays true (storedFinal already does this).

Changes, all in lib/league-matchups.ts
1. Constants: STAT_CORRECTION_MS = 72 hours (exported), RECHECK_IN_WINDOW_MS = 12 hours, MISMATCH_RECHECK_MS = 24 hours, SEASON_POINTS_TOLERANCE = 0.05. In lib/league-pulse.ts replace SETTLING_PERIOD_MS with STAT_CORRECTION_MS so the two cannot drift.
2. StoredWeekState gains recheck?: boolean. weeksToFetch adds a settled week before currentWeek when recheck is true. Leave weekAwaitsScore and matchupSlateIsSettled as they are: a week owed a recheck is still settled.
3. New pure exported function weeksOwedRecheck(input), taking now, currentWeek, per-week { week, settled, syncedAt, pointsByRoster }, kickoffs, bounds, playoffWeekStart, season points by roster id, and the scoring change time. Returns the week numbers. No reads inside it.
4. syncLeagueMatchups:
   - add playoff_week_start:metadata->settings->playoff_week_start to the leagues select;
   - when not forced, not frozen and at least one stored week before currentWeek is settled, run three reads together: loadLastKickoffByWeek, rosters (sleeper_roster_id, points_for) for the league, and the newest scoring_change row (occurred_at, order descending, limit 1, maybeSingle). Reuse the kickoff map for askedAfterPlayed instead of the present needsCalendar read; keep that read for when this block does not run;
   - a failed rosters or activity read is logged with console.warn and its rule is skipped. It never fails the sync;
   - return two new fields on MatchupSyncResult, set on every return path (empty lists on the early ones):
     recheckFailedWeeks: number[]
     finalWeeksChanged: number[], the weeks where this run wrote at least one final row that was not final before or whose points differ by 0.005 or more. Fill it only after the upsert succeeds.
5. Update the file header: a settled week is now rechecked, with the three rules in short.
6. lib/league-pulse.ts captureLeagueRawData: when the matchup result has recheckFailedWeeks, treat a complete league as still settling, so capture_completed_at is held and the recheck is tried again. In C21 this covers the includeMatchups branch; C22 covers the other.

Calls
- In season: at most about 6 extra requests per league per week, and only if someone syncs it that often.
- Once per league after the deploy, for the backlog: 9 on average for active leagues, 16 at most. About 1,800 for the leagues active this week, about 5,100 if every league is ever opened. It spreads out as leagues are viewed. Do not write a script to do it at once.
- Rule 2 in a league that never agrees: up to 14 requests a day, only on days it is synced.
- All go through getSleeperMatchups, mapLimit at 6 and the token bucket. An interactive view that cannot get a token in 1.5 seconds counts that week as recheckFailed and carries on.
- Three small database reads are added per real sync.

Caches: none to version.

Edge cases
- Offseason: resolveCurrentWeek gives week 1 for the same season, so no week is before it and nothing is rechecked. In the NFL postseason it gives 19, so all weeks qualify.
- Week in progress: not before currentWeek, so never a recheck.
- No playoffs or chopped: rules 1 and 3 only.
- Playoff weeks: rules 1 and 3. Season points say nothing about them.
- Best ball: same rules.
- Already finished and stamped leagues (10 today): a page view does not sync them. The Sync and Refresh buttons do, and the one full capture in March covers all.
- Frozen: returns before any of this.
- A stat correction that changes a result already posted to Discord is not posted again.

Tests in league-matchups.test.ts
- Fixture first: gapSlate stores final weeks as synced on 2026-09-01, before they were played, which cannot happen and would now count as owed. Sync its final weeks 4 days after their own kickoff in every case, and leave the open weeks as they are. The existing expected week lists must then still hold. The fake client needs rosters and league_activity tables. The stub in league-power-pulse.test.ts throws on unknown tables, so it needs the same two.
- weeksOwedRecheck: fetched 20 hours after kickoff with now at 24 hours, no; now at 33 hours, yes; now at 73 hours, yes; fetched at 73 hours, no; unknown kickoff, no; mismatch of 0.02, no; of 0.1, yes; mismatch but fetched 23 hours ago, no; no bracket, no; one open week in the span, no; points_for 0, no; scoring change after the fetch, yes; before it, no; current and later weeks, never.
- syncLeagueMatchups: a corrected score is written, stays final and is in finalWeeksChanged; an identical one is not in it; a failed recheck gives ok true, failedWeeks empty, recheckFailedWeeks set, nothing written; empty and all-zero answers only update synced_at; a forced all-zero answer does not overwrite a scored final week; a failed rosters read still syncs.

Reviewer: that no path turns a recheck failure into failedWeeks; that every rule switches off after one successful fetch (rule 2 for 24 hours); that no return path leaves the new fields undefined.


5. C22, SCORES ON EVERY REAL SYNC

Today
- runSharedDerivedPass (lib/league-pulse.ts:1214) calls the capture with includeMatchups false and leaves scores to refreshPowerPulse, which returns early when Power Pulse is not stale (lib/league-power-pulse.ts:635). Scores can be 12 hours old after a sync that says it worked.
- captureLeagueRawData checks the slate while the Power Pulse run that repairs it is still going (1641 to 1672), so the first pass after a gap records a false "incomplete: matchups".

Rule
- Whenever the derived pass pulls from Sleeper (`pulls`: the core really resynced, force, or a capture is owed), it syncs matchups once, whatever state Power Pulse is in. Power Pulse then uses that result and does not fetch again.
- A cached page view is unchanged: Power Pulse syncs matchups itself if it is stale.
- If the sync changed a final score or finalized a week, Power Pulse recomputes even if its row is fresh.

Changes
1. lib/league-matchups.ts, new export:
   export type LeagueSlateSync = MatchupSyncResult & { currentWeek: number | null };
   export async function syncLeagueSlate(supabase, { leagueRowId, sleeperLeagueId, season }, { force }): Promise<LeagueSlateSync>
   Reads getNflState, resolves the week with resolveCurrentWeek, calls syncLeagueMatchups. Unknown week: ok false, currentWeek null, empty lists, no request. It never throws: a throw becomes ok false with the message in error, plus console.warn.
2. lib/league-pulse.ts runSharedDerivedPass:
   const slate = pulls && !league.frozen_at ? timed("matchups", () => syncLeagueSlate(...)) : Promise.resolve(null);
   - Power Pulse: slate.then((s) => refreshPowerPulse(supabase, leagueRowId, { force, rostersChangedAt, slate: s }))
   - Capture: pass slate as a new option (below). It still starts at once, beside the slate.
   - Results stay after Power Pulse, as now, and get compareAll (item 5).
   Rankings do not wait for the slate.
3. lib/league-pulse.ts captureLeagueRawData: CaptureRawOptions gains slate?: Promise<LeagueSlateSync | null>. In the branch where includeMatchups is false, await it before the two existing checks. If the result is not null and (ok is false or failedWeeks is not empty), result.matchups is "failed". Then keep the existing row count and playedWeekIsMissing checks. If recheckFailedWeeks is not empty, a complete league counts as still settling. Rewrite the long comment there and the one on includeMatchups: the race it describes is gone.
4. lib/league-power-pulse.ts:
   - refreshPowerPulse options gain slate?: LeagueSlateSync | null. After loading the league, stale is true when slate?.finalWeeksChanged.length is above 0; otherwise ask powerPulseIsStale as now. Pass slate on to calculateLeaguePowerPulse.
   - calculateLeaguePowerPulse options gain the same. Use the slate as matchupSync only when slate.currentWeek equals the week it resolved itself; otherwise call syncLeagueMatchups as today. Everything after that (database error, failedWeeks, noScheduleYet) is unchanged.
   - Add the new trigger to the doc comment on refreshPowerPulse.
5. lib/league-activity/project.ts: projectResultActivity options gain compareAll?: boolean. When true and not forced, read week, matchup_id, sleeper_roster_id, points for the season's final rows (at most 576, under the row cap), compare each recorded game's two side scores with them, and add any week that differs to the weeks to read. A failed read is logged and skipped. The caller passes compareAll: pulls || Boolean(league.frozen_at). The frozen case costs one small read a view and is what repairs the one frozen league from C23.
   A correction that changes only bench points is not picked up until a Refresh. Accepted.
6. lib/league-relay/relay.ts: no code change. The direct call in the preview and recap windows stays, because it is what stops a post built on a failed sync. Correct the comment above it: the derived pass now syncs matchups on every tick, and this second call is the check. The relay must not be left out: it keeps the league's 60 minute cache warm, so without it members of that league would never trigger a real sync.

Calls
- About 3 per real sync (current week and two ahead): 2 in week 17, 1 in week 18, 0 after it. None extra when Power Pulse was stale anyway, since it no longer fetches.
- An undrafted league with no stored schedule costs 1, the probe.
- Relay: up to 288 more a day for the one active community league. The budget allows 600 a minute.
- getNflState is remembered for 60 seconds.

Caches: none to version. noteLeagueDerived already clears the in-memory page reads.

Edge cases
- Failed week: capture_error says "incomplete: matchups", capture_completed_at is not stamped, and captureIsOwed retries 15 minutes later. A stale Power Pulse skips and keeps its rows; a fresh one is left alone.
- Offseason: currentWeek is 1, so weeks 1 to 3 are asked for on a real sync. Accepted; it is the same request Power Pulse makes today.
- Finished league: syncs only through Sync, Refresh or while still settling, as today.
- No playoffs, chopped, best ball: no difference.
- Week in progress: scores refresh on each real sync (60 minutes apart). Power Pulse keeps its own 1 hour game-day life and is not forced by live points.
- Force: the slate runs with force, 18 weeks once. Power Pulse must not fetch them again.

Tests
- New lib/league-pulse-slate-order.test.ts, in the style of league-pulse-activity-order.test.ts: a real resync with a fresh Power Pulse still calls syncLeagueSlate once; Power Pulse starts after it and receives its result; capture's transaction request does not wait for it; a cached view does not call it; a frozen league does not; an owed capture does.
- league-power-pulse.test.ts: with a matching slate, syncLeagueMatchups is not called; with a slate for another week or an unknown one, it is; finalWeeksChanged recomputes a fresh row; an empty list does not; failedWeeks in the slate gives the "incomplete schedule fetch" skip and writes no rows.
- league-footprint-sync.test.ts: its mock of lib/league-matchups (line 72) keeps the real module except syncLeagueMatchups, so syncLeagueSlate must be mocked there too, or it calls the real sync. Mocked results also need the two new list fields. A failed slate leaves capture_completed_at unset; recheckFailedWeeks on a complete league holds the stamp.
- project-results.test.ts: compareAll rewrites an old recorded week whose score changed, does not read weeks that match, and still works when the thin read fails. The existing force cases must pass unchanged.
- syncLeagueSlate: unknown week makes no matchup request; a throw becomes ok false.
- Read league-capture-set.test.ts and do not edit it. This design does not break it.

Reviewer: count Sleeper calls on one resync with Power Pulse stale and with it fresh, and on force (18, not 36); check that nothing in the pass can reject because of the slate; check that a failed slate is never followed by a completed stamp.


6. C27, LATE TRADES

Today
- syncTransactions (lib/league-pulse.ts:1937) resumes at the newest stored week minus 1. Sleeper files a move under the week it was offered, so a trade offered in week 3 and accepted in week 6 is never read.
- A second gap would hide it even once stored: lib/league-activity/project.ts:55 re-reads only 7 days of moves by offer date, so the trade would never appear in the league's activity feed.

Rule
- Resume at the newest stored week minus 3, never below 0. Force still starts at week 0.
- The activity feed re-reads 35 days instead of 7. The walk now reaches four league weeks (28 days); the rest is slack.

Changes
1. lib/league-pulse.ts: const TRANSACTION_LOOKBACK_WEEKS = 3, used in place of 1. Rewrite the comment: a partly played week, and a trade accepted up to three weeks after the offer.
2. lib/league-activity/project.ts: TRANSACTION_OVERLAP_MS = 35 days. Read the known keys with fetchAllRows, ordered by id, because five weeks of a busy league can pass 1,000 rows (the highest five-week total since June is 1,427). A failed key read stays harmless: the unique key ignores repeats.

Calls: two more per real sync. The whole walk is at most 6 requests, still one parallel batch. For the relay's one league, up to 192 more a day.

Caches: none. The Manager Ledger counts transactions in its fingerprint, and the core stamps the roster change.

Edge cases
- One failed week throws, nothing is saved, and the capture is retried, as today.
- Offseason: all offseason moves sit in week 1 or 0, so they are already covered.
- A finished season with no last_scored_leg still stops at week 18.
- The feed files a late trade under its offer date, as it does every move. The Discord relay uses the processed time and will post it.
- Trades accepted more than three weeks after the offer still need Refresh. The final capture in March collects any left.

No one-time step. Trades already missed inside the last three weeks arrive on each league's next sync.

Tests
- league-footprint-sync.test.ts: newest stored week 6 starts the walk at 3; week 2 starts at 0; none stored starts at 0; force starts at 0.
- lib/league-activity/project.test.ts: a trade offered 25 days before the newest recorded move is recorded; more than 1,000 known keys are all read and nothing is written twice.

Reviewer: that the look back and the overlap were both changed, and the key read is paged with a stable order.


7. C28, MASCOT LINES

Today
- upsertLeagueUsers (lib/league-pulse.ts:2189) stores Sleeper's whole member object. league_users is readable by anyone.

Rule
- Before saving a member, remove every key inside the object's own metadata that starts with "mascot_message_leg". Those are the lines managers write at opponents.
- Keep everything else. In particular keep mascot_message (it only ever holds "on" or "off"), mascot_message_emotion_leg_N (a pose name such as "idle"), mascot_item_type_id_leg_N and show_mascots. None is written text. The owner approved removing the lines, and the project rule is to keep the rest of the original object.
- This is the second approved exception to that rule, after league chat.

Changes
1. New file lib/sleeper-mascot-lines.ts:
   export function withoutMascotLines<T extends { metadata?: unknown }>(user: T): T
   Returns the user unchanged when metadata is not a plain object. Otherwise returns a copy; never change the input. Header comment in the style of lib/sleeper-league-chat.ts.
2. lib/league-pulse.ts upsertLeagueUsers: metadata: withoutMascotLines(u).
On The Clock needs nothing: lib/on-the-clock/sleeper-sync.ts:349 builds its own short member object, and its stored rows hold none of these keys.

Calls and caches: none.

Migration 0438_clear_league_user_mascot_lines.sql, after the deploy:
  Header comment: purpose, "apply after the new code is deployed", and the unchanged access matrix for league_users copied from 0021.
  update public.league_users
     set metadata = jsonb_set(metadata, '{metadata}', (
           select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
             from jsonb_each(metadata->'metadata') e
            where not starts_with(e.key, 'mascot_message_leg')))
   where jsonb_typeof(metadata->'metadata') = 'object'
     and exists (select 1 from jsonb_object_keys(metadata->'metadata') k
                  where starts_with(k, 'mascot_message_leg'));
- Record first, and expect 0 afterwards:
  select count(*) from public.league_users where jsonb_typeof(metadata->'metadata') = 'object' and exists (select 1 from jsonb_object_keys(metadata->'metadata') k where starts_with(k, 'mascot_message_leg'));
  On 2026-12-30: 202 rows, holding 376 such keys. I ran the new value as a SELECT: it leaves none behind and removes exactly those 376.
- Run about 15 minutes after the deploy and count again the next day, because an old request could still write one back.
- This text cannot be restored from our side. That is the intent.

Edge cases: a failed member read (null) writes nothing, as today. A member with null metadata is stored as is.

Tests
- lib/sleeper-mascot-lines.test.ts: removes the leg text keys; keeps mascot_message, the emotion keys, item keys and team_name; null, missing and array metadata pass through; the input is not changed.
- league-footprint-sync.test.ts: the league_users upsert carries no leg text and still has team_name.

Reviewer: that every write of a Sleeper member object is covered; that the SQL and the code match the same prefix; that mascot_message_emotion_leg_N survives both.


8. AFTER THE DEPLOY, IN ORDER

1. Wait about 15 minutes.
2. Record the C23 counts, apply 0437, confirm to_change is 0.
3. Record the C28 count, apply 0438, confirm 0.
4. Sync league 1312343542701490176 once with the Sync button. Roster 3, week 2 should show 132.28, and the week 2 result in the activity feed should match.
5. The next day, run both counts again. Both should be 0.
6. For a few days watch for league pages slowed by the one-time backlog, and for capture_error values of "incomplete: matchups".


9. KNOWN LIMITS

- A commissioner who overrides an old week in a league without playoffs is noticed only on Refresh. In a bracket league rule 2 finds it on the next sync at least a day after the last fetch. The same goes for an old playoff week in any league.
- Sync still answers "ok" when one week of scores did not come back. The capture error is stored and retried after 15 minutes. Telling the member would be new wording and is not part of these answers.

Not verified: how long after a game Sleeper applies NFL corrections. The 72 hours comes from the research report and matches the settling period the code already uses.

## Correction to the backlog figures (from review R5-SYNC-A)

The figures above (1,774 weeks for active leagues, about 5,100 in all) count
rule 1 only. Counting rule 2 as well, from live data on the review date: 2,261
weeks across the 197 leagues synced in the last 7 days, and 6,182 across 1,479
leagues. The most in one league is still 16. No code change: it is still spread
by page views and by the token bucket.
