Build report, M-Z11-2-2: issues 326, 310, 67, 215, 213

All five are built. Nothing was written to the database and no migration was applied. The before and after comparisons for 215 and 213 match, row for row.

HOW THE COMPARISONS WERE RUN
A scratch script ran the old code (a copy taken before any edit) and the new code against the live database. It replaced fetch, so every request other than a read was stopped before it left this machine and kept in memory for the comparison. The two database steps are not applied, so their answers were supplied to the new code by the script, as said below.

326, Confidence cap removed
- lib/beacon/settings.ts, components/admin/signal-weights-table.tsx, app/admin/beacon/actions.ts, app/admin/beacon/weights/page.tsx, lib/beacon-admin-nav.ts.
- The column, field, check, save and engine loader entry are gone. The database column stays, all 7 rows at 1, unread.
- Admin text now: "Each row is one input the engine can use. Weight is how much pull it has (higher means more influence on the final value). Enabled turns the input on or off entirely. Source rows feed the base blend; the stat_performance and ai_adjust rows are the signals that then nudge that blend up or down." Navigation: "Weight and enable toggle for each signal and source." Table caption: "FF Beacon signal weights and enable toggles".

310, a failed settings read stops the job
- New lib/power-pulse/job-settings.ts, used by lib/build-beacon-projections.ts, lib/calculate-defense-splits.ts and lib/calculate-projection-accuracy.ts in place of three copies.
- A failed read is retried when it looks like a dropped connection or a timeout, then thrown. Defaults are used only when the read worked and nothing is saved.
- In the accuracy job the settings promise has the no-op catch the verifier asked for.
- lib/power-pulse/settings.ts still falls back to defaults, on purpose: pages must render.

67, a run that publishes nothing
- Already fixed by 0c8c616e: zero rows throws ("No FF Beacon values were worked out for any board, so nothing was written.") and an empty board is a failed step.
- Added the verifier's comparison: an empty board is reported only if FF Beacon has stored values for it. I used "has ever had values" and not "had rows in the last run", because the second would report a lost board for one night and then go quiet. If that check cannot be read, the board is reported.
- Corrected the kicker and defense comment.
- The floor stop, one write per board and the zero-row stop are unchanged.

215, newest pick prices only
- New lib/beacon/latest-picks.ts and migration 0428 (function latest_draft_pick_values). lib/calculate-beacon-values.ts asks the function for one row a pick. With no function in the database it reads the history as before.
- No age limit. Used picks keep their last price.
- Picks no longer listed are named in the run result and in the run note. Admin, Runs & monitoring now shows each run's note, which it did not before. New sentence, with today's figures: "Picks the price source no longer lists, kept at their last price: 2026 (36 prices, last listed Sep 7, 2026)." It is not a failed step, so it sends no email.
- Pick price rows read: 21,312 (52 MB, 22 requests) before, 144 (1 request) after.
- Comparison: 6,011 value rows and 240 pick rows from the old code. The new code gives the same rows, every column and metadata included, both with the function missing and with it answering.
- The function's query was run as a plain SELECT. It returns the same 144 rows as the old rule (nothing in either direction with EXCEPT), and the checksum of season, round, slot, format, value and time equals that of the rows the script supplied (9450eff26b45b88b94aa502315ca0f64). It takes 37 ms.

213, finished seasons are not read again each night
- New lib/finished-projection-weeks.ts and migration 0429 (finished_projection_weeks, finished_projection_seasons). Changed lib/calculate-projection-accuracy.ts and scripts/calculate-projection-accuracy.ts.
- Design: the exact points of every week of a finished season are kept, one row per player, source and season. Sums were not kept, because adding season by season can differ in the last digit from adding week by week, and because season weights and positions change. The same grading code runs over the same weeks in the same order, so the blended rows and position averages stay identical.
- A saved season is not trusted when rows are missing, when the grading rules changed, or when a projection of that season was written after the save. It is then read in full and saved again.
- The save step of a nightly run deletes old rows only from the seasons it graded, plus blended rows. A full run still clears everything old.
- Full regrade: npm run calculate:projection-accuracy (add -- --nightly for the nightly read). Both stat backfill scripts now remind whoever runs them.
- Projections are read by source and week, along the table's unique key, so the season filter does not walk past other seasons.
- Comparison, same minute, live data:
  - Old code: 21,412 rows, 62 s, 245,282 projection rows and 262,148 stat rows read, 226 MB.
  - New full run: 21,412 rows, 55 s. 0 differences, same order, same summary.
  - New nightly run: 21,412 rows, 15 s, 79,290 projection rows (small lookups included), 33,660 stat rows and 10,733 saved rows read, 63 MB. 0 differences, same order, same summary.
  - Compared on every column except computed_at. In the nightly run the saved seasons came from what the full run had just tried to save, through JSON. I checked separately that jsonb keeps long decimals exactly.
- Limit: a corrected stat line of an old season is not noticed by the nightly run. The full command is needed, as the brief accepts.

DATABASE STEP 1
- Apply supabase/migrations/0428_latest_draft_pick_values.sql. Before or after the deploy. Additive, no rows change. Then check that anon and authenticated cannot execute it.

DATABASE STEP 2
- Apply supabase/migrations/0429_finished_projection_seasons.sql. Before or after the deploy. Additive, two empty tables, about 12 MB of JSON once filled. Then check the two policies in pg_policies and that anon and authenticated cannot read either table.
- Then run npm run calculate:projection-accuracy once, from this code. It rewrites the accuracy table with the same figures and saves the six finished seasons. Expected saved rows: 2025 2,060, 2024 2,152, 2023 1,417, 2022 1,668, 2021 1,651, 2020 1,785. Without this the first nightly run reads everything and does the saving itself, on top of a full read.
- After that, compare one nightly run with a full run on the live tables. The saved rows have so far only been read back from memory.

DATABASE STEP 3
- Regenerate lib/database.types.ts. The new code uses an untyped client for the function and the two tables until then.

AFTER THE PUSH
- Apply migration 0411 before the one-time full regrade. Without it the regrade cannot store the shown availability rate and the weeks ruled out, and they stay empty until a later run. Best order: 0411, then 0428 and 0429, then the deploy, then the regrade.
- Do not run the regrade near 09:00 UTC. The nightly stats job writes the same rows then, and one run can remove rows the other has just written, until the next run.
- Do not run the regrade while a projection backfill is running.
- After the release, compare one nightly run (npm run calculate:projection-accuracy -- --nightly) with a full run on the live tables. The saved weeks have not yet been written and read back through the live database.
- A late stat correction to a finished season does not reach the grades by itself. Neither does deleting one of its projections. Run npm run calculate:projection-accuracy after either.
- Watch the change of season. The old season counts as finished as soon as a projection of the new one is stored. If the stats job is still correcting the old season then, those corrections are missed. Once a year, when the first projections of the new season are in and the last stats sync of the old season is done, run the full command.

REVIEW FIXES
From review-M-Z11-2-2.md, six low findings.
- 1 and 6: operating notes, under "After the push".
- 2: the header of lib/finished-projection-weeks.ts now says that a deleted projection also needs the full command, and that a regrade must not overlap a projection backfill. A comment only, as the review recommends.
- 3: a finished season with nothing to grade is no longer saved, so it is read in full each run. Test added: a player there who becomes a defender is graded the same by a nightly and a full run.
- 4: the settings read is tried three times, not five, with a test. The projection build cron now records itself as failed at 285 seconds (app/api/cron/build-beacon-projections/route.ts). Its test came with the second review fixes.
- 5: the Runs page shows the separate "Sources dropped for staleness" line only when a run has no note, because the note already names them.
- No migration applied, no regrade run, nothing written to the database.

SECOND REVIEW FIXES
From review-M-Z11-2-2-second.md, five low findings.
- 1: the projection build route also clears the projection page caches when the build fails or is cut, because some rows may already be written.
- 3: new app/api/cron/build-beacon-projections/route.test.ts (a build that never settles is recorded as an error at 285 seconds, and stays an error if it finishes later) and app/admin/beacon/runs/page.test.tsx (the note and the dropped-sources line are never both shown).
- 5: updateSignalWeight takes the weight as typed and refuses a blank with "Enter a weight." Anything else that is not 0 or higher gets "The weight must be a number, 0 or higher." components/admin/signal-weights-table.tsx sends the text; the M-Z01-2-1 changes in that file are kept. New app/admin/beacon/signal-weight-action.test.ts.
- 4: for the release. Push this batch together with the batch that holds lib/supabase/retrying-fetch.ts and lib/supabase/server.ts, which put the time limit on each settings read.
- Checks: 40 related test files, 227 tests, all passed. eslint clean on the changed files. tsc shows one error, in lib/trade-impact/no-playoffs-wording.test.ts line 8, which is not this batch's. Nothing written to the database.

LEFT FOR A FOLLOW-UP
- Second review, low 2. Older than this batch. lib/positional-war/load.ts can keep a Positional WAR result built while the projection table was only partly written, because its cache key uses the newest updated_at, which is final after the first batch of rows. The accuracy stamp works the same way. Fix: store a completion time when a build finishes and use it in the key.

TESTS
- New: lib/power-pulse/job-settings.test.ts, lib/beacon/latest-picks.test.ts (with latest-picks.test-support.ts).
- Added to lib/calculate-projection-accuracy.test.ts: full and nightly runs store the same rows (1,100 players a season, so reads pass 1,000 rows), a changed position, a season not graded, an incomplete save, a newer projection, other grading rules, missing tables, a failed settings read.
- Added to lib/calculate-beacon-values.writes.test.ts: a board that never had values, an unreadable check, an unlisted pick.
- Changed: the existing "names each empty board" test now stores an earlier value for that board, which is the new rule. The tagProjectionRows tests go through a small helper because the function now takes positions separately; their assertions are the same. The values tests supply an answer for the new function.
- vitest: every file covering these changes passes, guard tests included. tsc is clean in these files; the last run showed three errors in lib/on-the-clock/sleeper-sync.ts (lines 520, 521 and 529), which another builder is editing. eslint is clean on every changed file.

PARTS SKIPPED
- None. lib/player-profile.ts and lib/ranking-boards were not needed.

NOT CHECKED
- The three admin pages in a browser or with a screen reader.
- The migrations themselves, which are unapplied.

NOTICED, NOT FIXED
- Migration 0411 (shown_availability_rate and weeks_ruled_out) is not in the live database. The job drops those two columns on every run until it is applied.
- FF Beacon also publishes the 2026 picks, last listed on Sep 7, 2026, as current every day. That is the owner's decision for used picks, and it is now reported.
