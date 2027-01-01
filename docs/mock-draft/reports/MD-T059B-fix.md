MD-T059B fix report: stored results, finishing a room, cleanup and migration 0473

All 12 review findings and MD-T043 L3 (advance.ts half) are fixed. 0473 is saved and not applied. No database access was used.

FINDINGS

- H1: room-projections.ts uses readPowerPulseSettingsForEdit and throws when the read fails or the row is invalid, so nothing is stored and the pool stays.
- M1: the source is pool.projectionSource, never resolved again. A board from another source throws.
- M2: results now carry resultsVersion 1 (RESULTS_VERSION), valueSourceName, formatSlug, formatName, poolProjectionSource, poolCapturedAt and projectionWindow (null with no projections). An unknown version is an error, never cast. readRoomResults returns valueSourceName.
- M3: grades are always worked out and stored. readRoomResults hides them while the switch is off, with gradesOff true. If the switch cannot be read, grades are held back with gradesFailed true.
- M4: the first week comes from the room's completed_at and the kickoff calendar, so a retry covers the same weeks. With no calendar it falls back to the clock's current week.
- M5: a pick count other than teams times rounds, or an empty pool, throws.
- L1: a new cleanup step, "check finished drafts", counts finished rooms with no results and no pool (resultsLost) and fails the run. storeResults' compute also logs it.
- L2: finished pools not reached in time are counted as poolsDeferred (no longer in deletesDeferred). The step fails when one finished more than 48 hours ago.
- L3: the last person's pick calls finishRoomAfterResponse, which runs finishRoom in after(). Outside a request it runs at once.
- L4: 0473 can be rerun. This differs from the review's fix (make it one-time) because the brief asked for rerunnable: the constraint is added only when it is missing, with no drop.
- L5: the pending-types.ts header names 0474, chat.ts and cleanup.ts.
- L6: added tests for the pool read failing, the pool gone with nothing stored, a second caller finding the pool gone, and an overlap whose two calls compute different results.
- T043 L3: tickRoom takes ownChange and passes it to openRoom as toTakeSeat. It does nothing until the route passes it (see below).

FILES

- lib/mock-draft/draft-results.ts and test
- lib/mock-draft/server/: finish-room.ts, read-results.ts, room-projections.ts, cleanup.ts, advance.ts, pending-types.ts (header only), their tests, test-client.ts (a source_registry row)
- lib/mock-draft/server/picks.ts and picks.test.ts. picks.ts was not in the brief's file list: L3's fix is there. The change is the import and one call.
- supabase/migrations/0473_mock_draft_results.sql

CHECKS

- New tests run against the old code first: 21 failed. Tests that already passed there (such as the pool read failing) cover behavior the old code had.
- vitest on lib/mock-draft, the guard and naming tests, app/api/mock-draft, app/api/cron/mock-draft* and components/mock-draft/results: 1264 passed, 7 skipped, 1 failed. The failure is app/api/mock-draft/routes.test.ts "lists every route file", which MD-T043 said would fail until the chat routes are in its table.
- npx tsc --noEmit -p .: clean.
- npx eslint on the touched files: clean.

LEFT FOR THE CHAT FIX ROUND (app/api, not mine to edit)

- app/api/mock-draft/route-kit.ts, in handleWrite's after(): tickRoom(caller, tick, { waitForDue: true, ownChange: true }), with the failure log quoted in MD-T043-fix.md. The /tick route must not pass ownChange.
- app/api/mock-draft/routes.test.ts: the "moves the draft on" expectation becomes { waitForDue: true, ownChange: true }.

LIMITS

- A draft that ends with a computer or timer pick made by the /tick request still waits for the grades there. The review named only picks.ts.
- A retry delayed until after next season's projections arrive would use the newest season. The stored projectionWindow records it.
- Room projections were tested with stand-ins only.

WAITING FOR THE MORNING

1. Apply supabase/migrations/0473_mock_draft_results.sql, after 0471 and 0472 and before 0474. Until then a finished draft keeps its pool, and the cleanup step "check finished drafts" fails because the column is missing.
2. Regenerate lib/database.types.ts.
3. Remove PendingRoomColumns and the casts in finish-room.ts and cleanup.ts. Delete pending-types.ts once the 0472 and 0474 stand-ins can go too.
4. Run the begin and rollback check in docs/mock-draft/reports/MD-T059-062-fix.md under "Waiting for the morning", item 4. It is unchanged and was not run.

FOR THE RESULTS PAGE TASK

- Call readRoomResults(caller, code). room_closed is the closed room notice, finished false is the "still going" view.
- Do not compute grades or lineups on the page. Pass grades, lineups and gradesFailed to ResultsView.
- sourceName is the returned valueSourceName, not today's name from source_registry. It is null only with gradesFailed from unstored results, when nothing uses it.
- gradesOff true means grading is switched off: grades is null and gradesFailed false, so ResultsView says grades are not available. It is not a failed load.
- The share image must apply the same switch (go through readRoomResults or check settings.grades.enabled) and use gradeWords for its alt text.
- rounds, order and lineup come from settings.rounds, settings.draftOrder and settings.lineup. formatName comes from format.displayName.
- The page still supplies entries (photos), playerSlugs, runAgainHref and pageUrl.
- Navigation: both callers of buildNavTree must pass the same third argument, in the commit that adds /tools/mock-draft.
