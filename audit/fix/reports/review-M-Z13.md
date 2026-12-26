Verdict: SAFE ONCE FINDINGS 1 AND 2 ARE FIXED. Findings 3 to 8 are small and should go in with them.

Reviewed by reading the diff and the new files, tracing the payloads, read-only database selects, and running tests. Nothing was checked in a browser or with a screen reader. The vote-client faults (2 and 3) come from reading the code, not from a running page.

Counts: blocker 0, high 1, medium 2, low 5.

## Findings

1. HIGH. Issue #170 is still wrong every Monday in season.
   Files: lib/long-shot/completed-week.ts:34 (pickCompletedWeek), used at lib/long-shot/templates/game-line.ts:81 and opponent-line.ts:82.
   The new text and the query both use completedWeek, but that calls a week complete at 60 percent of the week before it. On Monday at 17:00 UTC, with the Monday night game unplayed, that test passes. The stored runs show it:
   - Built Monday 2026-12-21: week 15 "complete" with 2,248 rows. The final count is 2,401.
   - Built Monday 2026-12-07: week 13 "complete" with 1,942 rows. Final 2,092.
   - Built Monday 2026-11-16: week 10 "complete" with 1,934 rows. Final 2,085.
   Failure: Tuesday's puzzle says "through week 15 of the current season". A receiver who reached the mark on Monday night is a right answer to that sentence and is scored as a miss. The old text was vague; the new text makes a definite claim that is false.
   Fix: do not count the latest week until its Monday games are synced. The stats sync runs at 09:00 UTC, so in findCompletedWeek (pass `now`, which loadGenerationContext already has): while the season is still being played, if the picked week equals latestWeek and `now` is between Sunday 00:00 and Tuesday 06:00 Eastern, return latestWeek - 1 (null when that is 0). Get the Eastern weekday and hour through lib/datetime.ts. Inline generation early on Tuesday needs the same guard, which is why the window runs past midnight. nfl_game_lines cannot answer this, because it only has games already captured. waiver_wire reads the same value, so check its draws still make sense. Test: Monday 17:00 UTC with 2,248 and 2,242 rows gives week 14; Tuesday 17:00 UTC with 2,401 rows gives week 15.

2. MEDIUM. Would You Rather shows and speaks a false sentence while a retry is running.
   File: app/games/would-you-rather/would-you-rather-client.tsx:359, with 207 and 238.
   onVote and loadNext call setFailure(null) but the phase stays "failed", and the note renders `failure ?? NEXT_FAILED_TEXT` inside role="alert".
   Failure: a vote gets no reply. The player reads "Press the same side again to check" and does so. While that vote is being sent, the alert changes to "The next trade did not load. Try again." A screen reader speaks it, and no next trade was asked for. The same happens on pressing "Try another trade", before that request has answered.
   Fix: keep the note mounted (its button may hold focus), but do not fall back to that sentence during a request. Remove setFailure(null) from the start of onVote and loadNext when the phase is "failed" (clear it on success and in the terminal branches), and use the fallback only for the initial load error by seeding `failure` with NEXT_FAILED_TEXT when initialPhase is "failed". Test: hold the second vote promise open and assert the false sentence is not on the page.

3. MEDIUM. A second identical failure is silent.
   File: same file, applyError default branch (about line 188).
   setAnnouncement gets the same string, so the live region does not change. The sentence beside Next trade is not a live region either.
   Failure: the result is on screen, Next trade fails, the player presses it again and it fails again. A screen reader user hears nothing the second time. Before this batch the alert was removed and added again, so it spoke.
   Fix: call setAnnouncement("") at the start of loadNext and onVote.

4. LOW. The regenerate action can say "Built" when it built nothing.
   File: app/admin/long-shot/actions.ts:88-92.
   The old `if (!result.ok)` check is gone and `result.created` is never read. If another instance writes the date first, the insert conflicts and generatePuzzle returns created false. The admin still reads "Built {date} with salt N" for a puzzle that was not theirs, or "0 prompts" if the conflicting row is gone.
   Fix: if `!result.created`, return ok false: "Another process built {date} first, so this one was not saved. Reload to see it."

5. LOW. The delete does not report what it removed, and a very small gap remains.
   File: app/admin/long-shot/actions.ts:84.
   Attempts are checked again right before the delete, which is what the brief asked for. An attempt created on another instance between that count and the delete would still be deleted by the cascade (puzzle to prompts, attempts, answers). The gap is a few milliseconds, down from the whole planning time.
   Fix now: `.delete().eq("id", existing.id).select("id")`, treat zero rows as "changed by someone else", and add "The old puzzle was removed." to the success message. Closing the gap fully needs a database function that checks, deletes and inserts in one transaction. That is optional and is a migration.

6. LOW. A failed read of an existing vote is treated as no vote.
   File: lib/would-you-rather/vote.ts:204, now used at vote/route.ts:107.
   readExistingVote drops the error. If that read fails for a guest at the limit, the guest gets the sign-in wall in place of the reveal, which is the case #321 set out to fix.
   Fix: read `error` and throw it. The route's catch answers server_error and the client says "We could not confirm your vote", which is true. castVote also calls it, inside the same catch.

7. LOW. "Press the same side again" can be advice that never works.
   File: would-you-rather-client.tsx, applyError default branch.
   not_found and bad_request on a vote also get that sentence. For a trade that has left the pool, pressing again always fails.
   Fix: for those two codes during a vote, say "This trade is no longer available. Try another trade."

8. LOW. Long Shot loading view: mixed advice.
   File: app/games/long-shot/long-shot-client.tsx:325-341.
   The error beside "Try again" is usually "Something went wrong. Reload the page to continue; your attempt is saved." Also, when a retry answers without a prompt and without an error, the text stays "Loading your prompt." with a Try again button although nothing is loading.
   Fix: in the loading view show "Your prompt did not load." whenever `stalled && !busy`, and for the generic error say "Something went wrong. Your attempt is saved."

## What was checked and is sound

- Game invariant. Signal Scout: a locked clue's label and value stay on the server; toRevealedClueOut sends only revealed rows and the browser gets counts for the rest, so the per-round label does not leak that a clue is about the current season. Long Shot: through_week is stored in params and in the prompt sentence only; the error states carry no answer. The FAQ gives general rules. Would You Rather: the page still sends only loaded.round, and the masthead total is one sum over all trades.
- Vote route. An existing vote is looked up by the server's own cookie or session id, never from the body. A guest at the limit with no vote on that trade is still refused before any reveal. With one, the database function returns the side first picked, so a guest cannot vote twice or change a vote. The rate limit is still claimed before the reveal is built. The added read runs before the limit, but only for a guest at the allowance, and is one small lookup.
- Vote total cache. Fixed keys, the same number for everyone, failures dropped and never kept as zero.
- Bots. Decided by Next's own user agent list (Googlebot, Bingbot, link previews and similar). Screen readers do not change the user agent and ordinary privacy browsers are not on the list. A false match would only skip the served count; the visitor still gets the same game.
- lib/cron-runs. The new cap is opt-in and defaults to 2 KB, so no other job changes. The largest Long Shot result so far was 4,090 bytes, well inside 64 KB. 8 of the last 14 runs were already shortened, so the admin page fault in #168 is live today.
- #171 and #322. Enter is ignored while results answer older text, including after a rate limit. Retries stop at two and are canceled when the text changes.
- #218. The hidden list is still read live, and a failed read throws and is not kept.
- #83. The FAQ matches lib/long-shot/tiers.ts, including the one-band spread and the retired player rule.
- #217 changes no cached shape, and nothing in the batch reads player_weekly_projections.
- "No finished season since 2020 yet" is true in the data: 87 ranked players have only a 2026 finish row, and none of them has stats from an earlier season.
- January 12 is after the last week 18 game in any normal calendar.

Tests: 65 files, 678 tests pass for the batch. All 11 guard and naming files pass (71 tests) and none was edited. eslint is clean on the batch. No assertion was weakened; the two changed Long Shot assertions follow the owner's wording. Gaps: no test for the Monday case, a second vote attempt, or `created: false`.

## Signal Scout clue wording for the owner to hear

These appear only while the season is being played. Once it is over, the old wording returns. Rounds already started keep their old clues.

- Label "PPR points range this season so far" (was "Last season PPR points range")
- "150.0 PPR points (18.8 per game) so far in 2026"
- "8 games played so far in 2026"
- The total yards range, then "so far in 2026"
- "700 receiving yards so far in 2026", and the same ending after passing yards, passing touchdowns, rushing yards, rushing touchdowns, receiving touchdowns, receptions, targets and carries
- "50 receptions, 700 yards, 6 touchdowns so far in 2026", and the same ending on the quarterback and running back stat lines
- "Best season since 2020: 150.0 PPR points so far in 2026"
- "Best season since 2020: 700 total yards so far in 2026"
- Label "Positional rank so far", value "Currently WR12 in 2026" (was "Finished WR12 in 2026")
- "No finished season since 2020 yet. Currently WR12 in 2026", under the label "Best positional finish since 2020"

The figures are examples. All are true for the data behind them, and they follow the copy rules. One choice for the owner: the last sentence tells the player outright that the mystery player is a rookie or has no earlier season, which the old wording did not. It is a paid clue and the experience clue gives much the same fact. The alternative is "Best finish since 2020: currently WR12, in 2026". My pick is to keep the new sentence, because it is the clearer one.
