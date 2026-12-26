Build report, batch M-Z09-A (On The Clock, draft value cron, draft pick capture)

Status: 10 built, 3 skipped (trade analyzer hold). Not committed. No database change, no SQL run.

Built

#61 Nightly draft value job. lib/draft-value/build.ts tags broken formats `failed: true`; the ranking season read and both market snapshot reads now throw on error (a failed market read ends the run). app/api/cron/rebuild-draft-value/route.ts returns `failedSteps` (room ADP failure and each broken format) and answers 500 when it is not empty. Normal skips are left out. Test: route.test.ts (new).

#60 Board failure shown as "no rankings". lib/on-the-clock/board-loader.ts checks the source, format and season reads. The route answers 500 for a failed load and 404 for an unknown format (new optional `errorReason`; loader return shape unchanged for lib/league-signal-check.ts). The room keeps the 24 hour wait only after a success; a failed load is dated so the next sync after 90 seconds asks again. There is no separate timer: with no sync running (a finished draft whose results lock failed) there is no automatic retry, as before.

#210 Board rebuilt per request. New lib/on-the-clock/board-cache.ts: shared copy (unstable_cache, key version otc-board-v1, format, pool, season; 5 minutes; player-values tag). Only an ok board with players, no failed supporting read (new `degraded` flag) and an ADP key is kept. New claimBoardBudget: 120 a minute per network, own `board:` prefix, fails closed. New values can show up to 5 minutes late. Not measured against the real data cache (2 MB entry limit; an estimate, not a measurement, puts a board well under).

#290 Format read failure. app/api/on-the-clock/leagues/route.ts and app/tools/on-the-clock/actions.ts use ffbeaconFormatCandidatesOrNull; the action also checks the draft cache read. lib/on-the-clock/draft-snapshot.ts already used it (not edited). Mocks updated, tests added.

#131 Praise before any pick. PassedOnPanel takes a status (loading, no-values, no-picks, unpriced, ready).

#62 Completion screen grade. One flag `gradesNeeded` now drives rollups, trade context, surplus, grades and the trade history load (which waits for the results lock). The completion screen shows loading while trades load. No test of its own (the fallback path needs the heavy engines and a full board).

#129 Trades from another league. The trade loader drops an answer when the draft changed or its locked snapshot loaded since; selectLeague clears the loading flag. No test of its own (the trade panel is not rendered by the client test harness).

#130 Turn before the start. New lib/on-the-clock/turn-state.ts (not-started, paused, auction, live), used by the banner, assertive alert, room status, radar, turn alert and spoken summary. onTheClockPickNo and draft-derive.ts are unchanged.

#135 Trade History jumping back. The reset effect is removed and the component is keyed on the draft id.

#132 Partly watched drafts never completed. lib/league-draft-selections.ts no longer skips drafts that have ledger rows; picks_captured_at is the only test. lib/draft-selections.ts: a repeat write leaves out null format_slug, player_pool, sleeper_league_id, drafted_at and player_id, so nothing stored is blanked. draftIdsWithSelections removed (no callers). scripts/backfill-draft-selections.ts uses picks_captured_at, passes the real league id and stamps it. The script was not run.
Expected cost: drafts already fully saved by On The Clock but never stamped cost one extra Sleeper request each, once.

Skipped
#133, #134, #292: all three are inside app/tools/on-the-clock/trade-analyzer.tsx, the draft room trade analyzer, which is on hold.

Needs the owner
#132: leagues from past seasons that are already frozen are not repaired by this change. That needs a one-time backfill the owner approves (the updated npm run backfill:draft-selections, which also rewrites the On The Clock cache rows in its first pass).

Visitor-facing sentences, new or changed
- "The player board could not be loaded. It will be tried again in a minute or two."
- "That format was not found."
- "Too many board requests from your network. Try again in a minute."
- "We could not load your leagues. Wait a moment and try again."
- "We could not load this league's format. Try again in a moment."
- "Loading FF Beacon values."
- "FF Beacon values are not loaded, so your picks cannot be compared."
- "You have not made a pick yet, so there is nothing to compare."
- "None of your picks has an FF Beacon value, so there is nothing to compare."
- "At every one of your picks you took the most valuable player on the board." (the second sentence, "That is rarer than it sounds.", is removed)
- "The draft has not started. You have the first pick."
- "The draft has not started. First pick: {team}."
- "The draft is paused. It is your pick when it resumes."
- "The draft is paused. Next up is {team}, {pick label}."
- "This is an auction draft, so there is no pick order."
- Room status labels: "First pick", "Draft paused", "Auction".
- Room status: "You have the first pick. The draft has not started." / "{team} has the first pick. The draft has not started."
- Room status: "You are up when the draft resumes" / "{team} is up when the draft resumes"
- Radar: "You have the first pick once the draft starts." / "You are up when the draft resumes."
- Radar: "You are up next, so nothing goes before you." (was "You are up now, ...")

Checks
- vitest on the on-the-clock folders, draft value, draft selections, the cron route, league signal check and the guard and naming tests: 87 files, 950 tests passed. In-repo fake DOM, not a browser.
- eslint on the areas touched: clean.
- tsc: no errors in this batch's files. Errors present in files of other builders: lib/faab/multi-league.test.ts (first run), lib/manager-pulse/*.test.ts (second run).
- Not run: full suite, build, verify:idp-invariant (run it, since lib/league-draft-selections.ts runs inside the League Pulse derived step), browser or screen reader check.

Noticed, not fixed
- lib/draft-value/build.ts: a failed room ADP read per format, a failed season read and a failed stale-row prune are only logged or ignored.
- lib/on-the-clock/history-lookup.ts pickSnapshotDate ignores read errors, so an ADP outage looks like "no ADP". Such a board is not kept in the shared copy.
- lib/on-the-clock/sleeper-sync.ts and lib/league-draft-selections.ts still use ffbeaconFormatCandidates, so a failed read stores no format (it no longer blanks a stored one).
- The draft board still highlights the next cell before the start and in an auction.

Review fixes (audit/fix/reports/review-M-Z09-A.md)

1. Shared board age: the cache key now carries a five minute bucket, so an expired copy is never read. Route test moves the clock.
2. Board cells before the start, when paused and in auctions: the drafted view board and the trade analyzer are passed pick number 0 unless the turn is live (no edit inside the analyzer). Test on a pre_draft room.
3. Format read failure blaming the username: new isNotTheUsername (500 or 502), so the route message stands alone. One existing client test used a 500 as its "any other failure"; it now uses a 404.
4. Backfill pass A: copies only drafts the room cache holds as complete, and writes through recordDraftSelections. THE BACKFILL IS NOT NEEDED AND MUST NOT BE RUN. This replaces the "Needs the owner" item above: the reviewer found no frozen league with a missing tail, and unfrozen leagues fill in at their next sync. No test (script); it was not run.
5. Player id after an undone pick: for unmapped picks the stored Sleeper id is read first, and a differing one writes player_id null. If that read fails, the draft is not written and the call reports failure.
6. Auction radar: the "Likely gone before your pick" section is left out.
7. Keepers before the start: checked with read-only selects on on_the_clock_pick_cache joined to the draft cache. 53 complete, 39 drafting, 4 paused and 11 pre_draft drafts; none has any pick with is_keeper true, and no pre_draft draft has any pick. Not confirmed, so nothing changed. Only a live keeper draft can show whether Sleeper returns keepers before the start.
8. Board failure sentence is now "The player board could not be loaded. Reload the page to try again."
9. lib/draft-value/build.test.ts (new): no rankings is not tagged, a season read error is, a market page error rejects.
10. board-loader.test.ts: source, format and season read errors, and the unknown format.
11. Two race tests for #129 (league switch, snapshot first). Both fail with the guards removed; checked.
12. Test for the completion screen grade when the results do not lock.
13. Sentence is now "At every one of your picks with an FF Beacon value, you took the most valuable player on the board."

Checks after the fixes: see the last run of the same vitest, eslint and tsc commands; all batch tests passed, eslint clean.
