# Build report: M-Z13 (M-Z13-1-1 and M-Z13-2-1)

All 11 issues built. No migration, no database write, no production game row. Nothing committed. Not checked in a browser or with a screen reader.

## #169 Regenerate could delete the puzzle
app/admin/long-shot/actions.ts plans first, checks attempts again, then deletes and writes. lib/long-shot/generate.ts: generatePuzzle accepts the finished plan. Still inside the same coalesce key.
New admin strings:
- "The old puzzle was kept." / "Nothing was written." (suffix)
- "No prompt passed its bounds for {date}. {suffix}"
- "Could not build a new puzzle for {date}. {suffix}"
- "Could not check for attempts. The old puzzle was kept."
- "The old puzzle for {date} was removed, but the new one could not be saved. Regenerate again."
- "Could not save the puzzle for {date}. Nothing was written."

## #168 Admin page crash on a long log
New lib/long-shot/try-log.ts (list check) used by app/admin/long-shot/page.tsx. Fuller fix, no schema change: lib/cron-runs.ts has a new maxResultBytes option, and the long-shot-generate cron uses 64 KB so the log is kept. Runs already shortened show: "Log too large to keep for the run(s) of {times}." and "No tries to show."

## #320 Stuck on "Loading your prompt"
long-shot-client.tsx: after a fetch that brings no prompt, the view shows "Your prompt did not load.", the error, and a "Try again" button (disabled while busy). A failed state reload also sets and announces the existing generic error.

## #83 FAQ scoring rule
written-sections.tsx reads the live bands. New "How are points decided?" answer (defaults): "Every correct answer is scored by the share of our redraft leagues that roster that player. 60 percent or more is Chalk (10 points), 30 to under 60 percent is Field (30), 10 to under 30 percent is Deep (60), 2 to under 10 percent is Sleeper (85), and under 2 percent is a Long Shot (100). If every correct answer to a prompt lands in the same one of those bands, the answers are ranked against each other and spread over that tier and up to two rarer ones. A retired player scores by how well known he is: the longer the career and the more honors, the fewer the points. A wrong answer or a timeout scores 0."
Step 1: "Something like a running back with 100 rushing yards and a touchdown in one game. Every prompt has at least 8 correct players." (the number is the smallest minimum among enabled families; "this season" dropped).

## #217 Would You Rather page work
New lib/would-you-rather/vote-total.ts: site and Discord totals held 5 minutes, a failed read is never cached, and it runs beside the round load. Crawlers (Next userAgent isBot) no longer raise served counts. The round is not cached. If the site count fails the masthead says "Not available".

## #321 Would You Rather failures
The result stays when Next trade fails, with the sentence beside the button. New strings:
- "We could not confirm your vote. Press the same side again to check."
- "The next trade did not load. Try again."
- "That was too quick. Wait a moment and try again." (now on screen)
Replaces "That did not go through, and nothing was recorded..." and its announcement.
Also changed app/api/games/would-you-rather/vote/route.ts (verifier's option): a guest at the limit who already voted on that trade gets that vote's reveal, so the first sentence is true for them.

## #171 Enter picked an old result
components/player-guess-combobox.tsx remembers which text the results answer; Enter does nothing while it differs. Mouse clicks unchanged.

## #322 "searching soon" never searched
Retries after 2 and 4 seconds, then "Too many searches. Change the text to try again." While an old list is up, the status line is visible as well as spoken.

## #170 Current season cutoff
Draws that cover the current season freeze params.through_week; the query adds week <= that for the current season only. Text:
- "... in one game through week {N} of the current season."
- "... in any season from 2020 through week {N} of the current season." (before week 1 completes: "through {last year}")
paramsKey ignores through_week, so the 21 day repeat memory still works. Saved puzzles keep their old text and answers. Updated the two pinned assertions in game-line.test.ts to the new wording.

## #218 Rankings re-read each round
eligibility.ts uses rankedPlayerIdSet and holds the players read 5 minutes; the hidden list stays live. round-engine.ts reads ranks and recent targets together. Tests clear the memo. The verifier's remote edge (ranking ages out inside 5 minutes) remains.

## #172 Unfinished season called finished
Verifier said the wording is the owner's to pick. No owner note, so I used rewording (dropping clues would hurt rookie coverage). PLEASE CONFIRM. A season counts as over from January 12 of the next year. New strings, shown only while it is in progress:
- label "PPR points range this season so far"
- "... so far in {year}" on the named season and career high clues
- label "Positional rank so far", "Currently WR12 in {year}"
- "No finished season since 2020 yet. Currently WR12 in {year}" (rookies, under the best finish label)
Best finish otherwise uses finished seasons only. Rounds already started keep saved clues.

## Tests and checks
Added or extended tests for each behavior (combobox, try-log, regenerate action, Long Shot client and FAQ, week limit, cron cap, Would You Rather client, vote total, vote route, clues, stats bundle, eligibility). Scoped vitest runs: all passing (677 tests, plus guard and naming 75). eslint on my files: clean. tsc: no errors in my files; errors seen during the run were in lib/faab/multi-league.test.ts, then lib/manager-pulse and app/tools/manager-pulse (other builders).

DATABASE STEP: none.

## Noticed, not fixed
- The Would You Rather page itself still has no rate limit (only the next and vote routes do).

## Review fixes (review-M-Z13.md)

1. Built. findCompletedWeek takes `now`; from Sunday 00:00 to Tuesday 06:00 Eastern, while the season is being played, the latest week in the data is not counted (null when it is week 1). generate.ts passes `now`. waiver_wire draws then name the week before, which is still a finished week. isRegularSeasonOver moved to lib/long-shot/completed-week.ts. Tests: Monday December 21 2026 with 2,248 rows gives week 14, Tuesday 05:59 gives 14, Tuesday 06:00 gives 15.
2. Built. The failure sentence stays until the retry answers; the next-trade fallback is used only for an initial load failure.
3. Built. The live region is emptied at the start of each vote and next request.
4. Built. created false answers "Another process built {date} first, so this one was not saved. Reload to see it."
5. Built. The delete returns what it removed. Zero rows answers "Another process changed {date} first, so nothing was removed. Reload to see it." Success adds "The old puzzle was removed." The database function for the remaining gap was not written (optional).
6. Built. readExistingVote throws on a failed read, so the route answers server_error.
7. Built. not_found or bad_request on a vote: "This trade is no longer available. Try another trade."
8. Built. "Your prompt did not load." whenever the fetch is over without a prompt. The generic error there, spoken and shown, is "Something went wrong. Your attempt is saved."

Clue wording: the rookie sentence did give away more than the old clue. The reviewer's alternative ("currently WR12") would too, because only rookies could get it. So the best finish is again the best across all seasons including this one, with one wording for everyone, marked "so far" while it is unfinished. This replaces "Best finish otherwise uses finished seasons only" above.

Final clue sentences (only while the season is being played; figures are examples):
- Label "PPR points range this season so far"
- "150.0 PPR points (18.8 per game) so far in 2026"
- "8 games played so far in 2026"
- The total yards range, then "so far in 2026"
- "700 receiving yards so far in 2026" (same ending on the other single stats)
- "50 receptions, 700 yards, 6 touchdowns so far in 2026" (same ending on QB and RB stat lines)
- "Best season since 2020: 150.0 PPR points so far in 2026"
- "Best season since 2020: 700 total yards so far in 2026"
- Label "Positional rank so far", value "Currently WR12 in 2026"
- "Best finish since 2020: WR12 so far in 2026"
