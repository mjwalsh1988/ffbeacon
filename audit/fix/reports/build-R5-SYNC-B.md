Build report R5-SYNC-B: C22 scores on every real sync, C27 late trades, C28 mascot lines

Design: audit/fix/reports/spec-R5-SYNC.md, sections 5, 6 and 7. Built on top of R5-SYNC-A.

C22
- lib/league-matchups.ts: syncLeagueSlate and the LeagueSlateSync type.
- lib/league-pulse.ts: runSharedDerivedPass syncs the slate once when it pulls and the league is not frozen, hands it to Power Pulse and to the capture, and passes compareAll to the result projection. CaptureRawOptions has slate; the derived branch waits for it, fails the matchup stage on a failed or incomplete sync, and holds a complete league's stamp on a failed recheck. Comments rewritten.
- lib/league-power-pulse.ts: slate option on refreshPowerPulse and calculateLeaguePowerPulse.
- lib/league-activity/project.ts: compareAll and changedRecordedWeeks.
- lib/league-relay/relay.ts: comment only.

C27
- lib/league-pulse.ts: TRANSACTION_LOOKBACK_WEEKS = 3.
- lib/league-activity/project.ts: overlap 35 days; known keys read with fetchAllRows ordered by id, a failed read logged.

C28
- New lib/sleeper-mascot-lines.ts; upsertLeagueUsers stores withoutMascotLines(u). It is the only write of a member object (grep of from("league_users")).
- Migration 0438, unapplied.

Extra item: forced sync told "no schedule yet"
- Not covered by C22. The probe now runs only when no week is stored, so a league with stored weeks is never told it has no schedule, on force or otherwise. A forced sync of such a league asks all 18 weeks in one pass (the same 18 as before when the probe answered). Failed weeks still go to failedWeeks; empty ones do not. Tests added.

DEPARTURES
- The probe condition above (added by the task, not in the spec).
- The C27 activity tests are in a new file, lib/league-activity/project-moves.test.ts, because project.test.ts holds only pure-function tests with no client.

DATABASE STEP
Apply supabase/migrations/0438_clear_league_user_mascot_lines.sql about 15 minutes AFTER the deploy (after 0437).
Count before, after and the next day:
  select count(*) from public.league_users where jsonb_typeof(metadata->'metadata') = 'object' and exists (select 1 from jsonb_object_keys(metadata->'metadata') k where starts_with(k, 'mascot_message_leg'));
Before, read on 2026-12-30: 202 rows (376 keys, 73 leagues). Expected after, and the next day: 0.
Read-only check of the prefix: it matches exactly those 376 keys and none of the emotion keys.
0437 counts are in build-R5-SYNC-A.md.

DASHBOARD STEP
None.

Visitor-facing sentences
None new or changed.

Checks
- npx vitest run (lib/league-matchups, league-power-pulse, league-footprint-sync, league-pulse*, league-activity, league-capture-set, league-relay, sleeper-mascot, matchup-score, power-pulse/load, live-lineups): 43 files, 731 tests passed.
- npx tsc --noEmit -p .: no errors.
- npx eslint on the changed files: no errors, no warnings.
- npm run verify:idp-invariant: exit 0, "RESULT: every sampled ordinary league is identical."

Noticed, not fixed
- A past season league that is not yet frozen syncs its slate twice in one pass (the derived pass and the final capture). Power Pulse and the capture did the same before this change.

## Review fixes

Findings from review-R5-SYNC-A.md (A) and review-R5-SYNC-B.md (B). No migration
was changed.

A1, commissioner override on Lineups and the matchup table. A new check,
scoreSetByCommissioner (lib/matchup-score.ts), is true only when the stored
score is the override and differs from Sleeper's calculated points. When true,
Lineups keeps the official score, takes the best lineup and efficiency from the
players' points, drops both bench sentences and says who set the score. The
matchup table says it under the totals.

New visitor-facing sentences, exactly:
- "The commissioner set this week's score on Sleeper, so it does not match the players' points."
- "points, the score the commissioner set" (screen reader words after the Scored figure)
- "The commissioner set the score for {team} on Sleeper, so it does not match that team's players' points."
- "The commissioner set both scores on Sleeper, so neither one matches that team's players' points."

A2 and B3. An answer with no score no longer overwrites a scored final week,
forced or not. Test with current week 1.

A3 and B4. After a skipped or error Power Pulse verdict, once the retry gap has
passed, a league that is not frozen recomputes however fresh its cached row is.
A failed second upsert chunk now still reports the weeks it may have changed.

A4. Corrected figures added to spec-R5-SYNC.md. No code comment held them.

B1. pulseLeagueDerived returns scoresFailed, carried on the shared in-flight
pass. Sync answers with the existing temporary failure; Sync all with "This
league could not be synced in full", and a retry pulls again; pulseLeague
(Refresh) returns ok false, reason sleeper_failed; the relay records an error
and still relays moves. The calculator's trade import does not need scores, so
it carries on (the failure carries leagueRowId). A failed recheck does not
count. Page views ignore it.

New sentences seen by the admin only, exactly:
- "The league synced, but Sleeper did not return all of its scores." (relay sync detail)
- "Sleeper did not return all of this league's scores" (shown after "Could not sync that league from Sleeper: " when nominating a league)

B2. Trades are read, and their keys compared, with no date window. A forced
pass (Refresh) reads every move. The Discord relay reads league_transactions
with its own 24 hour limit and ledger, not this feed, so old trades are not
announced.

B5. A past season syncs its slate once, forced, without asking for the NFL
week. Its last capture is judged by that slate, with no row count, so a league
with no games still freezes and a missing slate never does.

B6. Removed the unread matchup_id select; added tests for the ordered key read
and a failed key read.

Known limit: a second press of Sync within 60 minutes of a failed one can answer
from the stored copy as before. After 15 minutes it pulls the scores again.

Files: lib/matchup-score.ts, lib/league-lineups/{recap,data,types}.ts,
components/league-lineups/{lineup-summary,week-recap}.tsx and format.ts,
lib/league-schedule/{data,matchup,types}.ts,
components/league-schedule/matchup-table.tsx, lib/league-matchups.ts,
lib/league-power-pulse.ts, lib/league-pulse.ts, lib/league-activity/project.ts,
lib/league-on-demand-sync.ts, lib/league-bulk-sync.ts,
lib/league-relay/relay.ts, app/tools/trade-calculator/import-actions.ts, and
their tests (matchup-score, week-recap, matchup-table-unplayed, league-matchups,
league-power-pulse, project-moves, league-bulk-sync, league-on-demand-sync,
relay-sync-failed, relay-delivery, relay-processed-time, league-pulse,
league-pulse-slate-order, league-footprint-sync).

## Second review fixes

Findings from review2-R5-SYNC.md. No migration was added or changed.

1. Sync retry. A new scoresAreMissing (lib/league-pulse.ts) reads capture_error.
The Sync button (with calculateIfMissing) then goes through the claim and pulls
again at once, and Sync all pulls again on any job. Page views keep the 15
minute gap. captureIsOwed is unchanged.

2. Ledger (model version ledger-9). A week with a set score is stored with
scoreOverridden and Sleeper's calculated points; its best-lineup results equal
the real results. The Lineups season chart takes best available from the
calculated points plus points left (optimal points when absent). Both week by
week tables add the note below.

3. Discord recap. No lineup decision lines, projection swing lines, "cost the
game" line or plus or minus figure for a set score, and one sentence saying who
set it.

4. The matchup share image footnote carries the matchup table's note. The route
was not changed.

5. "Best you had" for a set score is Sleeper's calculated points plus points
left, so ungraded slots are counted.

6. The relay check and the Manager Pulse capture call markPowerPulseOutdated
(lib/league-power-pulse.ts) when a finished score changed. It writes the
existing verdict columns ('skipped', no attempt time), which makes the next view
recompute.

7. Power Pulse uses a finished season's slate whatever week the NFL state names.

8. A Refresh that only missed scores reloads the page and gives the message
below.

New or changed visitor-facing sentences, exactly:
- "In week {n} the commissioner set the score on Sleeper, so it does not match the players' points." (and "In weeks {a}, {b} and {c} the commissioner set the score on Sleeper, so it does not match the players' points.")
- "The commissioner set the score for {name} on Sleeper." (Discord recap)
- "The commissioner set the score for {team} on Sleeper, so it does not match that team's players' points" (share image footnote, no closing period)
- "The commissioner set both scores on Sleeper, so neither one matches that team's players' points" (share image footnote, no closing period)
- "That sync did not finish. Try again in a minute." (Refresh, heard after "Refresh failed: ")

Files: lib/league-pulse.ts, lib/league-on-demand-sync.ts,
lib/league-bulk-sync.ts, lib/manager-ledger/{types,lineup,load,default-settings}.ts,
lib/league-lineups/{season,recap,data}.ts, lib/matchup-score.ts,
lib/league-relay/{commentary,matchup-writeup,relay}.ts,
lib/league-schedule/share-card.ts, lib/league-power-pulse.ts,
lib/use-league-refresh.ts, app/api/leagues/[league_id]/refresh/route.ts,
components/league-lineups/season-charts.tsx,
components/manager-ledger/ledger-detail.tsx,
components/league-schedule/matchup-table.tsx, and tests (refresh route,
league-on-demand-sync, league-bulk-sync, matchup-score, manager-ledger lineup,
league-lineups season, week-recap, commentary, share-card, league-power-pulse).

### Third review fixes (review3-R5-SYNC.md)

1. A capture whose slate sync succeeded and stored no rows (no schedule yet)
now records "incomplete: schedule", so scoresAreMissing is false and a Sync
press answers from the cache. A failed request or a failed count read still
records "matchups". The capture is still not stamped. Rows already saying
"matchups" are rewritten by their next capture.

2. A recap with a set score uses only the plain (heat 0) result lines and no
manager take. No new sentences.

3. No code change. See DATABASE STEP.

Files: lib/league-pulse.ts, lib/league-relay/matchup-writeup.ts,
lib/league-footprint-sync.test.ts, lib/league-relay/commentary.test.ts.

DATABASE STEP: apply 0437, then 0438, about 15 minutes after the deploy. After
the release run npm run calculate:manager-ledger for the three affected
leagues:
npm run calculate:manager-ledger -- --sleeper-league-id 1312825732350607360
npm run calculate:manager-ledger -- --sleeper-league-id 1388744681331892224
npm run calculate:manager-ledger -- --sleeper-league-id 1389737265726525440
