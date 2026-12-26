Verdict: safe once findings 1, 2 and 3 are fixed. No blocker, no high. 3 medium, 4 low.

FINDINGS

1. Medium. Clearing the league filter resets Sync all to its page-load state.
- Where: app/tools/league-pulse/league-results.tsx:353-354 and 498-503.
- Cause: firstBulkSync keeps only the first copy read (??=) and is passed as initialState. LeagueSyncAll reads initialState on mount only, and it unmounts whenever the quick filter matches nothing (noMatches, line 487). Before this batch it remounted with the current server copy.
- Scenario: a member with 6 or more leagues opens the page idle, presses Sync all, types a filter that matches nothing and clears it. LeagueSyncAll remounts with the idle copy: progress is gone, polling stops, and the button says it is available. A press gets a 429. This is the symptom #271 set out to remove.
- Fix: pass the live state, not the first copy. Keep a "was ever read" flag (ref or state, true once bulkSync is non-null) to decide whether the box shows, and use initialState={bulkState}. bulkState already follows both the poll and the server render. Until the merge effect has run after a null first read, seed from bulkSync. Add a test that remounts after onStateChange.

2. Medium. "Sync failed" stays on a row after the league has been synced.
- Where: app/tools/league-pulse/league-results.tsx:723-735; source lib/league-bulk-sync.ts:221-236.
- Cause: the status is the newest batch's job row. It never changes after the batch, and sync.didSucceed lives only in page memory.
- Scenario: a league fails in Sync all, the member presses Sync on the row and it works, then they reload or come back a week later. The row says "Sync failed" again beside current figures, until they next run Sync all. Opening the league does not clear it either.
- The builder listed this under "Noticed, not fixed". It is new wording from this batch, and it is false in that state. No live row is affected today (0 failed jobs in any newest batch, read-only select).
- Fix: in loadBulkSyncState also select finished_at. For failed jobs only, read leagues (sleeper_league_id, last_pulsed_at, pulse_status) and leave the job out of jobStatuses when pulse_status is "complete" and last_pulsed_at is later than finished_at. Keep the counts as they are. If that read fails, keep the failed status. Add a test.

3. Medium (accessibility). The FAAB stale rosters notice is not announced.
- Where: app/tools/faab/league-panel.tsx:1087 (visible text) and the mode's one live region, which uses checkedLeaguesMessage(allRows).
- Scenario: a screen reader user prices a player in every league, hears the checked leagues message, and is not told that some bids came from old rosters. The Trade Finder and the Free Agent Finder both announce theirs.
- Fix: in the live region's allRows branch, append allStaleNotice after checkedLeaguesMessage(allRows) when it is set. Do not add a second live region.

4. Low. An old stale notice stays beside a failed portfolio search.
- Where: components/trade-finder.tsx:571-576 and the catch at 601.
- Scenario: search one finds stale leagues, search two errors. The suggestions clear, but the notice from search one still shows under the error.
- Fix: call setStaleNotice(null) when a portfolio search starts. customized already has the same fault from before this batch; leave it to M-Z08-2-1.

5. Low. The #272 test does not cover the reported bug.
- Where: app/tools/league-pulse/league-results.test.tsx, "marks a failed row in words and keeps a Sync button on it".
- It renders a league with no team status, which had a Sync button before the change, and it never asserts the button. Removing {retry} from the tagged branch (line 834) would still pass.
- Fix: render a league with a Contender or Rebuilder status and a failed job, and assert both "Sync failed" and the "Sync <league> now" button name.

6. Low. No test for the new no-state path in components/league-sync-all.tsx:151-167.
- Scenario: a later edit drops the branch; the POST succeeds with no state, nothing polls, and the page looks idle over a running batch.
- Fix: test that a 200 with queued and no state starts polling, and that a 503 poll leaves the progress on screen.

7. Low (visual). The FAAB block sits tight under the graded card.
- Where: app/leagues/[league_id]/transactions/page.tsx:534. The fallback card wraps it in mt-4 (transaction-row.tsx:608); the graded one has no top margin. Not checked in a browser.
- Fix: give both the same spacing. FaabTransfers returns null when no money moved, so put the margin inside it to avoid an empty gap.

PER ISSUE
- #273: done. A failed lease request is recorded as an error, alerts (once per cooldown) and answers 500 on both verbs. A failed tick stops the pass and lands in failedSteps, which recordCronRun checks before quietWhen.
- #102: done, with a unique heading id per transaction. The h3 matches the graded card's h3.
- #270: done. Only a confirmed "no such league" is a not-found. A stored league shows from storage with its real "last updated" age in the masthead.
- #238: done. Input checks, then the slot, then the refresh. The limiter fails closed and the wording fits.
- #272: built, see 2 and 5. The new success sentence is true.
- #103: done. The sentence matches the condition (bench greater than margin).
- #271: the server side is done; the page side has finding 1.
- #275: built for all three tools and covers leagues past the cap; see 3 and 4. The trade calculator already has its own notice (resolve-calculator-league.ts:160).
- #44: confirmed. relay.ts:306-320, refreshStaleLeagues and syncOneLeague all treat syncFailed as a failure.
- #274: confirmed. Brackets are carried forward (league-pulse.ts:694-703), the winners bracket is required (1870-1872), and the final capture needs a fresh one. One frozen league with playoffs still has no stored winners bracket and needs the one-time repair the verifier described. That is live data, not this batch.

INVARIANTS
- Worker cron: still drains only queued league_sync_jobs and does not walk leagues. Both verbs check CRON_SECRET through verifyCronRequest. maxDuration is 300. Leagues per run are bounded by time, Sleeper calls and jobs per claim, all from settings. A job left mid-league is reclaimed after the stale window, backs off, and is failed at the attempt limit. Job updates are guarded on status "processing". League rows are upserts, and a league is stamped complete only after its child rows save, so a retry cannot double-write or mark a half-synced league complete. None of that changed here.
- No new Sleeper calls outside lib/sleeper.ts, no sleeps, and no writes to league tables outside lib/league-pulse.ts. No sync path in this batch skips weeks or kinds of data.
- Bulk sync derives the leagues from the session and never reads the body. The Free Agent Finder takes league ids from the browser: they are validated and capped, only leagues already stored are refreshed, and rosters are public data, so nothing private is exposed.
- Reads added here stay under 1,000 rows.
- New sentences are plain ASCII and follow the copy rules. Times go through formatEastern.

REPORT SECTIONS 4.7 TO 4.13
- 4.8 (#44, #341) is confirmed fixed. 4.7 (captureIsOwed, capture_attempted_at) and 4.11 (the freshness check in pulseLeagueFootprint) have code in place. I did not verify 4.9, 4.10, 4.12 or 4.13; they belong to other issues.

SHARED FILES
- app/tools/faab/actions.ts. This batch: the staleRostersNotice import, the staleNotice field on AllLeaguesResult, `const refresh =` in runAllLeagueBids, and staleNotice in its return. FAAB batch: the leagueUsesWaiverOrder import and its two uses, and the try/catch around loadLeagueValueContext.
- app/tools/faab/league-panel.tsx: every hunk in the diff I read is this batch's (allStaleNotice state, its setter, the prop and the paragraph). The file was still moving during the review, so check for later FAAB hunks before staging.
- No collision between the hunks.
- lib/league-synced-page.ts and its test belong to M-Z05 and are untracked. This batch does not compile without them: commit M-Z05 first, or include the file.
- components/trade-finder.tsx and app/actions/trade-finder.ts are the Trade Finder, not a held builder file. The hunks add only the stale notice. M-Z08-2-1 also owns components/trade-finder.tsx and will edit after this. M-Z08-3-1's files are untouched.

CHECKS RUN
- vitest on this batch's areas: 44 files, 479 tests passed. Guard, naming, relay, footprint and capture tests: 33 files, 425 passed. No guard or naming test is modified, and no existing assertion was weakened.
- eslint on this batch's files: clean.
- tsc: errors only in lib/league-schedule/share-card.ts, its test, and lib/league-share-card.ts (other batches).
- npm run verify:idp-invariant: exit 0, "every sampled ordinary league is identical".
- Not checked in a browser or with a screen reader.
