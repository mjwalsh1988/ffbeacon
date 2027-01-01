MD-T059B review: stored results, finishing a room, cleanup and migration 0473

FINDINGS

High

H1. A failed settings read is stored as if it worked.
- Where: lib/mock-draft/server/room-projections.ts line 34, loadPowerPulseSettings. That function (lib/power-pulse/settings.ts lines 38 to 73) returns the code defaults on any query error and does not throw.
- Failure case: the read of league_power_pulse_settings fails once after the last pick. The lineups are worked out with default tuning, and the default leaves the FF Beacon projection engine off, so the source becomes Sleeper whatever the admin chose. The result is stored for good and the pool is deleted. Every other read here is strict, and the header says "A read that breaks throws".
- Today the live row holds no beaconProjections or display override, so those two would not differ yet. They would as soon as an admin saves one.
- Fix: use readPowerPulseSettingsForEdit(admin). When ok is false or invalid is true, throw. Otherwise use its settings. Add a test where that read fails, expecting null results and the pool kept.

Medium

M1. The projection source is worked out again and is not the pool's.
- Where: room-projections.ts lines 38 to 44. finish-room.ts line 50 has pool.projectionSource and does not pass it.
- Failure case: an admin switches the engine during a draft, or before a retry the next day. The room showed one engine's figures and its lineups are ranked with the other's. It can also differ with no switch: the pool checks coverage from week 1 (pool-loader.ts line 85) and this checks from the current week.
- Fix: add a source argument to loadRoomProjections, pass pool.projectionSource from compute, and drop the resolveProjectionSourceForWindow call. If that engine has no rows for the window, the board is empty and the result is already "no projections". After getProjectionBoard, throw when board.projectionSource is not the source asked for: the cache row is not keyed on source, and a failed fingerprint read ("unknown") can match a row the other engine wrote.

M2. The stored results do not say what they were built from, and their shape has no version.
- Where: lib/mock-draft/draft-results.ts lines 45 to 55. gradeVersion is On The Clock's grading version and does not change when this shape does. The value source name, the format and the projection weeks are missing. projectionSource is null when there were no projections, so the pool's engine is lost along with the pool. readStoredResults (finish-room.ts line 30) casts whatever is there.
- Failure case: a field is renamed later. Old rows are cast to the new type and the page breaks or shows blanks, and they cannot be computed again because the pool is gone.
- Fix: add resultsVersion: 1 (an exported constant), valueSourceName (the display_name read from source_registry at finish, throwing on a failed read), formatSlug, formatName, poolProjectionSource, poolCapturedAt, and projectionWindow { season, fromWeek, throughWeek } or null. In readStoredResults, check resultsVersion and throw on one it does not know, so the page says "could not be loaded". Have readRoomResults return the stored valueSourceName, and have the page use it in place of today's name.

M3. Switching off grades in On The Clock permanently removes the grades of mock drafts that finish meanwhile.
- Where: draft-results.ts lines 203 to 229. With gradeSettings.enabled false, grades is null, that null is stored, and the pool is deleted.
- Failure case: an admin turns On The Clock grades off for a day. Every mock draft finished that day says "Grades are not available for this draft" for good.
- Fix: always compute and store the grades. If the switch should hide them, apply it in readRoomResults, with its own flag so the page does not call it a failed load.

M4. A late retry can store worse lineups than the draft would have had.
- Where: room-projections.ts lines 34 to 36, through cleanup.ts line 240 and read-results.ts line 54.
- Failure case: a draft finishes in week 14 and the store fails. The retry runs in week 15. currentWeek is past throughWeek, so "no projections" is stored for good, although projections existed when the draft finished. A smaller version: a retry days later ranks lineups with newer projections than the draft had, and nothing on the page says so.
- Fix: pass room.completed_at and work out the week from it, with liveWeekFromKickoffs(kickoffs, Date.parse(completed_at)), so every retry covers the same weeks. The projection values may still have moved, which projectionWindow and computedAt from M2 record.

M5. Nothing checks that all the picks were read.
- Where: finish-room.ts lines 39 to 53.
- Failure case: a short read that is not an error (a lower row cap, or a pick row missing) gives grades for half a draft. They are stored, and the pool is deleted.
- Fix: in compute, throw when picks.length is not totalPicks(room.teams, room.rounds), and when pool.entries is empty. Add a test for each.

Low

L1. A finished room with no results and no pool is never noticed.
- Where: cleanup.ts lines 229 to 253 walk pools only. compute returns null with no log when the pool is missing (finish-room.ts line 38).
- Failure case: a pool row is lost in a manual fix or by a later bug. The page says "Refresh the page to try again" forever, and the daily run is green. No current code path does this.
- Fix: in the cleanup, count finished rooms where results is null and that have no pool row, and add a failed step when there are any. In storeResults, log when the room is complete and the read back is still null.

L2. Pools left behind by the time limit do not count as a failure.
- Where: cleanup.ts line 239 adds to deletesDeferred only. Pools are the last step, so a run whose closes use up the time defers them every day and is still recorded as a success.
- Fix: count deferred finished rooms on their own (poolsDeferred), and add a failed step when any of them finished more than 48 hours ago.

L3. The last pick waits for the grades.
- Where: picks.ts line 98.
- Failure case: a cold projection build outlasts the request. The pick is saved but the person sees an error, and pressing again says the draft is finished. Meanwhile each browser that opens the results also reads the pool and computes. The stored result is still a single one, so this costs time and not correctness.
- Fix: run finishRoom in after() from next/server on that path. The results page already finishes the job when it is opened.

L4. 0473 cannot be run twice.
- Where: 0473_mock_draft_results.sql lines 20 to 22. The column has "if not exists" and the constraint does not, so a second run stops on the constraint.
- Fix: drop "if not exists" from the column, so the file is plainly a one-time change like 0474.

L5. pending-types.ts gives incomplete removal steps.
- Where: lines 4 to 9 name 0472 and 0473 only, but the file also holds the 0474 function and columns, which chat.ts uses.
- Fix: name 0474 and chat.ts in the header.

L6. Tests missing in finish-room.test.ts: the pool read failing, the pool gone with nothing stored, and a second caller that finds the pool already deleted and returns the first caller's result. The overlap test compares results that are the same either way, because both calls use the same inputs. Give the two calls different projections and check that both return the stored one.

ANSWERS THE BRIEF ASKED FOR

- Two callers at once: the write asks for a null column, so the first result stays, and every caller returns what it reads back. A caller deletes the pool only after reading a stored result. A caller that finds the pool gone writes nothing and returns the stored result. Results cannot be overwritten.
- What a reader sees: there is no pending state. Between the last pick and the store, opening the results computes them in that request, so the page is only slower. If that fails, the board and teams show with "Grades could not be loaded. Refresh the page to try again." and the same for lineups.
- Rooms finished before this code: none. Production has 0 rooms, 0 finished rooms and 0 pools. If one existed with its pool, the next open or cleanup would grade it. Without its pool it would be L1.
- Migration: additive, on an empty table. Live policy: mock_draft_rooms_service_role_all for service_role only, row level security on, no select privilege for anon or authenticated, and the table is in no realtime publication. No policy change is needed.
- Order: 0473 uses nothing from 0471 or 0472, and 0474 uses nothing from 0473. Number order is right. The live database has the mock draft migrations up to 0468 and 0469. 0471 to 0474 are not applied.
- Size: results grow with teams and not with rounds. My estimate for 16 teams is about 40 KB. It was not measured. No size check is needed.
- Whole room row in functions: mock_draft_int_lock_room and several others select the whole row into a variable inside the database. The events and the returned result are built from named fields, in 0468, 0471, 0472 and 0474, so the results are never sent. ROOM_COLUMNS in rows.ts does not include results either.
- Closing a room deletes its pool, but the database refuses to close a finished room, so that path cannot lose results.
- Cleanup failures: a failed store adds to failedSteps, which records the run as an error and emails the owner.
- Privacy: stored results hold "Team 4" style names and player names. No display name, user id or email is stored. The brief expected display names as saved. The page adds those from the seats, so a deleted account's name does not stay in the results.

CHECKS

- npx vitest run on finish-room, cleanup, draft-results and room-projections tests: 4 files, 45 tests passed. There is no read-results.test.ts. Its tests are in finish-room.test.ts.
- npx eslint on the reviewed files and those tests: clean.
- npx tsc --noEmit -p .: clean.
- Database: read-only queries only.
