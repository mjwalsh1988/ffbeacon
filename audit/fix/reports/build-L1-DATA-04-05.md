Build report L1-DATA-04-05 (L-DATA-04-1, L-DATA-05-1)

#493 (built, the smaller fix)
- New lib/manager-ledger/derived-pass.ts (and test): the Decisions page starts the derived pass
  once; on a fresh view (not pulseCached) LedgerSection waits until transactions and draft picks
  are stored, not for rankings or Power Pulse. A warm view does not wait.
- lib/league-pulse.ts (another builder's uncommitted file, small additive edit): optional
  onCaptured callback on pulseLeagueDerived, passed to runSharedDerivedPass and called right
  after the capture-set step. A caller that joins a pass already running waits for that whole
  pass instead.
- app/leagues/[league_id]/decisions/page.tsx: wiring and header comment.
- The wait is per server instance; a sync running in a separate request is not covered (verifier).
- The capture step also waits for the matchup score sync, which the ledger grades from.

#1033 (already fixed by commit 78ac98fd)
- components/manager-ledger/how-it-works.tsx:17-30 names the runs of weeks;
  how-it-works.test.tsx:13 covers "weeks 1 to 3 and 11 to 15". No change.

#494 (built)
- lib/league-power-pulse.ts: outside the playoffs, when every team projects 0 points, the
  league's season rows are cleared and the skip reason is "no scorable starting slots" (in
  SKIPPED_REASON_TESTS). Tests added. No cached shape changed, so no key bump. Rows already
  stored (league 931589a1) are cleared only when that league is next computed and still scores 0.

#495 (built)
- lib/on-the-clock/history-lookup.ts: with no pick row at or before the draft, the earliest
  capture after it is used (ascending), newest-first only as the last resort. The first read
  already threw on error; the new read does too. New history-lookup-picks.test.ts.
- The 15 locked reviews were not rebuilt. They keep the old pick values.

#496 (built)
- lib/on-the-clock/adp.ts: adpNaming(adpKey); the "rookie" key reads "FantasyPros rookie
  rankings" (column heading "Rookie rank"). Other keys keep their wording. Passed through
  available list, pick list, draft board, radar, spotlight, add asset dialog, trade analyzer,
  Signal Check report, trade asset detail and the snapshot note. Draft tracker untouched.
- The "Sleeper ADP is not available" award sentences show only when there is no ADP key; left.
- Text stored inside already locked awards keeps its wording.

New visitor-facing text (rookie ADP key only; N and dates vary)
- "Rookie rank" (column, tile figure prefix), "FantasyPros rookie rankings" (screen reader
  heading, sort name, tile label)
- "Value vs rookie rank" / "Value vs FantasyPros rookie rankings"
- "Great value: taken N picks after FantasyPros rookie rankings"
- "Reach: taken N picks before FantasyPros rookie rankings"
- "Near FantasyPros rookie rankings"
- "No FantasyPros rookie rankings data", "No FantasyPros rookie rankings data for this player"
- "good value, taken N picks after FantasyPros rookie rankings"
- "possible reach, taken N picks before FantasyPros rookie rankings"
- "FantasyPros rookie rankings are N picks later. Beacon says value."
- "FantasyPros rookie rankings are N picks earlier than Beacon rank."
- "Good value vs FantasyPros rookie rankings", "Possible reach vs FantasyPros rookie rankings"
- "The rookie rank column compares each player's place in the FantasyPros rookie rankings against their FF Beacon rank."
- "This player is not in the FantasyPros rookie rankings, so this is placed by FF Beacon rank"
- "Entries marked est are not in the FantasyPros rookie rankings, so they are placed by FF Beacon rank instead."
- "Rookie ranking place"
- "This player is not in the FantasyPros rookie rankings"
- "This pick has not been made yet, so we are treating it as the player the FantasyPros rookie rankings put there. The report will say which assets were estimated this way."
- "An unmade pick is priced as the player the FantasyPros rookie rankings put there. Future-year picks use FF Beacon pick values."
- "Estimated from FantasyPros rookie rankings because the pick has not been made yet:"
- "Projected by FantasyPros rookie rankings"
- "Projected by FF Beacon rank, this player is not in the FantasyPros rookie rankings"
- "FantasyPros rookie rankings from <date>."

DATABASE STEP: none. DASHBOARD STEP: none.

Checks
- vitest (power pulse, capture set, league pulse, manager ledger, on-the-clock): 974 tests pass
  (derived-pass.test.ts passed on rerun after a test-setup fix).
- Typecheck: errors only in lib/relays/load.ts and lib/signal-scout/route-helpers.test.ts,
  neither touched here.
- ESLint on the changed files: clean. verify:idp-invariant: every sampled ordinary league is identical.

Noticed, not fixed
- Draft radar "Gone by then" copy and other "market" wording do not name the source.

Review fixes (findings 1 to 6; 7 is the owner's, nothing changed for it)

1 and 4. A failed or slow capture is never graded
- lib/league-pulse.ts: onCaptured now receives "ok", "failed" or "not_pulled". Only the
  transactions and draft picks count, not the schedule, scores or brackets.
- lib/manager-ledger/derived-pass.ts: `movesStored` (true or false) replaces `captured`. When the
  pass pulled nothing, or was joined, the stored capture record decides, so a warm reload after a
  failed capture does not grade either. The wait ends after 20 seconds (CAPTURE_WAIT_MS).
- Every view now waits, warm ones included. With nothing to pull that is a couple of small reads.
  This replaces "a warm view does not wait" above.
- decisions/page.tsx: when false, refreshManagerLedger does not run and the stored ledger shows.
- New components/manager-ledger/capture-notice.tsx: the line streams into a role="status" region
  that is on the page from the first paint.
- lib/league-manager-ledger-data.ts: movesMissingEmptyState, for a league with no stored ledger.
- lineups/page.tsx (not named in the finding, one small guard): it also computes and stores the
  ledger, so it now skips that when the capture record says the moves are missing.
- A record that cannot be read does not stop the grading.

2. lib/on-the-clock/rationale.ts takes the ADP key; on-the-clock-client.tsx passes it.

3. power-pulse/page.tsx: "no scorable starting slots" has its own state.

5. lib/league-power-pulse.test.ts: all-zero playoffs are saved and not cleared; one team above zero
saves every row.

6. The onCaptured tests on the real pulseLeagueDerived are in lib/league-pulse-slate-order.test.ts,
not lib/league-capture-set.test.ts: that file only scans source text, and this one already has the
mocked pass.

New or changed visitor-facing text (N is a pick number, places vary)
- "The newest moves in this league could not be brought in yet, so nothing new has been graded. Check back in about 15 minutes."
- "No saved grades to show"
- "Grading waits until this league's newest moves are in."
- "Nothing to rank"
- "No Power Pulse for this league"
- "Power Pulse ranks teams by what their starters are projected to score."
- "No starter in this league has a projection Power Pulse can score, so there is no ranking."
- "The FantasyPros rookie rankings have him 5th."
- "We are higher on him than the FantasyPros rookie rankings: they have him 25th and our board takes him at pick N."
- "We are lower on him than the FantasyPros rookie rankings: they have him 5th and our board takes him at pick N."
- "The FantasyPros rookie rankings have him 5th, right about where our board takes him."

Tests: derived-pass.test.ts rewritten for the new outcome; new decisions/moves-missing.test.tsx;
cases added to empty-state.test.tsx, rationale.test.ts and the two files above.

Checks: 60 test files, 781 tests pass. ESLint clean on the changed files. verify:idp-invariant:
every sampled ordinary league is identical. Typecheck: two errors, both in
components/player-profile/positional-finishes.test.tsx, not touched here. Not checked in a browser.
DATABASE STEP: none.

Second review fixes (findings 1, 2 and 3 of review2)

1. A warm Decisions view grades at once again
- lib/manager-ledger/derived-pass.ts: the third argument is now { resynced, capture }. On a warm view
  the pass starts and movesStored is already settled: no callback, no timer, no read. Only a
  resynced view waits, with the 20 second cap.
- decisions/page.tsx: capture_error and frozen_at join the leagues select the page already makes
  (both readable by anon and authenticated, checked). A warm view does not grade only when the league
  is not frozen and capture_error names transactions or draftSelections. Header comment and the
  capture-notice.tsx comment corrected. This replaces "Every view now waits" above.
- Tests: a warm view whose pass never settles answers at once with no record read (five records);
  the page selects both columns and hands them to the pass.

2. A fresh view at the 20 second cap goes by the record (captureHasLanded)
- Tests: a joined pass whose capture landed answers true; one still running over an older completed
  stamp answers false; the slow capture test now has no completed stamp.

3. Lineups season panel
- lineups/page.tsx passes the guard's answer to SeasonContextPanel (required prop movesStored). With
  no ledger and the moves missing, the helper line is left out and the body changes. The guard stays.
- New components/league-lineups/season-context.test.tsx covers both cases.

New or changed visitor-facing text
- "Grading waits until this league's newest moves are in." (now also in the Lineups season panel)
- Unchanged, now shown only when the guard let the grading run: "No week of this season has settled
  yet." and "Fills in after your first settled week."

Noticed, not fixed
- A capture that got the moves but missed a bracket or scores, or a finished league still settling,
  gets no completed stamp. A fresh view that joined such a pass and hits the cap still gets the
  notice. The record cannot tell that apart from a capture that is still running.
- A league with no slots we can grade (1 today) and no ledger still reads "No week of this season has
  settled yet." on Lineups. That is older than this wave. It would read the grading line instead if
  its moves also failed (0 leagues today).

lib/league-pulse.ts was not changed. DATABASE STEP: none (one SELECT run).
Checks: 22 test files, 176 tests pass. ESLint clean on the changed files. Typecheck: exit 0, no errors.
verify:idp-invariant: every sampled ordinary league is identical. Not checked in a browser.
