Verdict: SAFE ONCE NAMED FINDINGS ARE FIXED (1, 2 and 3 before the commit; do not run the backfill as written, finding 4)

Review of batch M-Z09-A. No source file was edited. SQL was read-only.
Counts: 0 blocker, 0 high, 4 medium, 9 low.

Checks run by the reviewer
- vitest on app/tools/on-the-clock, app/api/on-the-clock, the cron route, lib/on-the-clock, lib/draft-value and both draft selection tests: 75 files, 871 passed.
- eslint on the batch files: clean.
- tsc: errors only in lib/manager-pulse/*.test.ts, another builder's files.
- No guard.test.ts or naming.test.ts edited. No test was weakened.

Findings

1. MEDIUM. lib/on-the-clock/board-cache.ts:71-90 (#210). The shared board can be hours old, not 5 minutes.
Next's unstable_cache returns an expired entry at once and refreshes it in the background (node_modules/next/dist/server/web/spec-extension/unstable-cache.js, the cacheEntry.isStale branch). So the first reader after a quiet spell gets the old copy whatever its age. If that background rebuild throws UnkeptBoard, the old copy stays and is served again.
The tag does not cover this. playerValues is busted by the values jobs (10:00, 10:30, 10:50 UTC). The ADP job (11:00) busts marketAdp only, and the Beacon Steals job (15:00) busts nothing.
Failure: someone opens a room at 10:55. The next reader opens one at 20:00 and gets the 10:55 board, with yesterday's ADP and steals. Their room then keeps it for 24 hours, because the client treats it as a good load. Before this batch that reader got live rows.
Fix: put a time bucket in the key, so an expired copy is never read:
  const bucket = String(Math.floor(Date.now() / (CACHE_TTL.fiveMinutes * 1000)));
  [BOARD_CACHE_VERSION, formatSlug, pool, rookieSeason, bucket]
Correct the header comment and add a route test that moves the clock past 5 minutes and expects a second build.
The rest of the cache is sound: the key is versioned, only a complete ok board is kept, and errors are never stored. A shape change needs BOARD_CACHE_VERSION raised by hand; the comment says so.

2. MEDIUM. app/tools/on-the-clock/on-the-clock-client.tsx:3816 and 3975, with draft-board.tsx:181, 260 and 325 (#130). The draft board still says "On the clock" before the start, in a pause and in an auction, both on screen and in the cell's accessible name ("your pick, on the clock").
Failure: the banner says "The draft has not started." and the board cell for pick 1 says the reader is on the clock. The builder listed this under "Noticed, not fixed", but it is the complaint in the brief.
Fix, with no edit to the held trade analyzer: pass onTheClockPickNo={phase === "live" ? derived.onTheClockPickNo : 0} at both places. The analyzer uses that prop only for its board. The cell then reads "your upcoming pick" or "open slot". Add a test on the drafted view of a pre_draft room.

3. MEDIUM. app/api/on-the-clock/leagues/route.ts:250 with on-the-clock-client.tsx runLookup and lib/on-the-clock/lookup-failure.ts (#290). In the automatic lookup, any failure except 429 and 502 has LOOKUP_FAILED_MESSAGE added.
Failure: our format read fails, and a member with a correct saved handle is told "We could not load your leagues. Wait a moment and try again. We could not load your leagues with your saved username. Check it below and try again." That blames the username for our fault.
Fix: let the route's message stand alone for a 500 as it does for a 502 (widen isSleeperUnreachable, or add a separate check). Add a test to the lookup failure tests.

4. MEDIUM, only if the script is run. scripts/backfill-draft-selections.ts pass A, lines 160-215 (#132). Pass A copies the room cache over the ledger with a raw upsert. It does not use the new null protection, and it writes the cache's draft_status.
Failure: one draft has 129 ledger rows marked complete while its room cache still says drafting. Pass A would set those rows back to drafting. lib/guides/rookie-draft-data.ts:198 reads only complete rows. Pass B repairs a draft only if it is not yet stamped.
Fix: send pass A through recordDraftSelections, and skip any draft whose cache status is not complete. Or add a flag to run pass B alone.
See "The backfill" below: it is not needed for frozen leagues.

5. LOW. lib/draft-selections.ts KEPT_WHEN_NULL, player_id (#132). Keeping a stored player_id is right when the player lookup fails, since mapSleeperToPlayerIds skips failed chunks silently. But if a pick was undone and a different, unmapped player was taken, the row gets the new sleeper_player_id beside the old player's player_id.
Fix: for rows with no mapped id, read the stored sleeper_player_id first and write player_id null when it differs. Rare; can be deferred.

6. LOW. app/tools/on-the-clock/draft-radar.tsx:179-183 (#130). In an auction the radar says "This is an auction draft, so there is no pick order." and lower down "You are up next, so nothing goes before you." or a list of players gone before your pick.
Fix: leave out the "Likely gone before your pick" section when turnPhase is "auction".

7. LOW. lib/on-the-clock/turn-state.ts:22 (#130). not-started needs pickCount 0. If Sleeper returns keepers as picks before the start, the room is "live" and the interrupting alert fires again. Not confirmed: none of the 11 cached pre-draft drafts has any picks.
Fix: count only picks that are not keepers.

8. LOW. app/api/on-the-clock/board/route.ts:41 (#60). "It will be tried again in a minute or two." is not always true. Nothing retries in a finished draft whose results did not lock, or with automatic refresh off or stopped.
Fix: "The player board could not be loaded. Reload the page to try again." The automatic retry can stay unmentioned.

9. LOW. lib/draft-value/build.ts (#61). The new test mocks the builder, so nothing proves that a failed read is tagged `failed` and that "no FF Beacon rankings" is not. That separation is what stops a nightly false alarm.
Fix: add a runBuildDraftValue test with a fake client: a season read error, a season read with no row, and a market page error that rejects.

10. LOW. lib/on-the-clock/board-loader.ts (#60). The three new error checks (source, format, season) have no test. The route test mocks the loader.
Fix: add three cases to board-loader.test.ts expecting status "error", plus one expecting errorReason "unknown-format".

11. LOW. #129 has no test. This one matters: it is a race, a later edit can undo it without any other test failing, and the result is another league's trades in the room.
The builder is right that the trade panel is behind next/dynamic, which the client test replaces with nothing. The panel can still be tested if the mock records the props it is given.
Tests to add: open league A on trades, hold fetchTransactions, open league B, release A, and expect B's panel to have no A trades and loading false. Then the same with a snapshot landing first.

12. LOW. #62 has no test. This matters less: it is a fallback path and the code reads correctly. A useful test: a complete draft, fetchSnapshot failing, a good fetchBoard, view "pick", then expect the reader's grade and not "Grades are not available for this draft."
Related: if the trade request fails there, the grade is shown without its trade part and nothing says so.

13. LOW. on-the-clock-client.tsx, passedOnStatus (#131). "ready" needs one priced pick, as the brief asked. With one priced pick and several unpriced ones, the panel still says "At every one of your picks you took the most valuable player on the board."
Fix: "At every one of your picks with an FF Beacon value, you took the most valuable player on the board."

Per issue
- #61 done. Normal skips are not listed; a non-empty failedSteps records an error and answers 500.
- #60 done, apart from 8 and 10. The client retries 90 seconds after a failure, on the next sync.
- #210 done, apart from 1. Order is sign-in, setting, budget, then work. The budget has its own key prefix and fails closed.
- #290 done, apart from 3. The draft snapshot already used the null-aware read.
- #131 done, apart from 13.
- #62 done. All four places and the trade load use the one flag.
- #129 done. Failure branches are guarded and the loading flag is cleared on a league change. In snapshot mode the refresh buttons do not call the loader, so the early return cannot leave it loading.
- #130 not complete: 2 and 6.
- #135 done, with a behavior test.
- #132 done in the live path.
- #133, #134, #292: the hold applies to each. Every defect named is inside app/tools/on-the-clock/trade-analyzer.tsx. A resolving helper for #133 could be written in lib/on-the-clock/trade-assets.ts, but nothing would call it until the hold lifts. Nothing useful was left out.

Project rules
- No new Sleeper call outside lib/sleeper.ts, no cron iterates leagues, and a failed Sleeper answer stays null and is not stamped.
- Ownership and prices are still re-derived on the server.

lib/draft-value/build.ts and batch M-Z09-2-2
- Changed here: the `failed` flag on skips, and three reads that now throw (market date, market page, ranking season).
- #294 is the only collision. Its main fix, throwing on both market reads, is already in this diff. What is left for that builder is the optional retry around the read, and a test. Tell them, so it is not built twice.
- #63 (lib/draft-tracker/board.ts), #293 (lib/draft-tracker/store.ts and its pages) and #295 (lib/draft-value/guide-data.ts) are in other files.
- #291 edits lib/league-draft-selections.ts, which this batch also changed. It is the write-failure branch and the catch, so there is no conflict, but it must be built on top of this diff.

The backfill (counts read from the live database)
- 2,323 completed league drafts; 145 are not stamped. 144 of those already have rows. 22 have fewer rows than rounds times teams, and 1 has none.
- Only 2 unstamped drafts are in frozen leagues, and neither is short. So the builder's "Needs the owner" item is not needed: no frozen league was found with a missing tail. The 23 incomplete drafts are all in leagues that are not frozen, and the next sync of each league fetches them.
- Some stamped drafts are also below rounds times teams. All their rows came from League Pulse's full fetch, or Sleeper answered with no picks, so these look like drafts that ended early. Not checked against Sleeper.
- Idempotent: yes by key (draft and pick number), but it changes ingest_source and updated_at on every row it touches, and see finding 4.
- Pass A would rewrite up to 16,417 rows in 95 drafts. Pass B would make 145 Sleeper requests and write up to about 24,000 rows, then stamp those drafts.
- Safe after the deploy: pass B yes, pass A not until finding 4 is fixed. Recommendation: do not run it.

Accessibility
- The assertive alert fires only on a live turn, and fires again when a paused draft resumes on the reader's pick.
- No control was added or shrunk, no heading changed, and nothing is hidden on mobile. "Show more" keeps its place and its focus.
- The remaining fault is the board cell name in finding 2.

Copy
- The new sentences are plain ASCII and factual. Changes wanted: 3, 8 and 13. "{team} is up when the draft resumes" and "You are up when the draft resumes" in the room status have no closing period, unlike the radar line.

Only a browser or a live draft can confirm
- The banner, room status, radar and spoken summary in a real pre-draft, paused and auction room, and the moment a draft starts.
- Whether Sleeper returns keepers as picks before the start (finding 7).
- That the board is stored in the live data cache. The size was estimated to be under the 2 MB limit, not measured.
- The completion screen's grade when the results lock really fails.
- Switching leagues quickly on a slow connection.
- What a screen reader says when a failed board loads on retry.
