### DATA-06-01
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (the shown value reaches the reader through app/games/signal-scout/signal-scout-client.tsx:533 to 536, the status bar, which renders before a round starts as well as during one)
- Reason: My own query found 10 stats rows, all with a stored daily streak of 1, last played between July 11 and December 9, 2026. page.tsx:131 does not read last_played_date and passes the stored number straight on, and nothing zeroes it (no job or other writer touches the column outside round-engine.ts). The page's own text says a missed day resets it. Lowered to Low because every account today would read 1 where 0 is right, the highest best daily streak on record is 2, and the leaderboards do not use this figure.
- Fix check: safe with this change: add last_played_date to the select at page.tsx:132 and at round-engine.ts:657, and use one shared helper. Tests that will fail until their sample data has a date and a fixed clock: app/api/games/signal-scout/me/stats/route.test.ts:101 (expects 3 with a last played date of 2026-07-09) and the streak expectations in lib/signal-scout/round-engine.test.ts at 721, 778, 1053 and 1100, whose final stats reads carry no last_played_date. Do not change the value read at round-engine.ts:761. No caller of the me/stats route was found in the app, so that part affects no screen. On the admin panel, showing the stored value is arguably useful, so changing it is optional.
- Duplicate of: none

### DATA-06-02
- Verdict: NEEDS OWNER INPUT
- Severity after review: Low
- Location correct: yes
- Reason: The facts hold. I count 332 pool rows added between 19:01 and 19:05 UTC on August 28, 307 active, 42 leagues, all dynasty, newest trade August 27, and 7,336 completed trades dated since September 1. But the refill rule is the documented design (header of lib/would-you-rather/pool.ts lines 13 to 16, and progress.md:9197 to 9200): top up only below 25, or by hand from the admin panel or script. Nothing shown is false, because each trade carries its date (app/games/would-you-rather/trade-board.tsx:90). The question for the owner: should Would You Rather bring in new trades automatically during the season, including redraft trades that would post to the redraft Discord channel, or stay a hand-filled pool?
- Fix check: safe with this change: scheduled passes alone would not make the game current. growPool samples all completed trades at random and 15,454 of 23,057 predate August 28, so recent trades must be favored in the sampling query. The game serves the least-served trades first (lib/would-you-rather/round.ts:194 to 202), so new rows would surface quickly. The hourly route has a 120 second limit (app/api/cron/would-you-rather-discord/route.ts:12), so run any top-up after posting and ingesting, with few passes. The redraft and best ball redraft routes are already set to a separate webhook, and all 111 polls so far used the dynasty one, so the first redraft trade picked would start posting there.
- Duplicate of: none

### DATA-06-03
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes (the same gap is on the failed path at lines 1106 to 1115 and in skipRound at 1157 to 1166)
- Reason: completeRoundTransition closes the round, then insertGuess and applyStatsAndStreaks run as separate writes that throw on error. A retry is refused with round_not_active at line 1073, and no repair code was found in the engine or the admin actions. Because insertGuess sits between the two, a failure there loses the totals as well. My recompute found 0 accounts whose points or round count differ from their recorded rounds, so this is a risk and not a present loss.
- Fix check: safe with this change: stamp all existing finished rounds in the same migration, as the finding says, and make the database function do the adding itself or lock the stats row, since the current code reads totals and then writes them back. Grant the function to the service role only. The mocked call sequences in lib/signal-scout/round-engine.test.ts and the guess and skip route tests will need updating. A repaired round must be credited to the day it was completed (completed_at in Eastern time), not the day of the repair.
- Duplicate of: none

### DATA-06-04
- Verdict: NEEDS OWNER INPUT
- Severity after review: Low
- Location correct: yes
- Reason: The mismatch is real. Best signal streaks are 9, 5, 3, 2, 2, 2, 2, 2, 1, 0 with no hidden accounts and admins included, so the list numbers the five tied accounts 4 to 8 while the box says 4 for each. The shared rank in the box is deliberate, pinned by a test (app/api/games/signal-scout/leaderboards/route.test.ts:392 to 405) and was reviewed and kept on purpose for Long Shot (progress.md:17855). The list order is also deliberate, since it applies tie-breakers. The question for the owner: when two players have the same score, should both show the same rank number, or should the tie-breaker (for example total points on the streak board) decide, with the box showing the same number as the list?
- Fix check: safe with this change: whichever rule is picked, apply it to all three Signal Scout boards and to the Long Shot all-time and streak boards. The Long Shot daily board already counts its tie-breaker through dailyRank and needs no change. Sharing ranks in the list needs a new React key at leaderboard-panel.tsx:320, a counted rank for a tie that crosses a page, and updates to lib/signal-scout/leaderboards.test.ts:249 if its sample rows tie. Using tie-breakers in the box means changing the pinned route test, so that needs the owner's say.
- Duplicate of: none

### DATA-06-05
- Verdict: REFUTED
- Severity after review: Suggestion
- Location correct: yes
- Reason: Leaving the bonus out is the written design, not a gap. docs/completed/long-shot/long-shot-plan.md:724 says "best_day_points counts base points only and is not touched by settlement", and lines 788 to 789 define it as the "max of base points over completed attempts". The code and the live settle function do exactly that. No bonus has ever been paid (4 attempts, bonus total 0), and the plan sets a default minimum room of 20 completed players before one can be, so no reader has seen a difference.
- Fix check: risky because the proposed database change goes against the approved plan. If the owner wants the label to be exact, changing the wording to "Best day before bonuses" in both app/games/long-shot/my-record-panel.tsx:37 and app/games/long-shot/completion-panel.tsx:109 is the only change needed.
- Duplicate of: none

### DATA-06-06
- Verdict: CONFIRMED
- Severity after review: Low
- Location correct: yes
- Reason: page.tsx:39 says "A new hidden player every day", while startRound draws a random target for each round (lib/signal-scout/round-engine.ts:832 to 839) and the page masthead says "Every round hides a real NFL player". My query found 90 finished signed-in rounds over 23 player-days, with up to 10 rounds credited to one account in one day (the finding said 9). The guest limit is 2 rounds a day.
- Fix check: safe as proposed. Use "A new hidden player every round.", which keeps the rest of the sentence and adds the true fact. The same constant also feeds the share metadata and the structured data on this page, so one edit fixes all three. No test or other file in app, lib or components contains the phrase.
- Duplicate of: none

Not checked
- No signed-in screen was opened, so what a returning player hears was read from code and stored rows.
- The cost in time of a pool top-up pass on production was not measured.
