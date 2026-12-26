# Review, batch M-Z10-4-1 (audit 151, 150, 307, 306)

Verdict: 151, 150 and 306 are ready. 307 needs one change before commit (finding 1): the failed read is no longer cached, but the reader of that request is still told something false.

High 0, medium 1, low 3.

## Findings

1. MEDIUM. Issue 307. lib/start-sit/toughest-calls.ts:713-724, shown at app/tools/who-should-i-start/toughest-calls.tsx:145-149.
   A failed read comes back as an empty result, the same shape as a good read with no pairs. The wrapper's one caller is app/tools/who-should-i-start/page.tsx.
   What the reader sees, in the "This week's toughest start/sit calls" section: "Week N's projections are not published yet, so there is nothing close enough to call a toughest matchup. Check back once this week's numbers are in, or put any two players into the board above." That is false on a failed read. The "Closest calls at ..." lists are left out silently, with no false sentence.
   Failure case: week 16, projections stored, the rankings read times out while the list is being built. The board above shows week 16 points and this section says they are not published.
   The brief asks for "an empty result", but BUILDER-RULES and CLAUDE.md say a failed read is never an empty answer. The false sentence existed before; it now lasts one request instead of up to six hours.
   Fix:
   - lib/start-sit/toughest-calls.ts: loadStartSitToughestCallsCached returns Promise<ToughestCallsResult | null>, and the catch returns null. Correct the comment at 683-684. The cached shape does not change, so no key change is needed.
   - app/tools/who-should-i-start/page.tsx:559: the Promise.resolve type becomes ToughestCallsResult | null.
   - page.tsx:571: build closestCalls only when toughestCalls is not null, otherwise pass {}.
   - page.tsx:770: no change in the call; it passes null through.
   - app/tools/who-should-i-start/toughest-calls.tsx:125: result is ToughestCallsResult | null. Line 139: read result?.grid.length. Line 145: test null first and say "The toughest calls could not be loaded. Reload the page to try again."
   - Tests: toughest-calls-load.test.ts:77-85 expects null, plus a render test that a null result shows the new sentence and not "not published yet".
   page.tsx also holds the uncommitted work of M-Z10-2-1. Lines 559, 571 and 770 are the only ones to touch there; toughest-calls.tsx has no uncommitted change.

2. LOW, was there before. page.tsx:550-559. The same sentence shows when formatRow is null or rankingsSource is null, because emptyToughestCallsResult() stands in. If the formats or sources could not be read, "not published yet" is false there too. When finding 1 is fixed, resolve to null in that branch when the season is known and the format or source is missing.

3. LOW, was there before, not in this batch. lib/league-lineups/season-data.ts:126-144 and 177 ignore ledgerRes.error and matchupsRes.error. This is not part of 150. It is audit 1231 (batch L-Z10-3-1) and 1233 (batch L-Z10-4-1), both approved, so leave it for them. What shows today:
   - Ledger read fails: "No week of this season has settled yet." (season-context.tsx:68) and "No week of this season has settled yet, so there is nothing to grade." (season-charts.tsx:117), even in December. The second chart can still draw from the matchup rows.
   - Matchups read fails: the season panel and first chart are right. The second chart says "No week of this season has both a stored projection and a settled score yet" (season-charts.tsx:285), which is false.
   1231 and 1233 name the same lines but sit in different batches. Give both to one builder.

4. LOW, new edge from 150. lib/league-lineups/data.ts:595 with components/league-lineups/week-recap.tsx:130. A settled week whose opponent row has blank points now gives a null opponent score, and the recap says "Sleeper published no opponent for this week", although the page names one. Before, it showed a made-up 0. Live count today: 0 final rows with blank points, so nobody sees it. Optional fix: when view.opponent exists and its score is null, say the opponent's score is not available.

## Answers to the special points

1. See finding 1. Also checked: loadAdjustedProjections inside the cached function throws on failed projection, accuracy and defense reads, so those failures are not stored either. The source lookup at line 691 runs outside the try, but a failed count or settings read falls back there and does not throw. The settings gap in this file is audit 639, a later batch.

2. See finding 3.

3. Issue 306.
   - refreshRosterRates throws, the catch at route.ts:138-144 sets reason "error", and lines 294-302 add "rosterRates: rebuild failed (see the function log)" to failedSteps. recordCronRun records the run as an error and calls the alert email. The email names the step, not the database message.
   - Yesterday's rates stay: refresh_player_roster_rates (checked on the live database and in unapplied 0409) deletes and inserts inside one function call, so an error rolls both back.
   - The steps after it still run: cache refresh, the counter, cache and WAR prunes. The waiver board save is skipped and listed as its own failed step. That is right, because the first save of a week is permanent.
   - A failure of last season's rebuild alone also skips the board. It did before this change.
   - With b486ef13 and 0c8c616e: rankings.failedSteps, the Signal Scout prune (20 seconds at most, ending 30 seconds before the budget) and this step do not touch each other. Order and flags are consistent.
   - Time: the last six runs took 77 to 108 seconds against a 280 second budget and a 300 second limit. This change adds no work. Those runs do not yet include the board save (at most 120 seconds, cut to the time left less 40 seconds) or the scout prune, which are not live, so 108 + 120 + 20 still fits.
   - scripts/calculate-roster-rates.ts prints the thrown error and exits 1.

4. Issue 151, worked by hand. League 1374576283823919104, week 15, roster 11 as stored.
   - Slots: 0 QB Darnold, 1 RB Black, 2 RB Rodriguez, 3 WR Lance, 4 WR empty, 5 TE empty, 6 FLEX Cuevas, 7 FLEX Franklin, 8 K Pineiro, 9 DEF Carolina. Full bench, two on IR, three on taxi.
   - SF played on Thursday December 17, so Black (slot 1) and Pineiro (slot 8) are locked. The fill gets slots 0, 2, 3, 4, 5, 6, 7, 9.
   - A free agent tight end in fill seat 4: before, slots[4], "WR", a spot he cannot fill. Now fillSlotIndex[4] is 5, "TE". Correct.
   - A free agent receiver in fill seat 2: before, slots[2], "RB". Now slot 3, "WR". Correct.
   - A free agent defense in fill seat 7: before, "FLEX". Now slot 9, "DEF". Correct.
   - Open flex: fill seats 5 and 6 map to slots 6 and 7, both FLEX. Before, seat 5 read "TE".
   - The label can never be an illegal spot: fillTokens[i] is always slots[fillIndex[i]].token, and the fill seats a player only where the token takes him.
   - Full roster: the points and label do not depend on roster size. The drop panel is separate, as before.
   - Open IR or taxi: those tokens and the bench are not in the slot list, and reserve and taxi players are not candidates, so advice can never name them.
   - An empty spot has no holder, so it is never treated as locked.
   - With every spot locked, buildWaivers returns nothing before it reads the index.
   - Defenders: this change touches only the label. Points still come from the league's own scoring or from Sleeper's per-player results, never a stored pts column.

5. Issue 150. Null stays null in all three helpers.
   - season-context.tsx: a null efficiency reads "Not measured". A null rank gives "Ranks fill in once enough weeks have settled to compare teams fairly." No gap is computed.
   - season-charts.tsx and rollUpEfficiency leave null weeks out, and null cells read "Not measured".
   - Lineups does not sort by these ranks. The Decisions view already keeps null and sorts it last (lib/league-manager-ledger-data.ts:111 and 315).
   - Live rows: 318 graded ledger rows of 2026 with one or two graded weeks have a blank decision rank, so the "0th" sentence was real. No 2026 row outside best ball with three or more weeks has one.

6. Checks run
   - npm run verify:idp-invariant, exit code 0. Last line: "RESULT: every sampled ordinary league is identical." 20 of 20 ordinary leagues identical.
   - npx tsc --noEmit -p . : exit code 0, no output.
   - npx vitest run lib/league-lineups lib/start-sit lib/waiver-wire app/api/cron/recalculate-derived components/league-lineups : 40 files, 493 tests passed.

7. Hunks that are not this batch's: none. Every hunk in the ten changed files and three new test files belongs to 151, 150, 307 or 306.

## Also confirmed

- No migration, guard test, allow list, client data or access rule changed.
- The changed tests are not weaker. The route test case for a returned error became a thrown error, which matches the new contract, and one new case checks the failed step by name.
- fillSlotIndex is present only when a locked starter holds a slot, so the captured goldens stand.

## Noticed outside the batch

- lib/league-schedule/data.ts:115, lib/manager-pulse/load.ts:138 and lib/trade-impact/load.ts:132 have the same helper that turns null into 0. I did not trace their readers.

## Not checked

- Not opened in a browser or with a screen reader.
- The hand case in point 4 was traced from stored rows and the code; the page was not run against it.
- No failure was forced on the live cron, so the email itself was not seen.
