Build report: L-WF14-1

#1347 value bands. Earlier commit 77287691 already refused a blank box (editor and server), ceiling <= floor and bands narrower than 250. Added: known position (QB, RB, WR, TE, K, DEF, matching the database rows) and whole numbers from 0 to 10000 (highest stored ceiling is 10000).
Files: lib/beacon/band-check.ts, app/admin/beacon/actions.ts. Plain checks, not zod.

#1348 recompute. recomputeBeacon refuses when cron_runs has a "running" row for recalculate-beacon or recalculate-derived started in the last 330 seconds, and when that read fails. maxDuration = 300 on the seven pages with the recompute bar (bands, calibration, manual, rankings, settings, sources, weights). This is read then start: two presses in the same instant can both pass.

#1351 false success. Weight, source toggle, format name and manual signal updates report an error when no row changed. toggleSource stops when the default check fails. moveSource calls the new move_source function. Sources page also orders by slug on a tie.
Files: app/admin/beacon/actions.ts, app/admin/beacon/sources/page.tsx, supabase/migrations/0450_move_source.sql.

#1350 Manager Pulse version clear. Deletes by model_version with an exact count (no id read, so no 1,000 cap or long list). Live version read with readManagerPulseSettingsForEdit; a failed read clears nothing. Today's tables hold 49 and 48 rows, so no batching. The per-handle action is unchanged.
File: app/admin/manager-pulse/cache/actions.ts.

#1349 reset. Already fixed by 77287691: app/admin/on-the-clock/actions.ts (the "A failed read must not turn the tool off." check) and app/admin/signal-scout/actions.ts (same for the game). Nothing changed.

#1352 set value signals. loadManualSignals orders by created_at then id and pages with fetchAllRows. Creating a set value signal warns (does not refuse) when an active, unexpired one overlaps, for players and picks, with all formats and every slot counted as overlapping. Checked: no active set value signals are stored today.
Files: lib/beacon/signals/manual.ts, app/admin/beacon/actions.ts, components/admin/manual-composer.tsx.

New or changed sentences (admin only)
- "Unknown position."
- "The floor and the ceiling must be whole numbers from 0 to 10000."
- "Could not check for a run in progress, so nothing was started. Try again."
- "A recompute or the nightly rebuild is already running. Nothing was started. Try again in a few minutes."
- "That item no longer exists, so nothing was changed. Reload the page."
- "Could not check whether this is the default source, so nothing was changed. Try again."
- "Unknown direction."
- "The current model version could not be read, so nothing was cleared. Try again."
- "An older set value signal is still active for this player. The newest one wins. Deactivate the older one if you no longer want it." (picks: "for these picks")
- "The check for an older set value signal could not be read. Look at the signal list for a duplicate."

DATABASE STEP
Apply supabase/migrations/0450_move_source.sql BEFORE the deploy (the up and down buttons call it). No row count needed. lib/database.types.ts should be regenerated afterward; the call has a narrow cast until then. The SQL has not been run.

Tests
New: app/admin/beacon/row-writes-action.test.ts, app/admin/manager-pulse/cache/actions.test.ts, lib/beacon/signals/manual-load.test.ts. Extended: recompute-action.test.ts, value-band-action.test.ts.
vitest (app/admin/beacon, app/admin/manager-pulse, app/admin/on-the-clock, lib/beacon, lib/calculate-beacon-values): 43 files, 729 tests passed. eslint on changed folders clean.
tsc: errors only in files not touched: lib/league-relay/post.ts(64), lib/would-you-rather/discord-ingest.test.ts(212, 223).

Skipped
Nothing. Not checked in a browser or with a screen reader.

Noticed, not fixed
- Reactivating an old set value signal (setManualSignalActive) does not warn.
- The per-handle Manager Pulse clear still reads ids then deletes by list (one handle, small).
- Signal Scout reset with a stored row that fails validation turns the game off.

Review fixes
1. #1350 partial clear. When the tendencies delete fails, the action now revalidates the page and says how many report rows were cleared, in place of the raw database error. Pressing again finishes the job.
Files: app/admin/manager-pulse/cache/actions.ts, app/admin/manager-pulse/cache/actions.test.ts.
New sentence (admin only, shown after "Could not clear."): "<N> report rows were cleared, but the tendency rows were not. Try again." ("1 report row was" when N is 1.)
Tests: added one where the second delete fails. vitest 4 passed; eslint clean; tsc clean.
