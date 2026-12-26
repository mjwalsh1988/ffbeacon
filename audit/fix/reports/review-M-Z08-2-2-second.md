Second review of batch M-Z08-2-2: issues 122, 123, 125, 242, 285

VERDICT: not ready. The first review's exact case is fixed, but two medium findings are
left, both small fixes. 0 high, 2 medium, 3 low.

## Findings

1. MEDIUM. lib/breakdown/load-extras.ts:599-607 (markIdleThisWeek), with the select at 177.
   A player who is ruled out but stored WITH an opponent still counts as playing, so he
   still beats a player on bye. The new rule is "an opponent or points above 0". The sync
   also stores some ruled out players as availability "out", 0 points and an opponent. In
   2026 that is 64 rows for the sleeper source and 61 for ffbeacon (QB, RB, WR, TE and K).
   Real rows in bye weeks: Ladd McConkey week 5 (vs DEN), Dylan Sampson week 6 (vs BAL),
   Christian Kirk week 6 (vs WAS), Jonathon Brooks week 11 (vs BAL), Jeremiyah Love,
   Tank Bigsby and Tyrone Tracy Jr. week 13.
   I ran the real loader and edge code with that row shape against a player on bye (other
   rows empty): This week 94 to 6, "Strong Edge" to the ruled out player. His cells read
   "0.0" and "Neutral". It is the same harm as the first High, and much rarer: most ruled
   out rows (2,706 for sleeper) have no opponent and are now handled.
   Fix: read the row's `availability` and treat "out" as not a game, in both the `plays`
   and `ruledOut` tests and in the search for the next game. A stored 0 with an opponent
   and availability "projected" stays a game (3 such rows exist).
   Care: setting `availability` on the ProjectionRow handed to projectPlayerWeek also
   changes its injury discount (sourcePricedIn). lib/power-pulse/load.ts:713 does pass
   it, so that would match Power Pulse, but it moves figures outside this issue. To keep
   this fix narrow, carry it beside the row. Add the case to this-week.test.ts.

2. MEDIUM, new with the review fixes. lib/trade-impact/evaluate.ts:919, 960 and
   lib/trade-impact/reasons.ts:607-616.
   The new `unread` grade is an object with empty words, not null. gradeReason only checks
   for null, so when settings, rules or the format cannot be read, the Reasons list of the
   trade evaluation gets the line "Signal Check second opinion" with the text
   "On  values, Signal Check returns ." The new sentence in trade-verdict.tsx is right,
   but it is on the value half of the same evaluation.
   Fix: `if (!grade || grade.unread) return null;` in gradeReason, with a test that runs
   the evaluation on a failed settings read. evaluate-grade.test.ts has only the switched
   off case. The file is in lib/trade-impact, where another builder is starting, so
   agree who makes this change. Found by reading the code; I did not run this path.

3. LOW. Trade suggestion cards (gradeAssetPairs, lib/trade-finder-grade.ts:223). A failed
   read still shows no grade and says nothing. No false grade is shown, and the builder
   reports it as unchanged. Opening the deal does say it.

4. LOW. lib/breakdown/edge.ts:51. When both players are idle, neither next game row
   counts in the This week lens, but the basis still reads "next game's projection,
   matchup, and health". A player with no projection at all still shows "-" in these two
   rows, not words (older than this batch).

5. LOW. lib/breakdown/types.ts:84-87. The comment says idleThisWeek is set when "another
   compared player does" play. It is now also set when nobody plays.

## Confirmed

#125, real loader and edge code, week 11 of 2026. The Bowers and Robinson points,
opponents and availability were read from the database; the client, week, slate and
matchups were stubbed. No reliability, value or league data, so the splits are not what a
full page would show.
- Bowers (out, no opponent) against Robinson (bye): Bowers no longer leads in any lens.
  Bowers reads "No game projected this week", Robinson "On bye" with "Next game: Week 12 vs
  MIN, 19.6 points". Neither row counts.
- Projected exactly 0 with an opponent: a game, shown as "0.0" with its week.
- Bye against bye: both "On bye", neither row counts, in all three lenses.
- Plays against bye: the row counts in This week only. Win now and Dynasty 50 to 50.
- Null projection this week with a later game: "No game projected this week", never 0.
- Neither has a row for this week and neither is on bye: nobody is marked and the next
  games are compared, as designed.
- A played game with null stored points reads as 0 and not as missed (the Reliability
  weeks, pinned by a test).
- Defenders are refused in lib/beacon-breakdown.ts:405 before the extras load, for the
  page and the share picture, so no stored pts column scores one.

First review's medium fixes
- Transactions page: settings, format, rules and board failures all throw to the existing
  catch. Each trade row then says its grade could not be loaded, and the page still
  renders. Failed trades skip the plain value fallback.
- lib/trade-finder-grade.ts: no default settings grade is possible. The function does not
  throw. The wording gap is finding 2.

#285 callers: none now throws to a reader.
- run-manual.ts, analyze-league-trade.ts, import-actions.ts and the calculator action
  return "Something went wrong analyzing that trade. Please try again."
- pipeline.ts keeps its sentence. beacon-breakdown.ts gained only a returned field.
- relay.ts: the trade build runs inside claimAndSend, with the retry window passed in, and
  the loop goes on to the next trade.
- Would You Rather page catches the round load and shows server_error. For Manager Pulse,
  the pool and the trade picture I checked the flag and its test, and rely on the first
  review for their catches.

First review's five low findings: all applied (regression run reads, the limit check in
analyze-league-trade.ts, the limit before the save slot, a test for each strict caller,
the TE premium in the comparison picture).

## Checks
- tsc: clean for the whole tree.
- Tests asked for: 69 files, 894 passed. Also league relay, Would You Rather, Manager
  Pulse, trade ideas, trade builder and trade impact: 85 files, 1242 passed.
- Database: SELECT only. No project file changed except this report. My test script is in
  the session scratchpad.

## Not checked
- No browser or screen reader. No cron was run. No outage was produced on a live page.
