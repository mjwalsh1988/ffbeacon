Second review, M-Z11-2-2: issues 326, 310, 67, 215, 213

VERDICT: ready to commit. No high, no medium, 5 low. None of the low findings blocks the commit. Nothing was written to the database and no migration was run.

FINDINGS

1. Low. A projection build that writes rows and then fails does not refresh the page caches.
   app/api/cron/build-beacon-projections/route.ts:58-60. revalidateTag runs only after the build returns.
   Case: the build stalls during its writes and is recorded as failed at 285 seconds. Some rows are new and some are from yesterday, and pages cached under the projections tag are not cleared. A daily entry can stay until the next job that clears the tag, normally the 12:00 UTC projection sync. If the build finishes in the background after the response, whether its own revalidateTag still takes effect is not something I could prove.
   This is older than the batch: a kill at 300 seconds, or an ordinary error during the writes, did the same.
   Fix: also call revalidateTag(CACHE_TAGS.playerProjections) in the catch block. Clearing the tag when nothing was written is harmless.

2. Low, older than the batch. A Positional WAR result built from a partly written projection table can be kept.
   lib/positional-war/load.ts:923-945. Its cache key uses the newest updated_at cut to the hour, and every row of one build has the same time. The key is therefore already the final one after the first batch of rows.
   Case: a league is viewed while a build is writing, or after a cut build that is then run again in the same hour. The league keeps that result until the next change of stamp. The accuracy stamp (lines 965-978) works the same way.
   The 285 second limit does not cause this and does not widen it in normal runs.
   Fix, as separate work: write a completion time once a build has finished and use that in the key.

3. Low. The two untested review fixes still have no test.
   The 285 second limit in the route, and the either-or line on the Runs page. The limit's mechanism is tested in lib/cron-runs.test.ts:233, but nothing checks that this route passes it.
   Fix: one route test with a build that never settles and fake timers, expecting a 500 and one error row.

4. Low, for the release notes. The time limit on the settings read comes partly from another batch.
   lib/power-pulse/job-settings.ts allows three tries. The 45 second limit per read is in lib/supabase/retrying-fetch.ts and lib/supabase/server.ts, which are uncommitted and not this batch's.
   With both, my estimate from the code is about 138 seconds at worst (three reads of 45 seconds plus 3 seconds of waiting). A read that simply never answers is not tried again. Without the other batch, three tries is still a limit on tries but not on time, and only the 285 second limit stops it.
   Fix: push both batches together.

5. Low, carried over. updateSignalWeight does not refuse a blank weight on the server.
   app/admin/beacon/actions.ts:60-65. The form now refuses a blank, but the action takes a number, so a blank converted by any other caller arrives as 0 and is saved. Admin only. The M-Z01-2-1 build report leaves this open for the batch that owns the file.
   Fix: send the text and check it with checkNumberSetting, or accept the client check and close the point.

1. THE REVIEW FIXES
- 285 second limit. maxDuration is 300 and vercel.json sets no other value, so they agree. It leaves 15 seconds. The alert lookup is limited to 5, the email to 10 and the ledger write to 10, so if all three hang the row can still be left as "running", as in the other jobs that use this limit.
- What the job reports: an error row in cron_runs that names the 285 second budget, one email per six hours, and a 500 answer. It is never recorded as a success or as skipped.
- The limit does not cancel the build. The build can go on until the platform stops it, so rows can still be written after the failure is recorded.
- Partial rows are not taken for a whole build. Each row is complete in itself. A reader uses FF Beacon projections only when they have at least as many rows as Sleeper for the window (lib/projections/source.ts:186-195), so a first build that was cut falls back to Sleeper. A cut rebuild leaves new and older rows side by side, each a valid projection. Old rows are deleted only after every write has succeeded.
- Room: the last 12 runs took 8 to 96 seconds, and the successful ones 29 to 54.
- Settings: three tries, then the error is thrown. Defaults are used only when the read worked and no row is saved. All three jobs read the settings before their first write.
- finished-projection-weeks.ts: a season with nothing to grade is not saved, with a test that compares a nightly and a full run after a position change. The header now names the deleted projection and the overlapping backfill. Both statements match the code.
- The "newest projection" check uses idx_player_weekly_projections_season_updated: 2 ms for 2023.
- Runs page: correct. The run note is written in the same update as the freshness list and always starts with the dropped sources, so hiding the second line loses nothing. The last 12 runs all have a note. A failed run has neither. It also does not show its error text, which is older than this batch.

2. ISSUE 326, READERS OF THE CAP
- No reader is left. confidence_cap appears only in the generated types and in migration 0038. The engine never read it: it multiplies weight, the signal's own confidence and the adjustment (lib/beacon/engine.ts:180).
- The signal's own confidence is a different figure and is unchanged. It is still held between 0 and 1 in lib/beacon/signals/ai-adjust.ts and stat-performance.ts. The confidence labels in Signal Check, Start or Sit, FAAB and the draft guide are separate figures too.
- No width, label threshold, sort, share image or AI prompt used the cap. The database check (0 to 1, default 1) stays on the unused column, and all 7 rows hold 1.
- No cache key needs a change. The signal weights are not in Vercel's data cache, and no published value moves. New runs store a weights_snapshot without the cap, and nothing reads that field back.

3. MIGRATIONS, READ ONLY
- 0428: security invoker, empty search_path, revoked by name from public, anon and authenticated, granted to service_role. Access matrix present. It returns columns of an existing table only.
- 0429: both tables have row level security and their policies in the same file, named {table}_service_role_all, for service_role only. Grants are revoked by name from public, anon and authenticated. Access matrix present. No customer can read either table.
- Neither number is used by another file. Neither contains a security definer function.

4. IF THE DEPLOY LANDS FIRST
- No page reads the new tables or the function. Only the two jobs do.
- Tables missing: the job logs a warning, reads every season in full, stores the same grades and saves nothing. Tested. A run of the full command before 0429 also works but saves nothing, so it must be run again afterwards.
- Function missing: the values job reads the whole pick history as before. Tested.
- Any other failure throws, is recorded as a failed step or run, and is emailed. No path returns an empty answer.
- If only finished_projection_weeks were missing, the job would throw. Both tables are in one migration, so this should not happen.

5. NIGHTLY AGAINST FULL
- Every page and engine that reads grades reads the blended row (season is null). I checked each reader in lib. A nightly run regrades and cleans every blended row, so none is left over from an older run.
- A nightly run can leave an old per-season row for a season it no longer grades. No page reads those rows. Today every row in the table has one stamp.
- The remaining gaps are the documented ones: a corrected stat line or a deleted projection of a finished season. A page would show the slightly old blended grade as current until the full command is run.
- If the accuracy step fails or is not started for lack of time, the old grades stay and pages do not say so. The run is recorded as failed and emailed. This is older than the batch.

6. COMMIT SPLIT
app/admin/beacon/actions.ts: all three changes are this batch's (the fields type, the cap check, the confidence_cap line). M-Z01-2-1 has nothing in it.

components/admin/signal-weights-table.tsx, by new line number:
- This batch: the removed confidence_cap in WeightRow, the comment at 15, the caption at 20, the removed "Conf. cap" heading, the removed cap state, the removed cap cell and input, and the removed confidenceCap line in the save call.
- M-Z01-2-1: the imports at 3 and 5, lines 45 to 48 (refused, weightRef, errorId, invalid), line 57 (ref), lines 59 and 60 (aria-describedby, aria-invalid), lines 62 to 66 (onChange), the blank check from 82 to 89, answerOr and LOST_SAVE from 92 to 99, the closing braces at 101 and 102, and the id at 107.
- Two hunks hold both batches: the one at 62 (the cap cell and the new onChange) and the one at 92 (confidenceCap and answerOr). They need a hand split.
- Simplest: commit the whole file with this batch and name M-Z01-2-1 in the message. lib/lost-connection.ts is already committed, so the file builds. If they are split, commit this batch first.
- lib/power-pulse/simulate.ts is also changed in the working tree and is not this batch's.

CHECKS
- npx tsc --noEmit -p . : clean.
- eslint on the batch's changed files: clean, admin files and scripts included.
- vitest, default reporter: 78 files, 1,229 tests, all passed. app/api/cron/build-beacon-projections has no test file, and lib/finished-projection-weeks has none of its own; it is covered by lib/calculate-projection-accuracy.test.ts.
- Database: three read-only calls plus one EXPLAIN ANALYZE of a select. All answered.

NOT CHECKED
- The admin pages in a browser or with a screen reader.
- A real run cut at 285 seconds.
- The new tables and the function through the live API, as the first review says.
- The first review's comparison was not repeated, as instructed.
