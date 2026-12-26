Review: Q6-DRAFT-SNAPSHOT-REPAIR (release runbook step 3.17)
Date: 2026-12-26. Nothing written to the database. --apply was not run.

VERDICT: SAFE TO APPLY, to all 11 rows, with the script as it is.
Findings: 0 high, 0 medium, 4 low. No owner decision is needed. One thing to tell the owner, below.

WHAT HAPPENS TO THE GRADES

All 11 drafts were locked between December 21 and 24, 2026, when no week was left to project.
In all 136 teams: 0 starters filled, lineup score 0, construction score 100. Neither figure was
measured. The 0 is an empty projection. The 100 is 1 minus a waiver share of 0, and the waiver
share is 0 only because nothing was projected.

Before: market, lineup, construction, plus future (dynasty) and trades (teams that traded).
After: market, plus future (dynasty) and trades (teams that traded).
Reliability was already absent. Six rookie-draft teams had no priced pick, so they have no
market score before or after.

In a redraft draft the old score was 0.256 times market plus a flat 23.1. The most any team
could get was 48.7, a D+. The jump to A+ is that ceiling being removed. The market score inside
the grade does not change, and no rank changes in the four redraft drafts.
17 ranks change in the 7 dynasty drafts, all in three rookie drafts. The largest is 7 to 2.

THE FOUR QUESTIONS

1. Is dropping lineup what was asked for? Yes.
   Owner item A5 says every team has "a lineup score of 0 and wrong letter grades" and approves
   a fix that "rewrites only the grades". The build report behind it (build-M-Z09-3-1.md,
   DATABASE STEP) names both faults: lineup 0 and construction 100.

2. Is dropping construction intended? Yes. It is the original finding, not a side effect.
   Issue 136, approved by the owner, is titled "A team with no projected players gets a perfect
   roster construction score". Its fix: skip construction "when no weeks remain to project".
   It is live (a81d13b6 is in origin/main) and tested in draft-grade-spread.test.ts, "a league
   with no week left to project", which expects market alone for a redraft.
   A new snapshot taken today by live code with the same stored inputs gives the repaired
   grades: the script calls the same functions with the same inputs. Rebuilding a row from
   Sleeper could still differ, because it would read the league and prices again.
   Keeping construction would be wrong. Every redraft team would get 100 at 47% of the grade,
   the last-placed team would be a C or C+, and the page would still say "Their own draft covers all
   10 starting spots every week", which nobody measured.

3. Is market alone a sensible grade? Yes, though it is a narrower one.
   It is a real measurement over 11 to 15 priced picks a team in the four redrafts, and it
   separates teams (20.4 to 99.3). The engine refuses only when nothing at all was measured: it
   then returns no grades. It accepts market alone on purpose. The CLAUDE.md rule on degenerate
   results is about a result with no data behind it; the saved rows are nearer to that than the
   repaired ones.
   Healthy redraft snapshots run from 0.8 to 93, average 61.2. These four run from 28.3 to 48.5
   today, average 39.1.

   What a member sees, on the completion screen and the grades tab:
   - Before: the best team in a redraft is a D or D+. The review says "Projects 0.0 points a
     week from their starting lineup", and lineup reads 0 / 100, 51% of the grade.
   - After: that team is an A or A+. The review leads with value over the market price. "What
     went into it" lists market at 100% of the grade. "Left out of this grade" lists lineup and
     construction with "There are no projected starters in the weeks left".
   Manager Pulse shows only an average of saved scores ("Average draft grade"), so these drafts
   stop pulling it down. It can lag by up to 24 hours.

4. Recommendation: apply to all 11.
   - Only rows whose letters stay close: no. Every draft has a team that moves 3 or more letter
     steps, and the redraft rows with the largest moves are the most wrong today.
   - Remove lineup only: no, see 2. It would also leave these rows unlike any new snapshot.

FOR THE OWNER, IN PLAIN WORDS (no answer needed)
Eleven finished drafts show letters that are too low, because the season had no weeks left when
they were saved. After the repair most letters go up, some by a lot: the best team in one league
goes from D to A+. In the four redraft leagues the order of teams stays the same. Those four
grades then rest on one thing, how well each team did against the market price of its picks, and
the page says what was left out. You approved this repair. The choices were to repair all, repair
some, or leave them. My pick is all.

CHECKS ON THE RESULT
- Dry run: 11 found, 11 would change, 0 skipped. Same output as the build report.
- I recomputed all 136 new scores in SQL from the saved components and saved weights, without
  the engine. All match the dry run to within 0.1. This also shows that the grade weights in
  force when the rows were saved are the ones used now.
- I compared every field in the grades column, old against new. Changed: score, letter, rank
  (17 teams), components, left-out list, review, and weakest starting slot (now empty for all
  136, correct because no week was measured). Unchanged: owner and team names, best pick, worst
  pick, and the evidence sentence of every component kept.

THE SCRIPT
- Selection: same condition as the runbook query, and the same 11 rows.
- Second run: a repaired row has no lineup component, so it is not selected.
- Zero-row write: throws. A database error also throws, with the count written so far. A rerun
  picks up the rest and saves its own backup file.
- Columns written: grades only. The table has no triggers.
- Backup: one file with every old value, written before the first update. A failed file write
  stops the run before any update.
- Skips: malformed inputs, grades switched off, different rosters, a moved market, future or
  trades score, or a lineup score that would remain. Each prints a reason.
- Reads: paged by 200 with a stable order, then one row at a time. No Sleeper call.
- npm run typecheck: passed. eslint on the two files: clean.
- vitest on the script test and lib/on-the-clock: 50 files, 550 tests passed.

FINDINGS

1. LOW. scripts/repair-draft-snapshot-grades.test.ts. The tests cover choosing and grading.
   Nothing tests main(): backup before the first write, the zero-row throw, or that only grades
   is sent. I confirmed those by reading.
   Fix, optional for a script that runs once: move lines 299 to 317 into an exported
   applyChanges(admin, changes, saveBackup) and test the call order, the update payload keys and
   the throw on an empty result.

2. LOW. scripts/repair-draft-snapshot-grades.ts, UNCHANGED check. It would not notice a changed
   grade weight, because it compares component scores and not weights. Not a problem today: the
   SQL check above shows the weights match.
   Fix: none if it is applied before anyone edits the grade settings in admin. If they are
   edited first, do not apply without checking again.

3. LOW. The backup file goes to the system temp folder and holds Sleeper account names.
   Fix: copy it somewhere lasting the same day, outside the project, and do not commit it.

4. LOW, live code, not this script. In 1312182987567149056, roster 6 had no priced pick and made
   no trade, so its new grade (B+, rank 2) rests on future picks alone. A new snapshot would say
   the same. It is the engine's rule for missing data and the page states it.
   Fix: none here. If wanted later, require a market score before a team gets a letter.

BEFORE AND AFTER, EVERY MANAGER
By roster number, no account names. Each line: letter, score, rank, [component score (share of
the grade)], then the same after the repair.

Draft 1312157867129733120 (dynasty-ppr-std, 12 teams)
  roster 1: D- 41.7, rank 10 [market 61.8 (31%), lineup 0 (29%), construction 100 (16%), future 40.8 (13%), trades 12.8 (11%)] -> D 47, rank 10 [market 61.8 (56%), future 40.8 (24%), trades 12.8 (20%)]
  roster 2: D 47.6, rank 6 [market 87.3 (31%), lineup 0 (29%), construction 100 (16%), future 28.8 (13%), trades 9 (11%)] -> C- 57.6, rank 6 [market 87.3 (56%), future 28.8 (24%), trades 9 (20%)]
  roster 3: C- 57.1, rank 3 [market 75.3 (35%), lineup 0 (33%), construction 100 (18%), future 88 (15%)] -> B+ 79.1, rank 3 [market 75.3 (70%), future 88 (30%)]
  roster 4: D+ 52.8, rank 4 [market 79 (31%), lineup 0 (29%), construction 100 (16%), future 70.8 (13%), trades 29.3 (11%)] -> C+ 67.1, rank 4 [market 79 (56%), future 70.8 (24%), trades 29.3 (20%)]
  roster 5: C 62.6, rank 2 [market 97.8 (31%), lineup 0 (29%), construction 100 (16%), future 71.5 (13%), trades 63.8 (11%)] -> A- 84.7, rank 2 [market 97.8 (56%), future 71.5 (24%), trades 63.8 (20%)]
  roster 6: D- 42, rank 9 [market 53.5 (31%), lineup 0 (29%), construction 100 (16%), future 54.3 (13%), trades 23.3 (11%)] -> D 47.7, rank 9 [market 53.5 (56%), future 54.3 (24%), trades 23.3 (20%)]
  roster 7: F 30.3, rank 12 [market 10.2 (35%), lineup 0 (33%), construction 100 (18%), future 61.8 (15%)] -> F 25.7, rank 12 [market 10.2 (70%), future 61.8 (30%)]
  roster 8: C+ 65.3, rank 1 [market 83.5 (31%), lineup 0 (29%), construction 100 (16%), future 99.3 (13%), trades 94.8 (11%)] -> A 89.6, rank 1 [market 83.5 (56%), future 99.3 (24%), trades 94.8 (20%)]
  roster 9: D- 42.5, rank 8 [market 46.3 (35%), lineup 0 (33%), construction 100 (18%), future 58.8 (15%)] -> D+ 50.1, rank 8 [market 46.3 (70%), future 58.8 (30%)]
  roster 10: F 32, rank 11 [market 29.7 (31%), lineup 0 (29%), construction 100 (16%), future 43 (13%), trades 12.8 (11%)] -> F 29.5, rank 11 [market 29.7 (56%), future 43 (24%), trades 12.8 (20%)]
  roster 11: D+ 52.2, rank 5 [market 54.3 (31%), lineup 0 (29%), construction 100 (16%), future 79.8 (13%), trades 81.7 (11%)] -> C+ 65.9, rank 5 [market 54.3 (56%), future 79.8 (24%), trades 81.7 (20%)]
  roster 12: D 43.9, rank 7 [market 41 (31%), lineup 0 (29%), construction 100 (16%), future 40 (13%), trades 92.5 (11%)] -> D+ 51.1, rank 7 [market 41 (56%), future 40 (24%), trades 92.5 (20%)]

Draft 1312182987567149056 (dynasty-ppr-tep-sflex, 12 teams)
  roster 1: F 34.5, rank 11 [market 20.8 (31%), lineup 0 (29%), construction 100 (16%), future 75.3 (13%), trades 21.8 (11%)] -> F 34.1, rank 11 [market 20.8 (56%), future 75.3 (24%), trades 21.8 (20%)]
  roster 2: D+ 51.5, rank 4 [lineup 0 (42%), construction 100 (23%), future 82.8 (19%), trades 79.8 (16%)] -> B+ 81.4, rank 3 [future 82.8 (55%), trades 79.8 (46%)]
  roster 3: D 47.5, rank 6 [market 97.8 (31%), lineup 0 (29%), construction 100 (16%), future 0 (13%), trades 13.5 (11%)] -> C- 57.5, rank 7 [market 97.8 (56%), future 0 (24%), trades 13.5 (20%)]
  roster 4: D 45.5, rank 8 [market 51.2 (35%), lineup 0 (33%), construction 100 (18%), future 67 (15%)] -> C- 55.9, rank 8 [market 51.2 (70%), future 67 (30%)]
  roster 5: C- 53.8, rank 3 [market 69.7 (31%), lineup 0 (29%), construction 100 (16%), future 60.3 (13%), trades 76.8 (11%)] -> B- 68.9, rank 5 [market 69.7 (56%), future 60.3 (24%), trades 76.8 (20%)]
  roster 6: D 46, rank 7 [lineup 0 (50%), construction 100 (27%), future 82.8 (23%)] -> B+ 82.8, rank 2 [future 82.8 (100%)]
  roster 7: D 43.9, rank 9 [market 47.6 (31%), lineup 0 (29%), construction 100 (16%), future 64.8 (13%), trades 44 (11%)] -> D+ 51, rank 9 [market 47.6 (56%), future 64.8 (24%), trades 44 (20%)]
  roster 8: D- 39.8, rank 10 [market 20.9 (31%), lineup 0 (29%), construction 100 (16%), future 57.3 (13%), trades 91 (11%)] -> D 43.7, rank 10 [market 20.9 (56%), future 57.3 (24%), trades 91 (20%)]
  roster 9: D 47.8, rank 5 [market 61.8 (31%), lineup 0 (29%), construction 100 (16%), future 69.3 (13%), trades 34.3 (11%)] -> C 58.1, rank 6 [market 61.8 (56%), future 69.3 (24%), trades 34.3 (20%)]
  roster 10: F 33.3, rank 12 [market 32.3 (31%), lineup 0 (29%), construction 100 (16%), future 55.8 (13%), trades 2.3 (11%)] -> F 31.9, rank 12 [market 32.3 (56%), future 55.8 (24%), trades 2.3 (20%)]
  roster 11: C 58.8, rank 1 [market 87.4 (31%), lineup 0 (29%), construction 100 (16%), future 73 (13%), trades 56.4 (11%)] -> B 77.7, rank 4 [market 87.4 (56%), future 73 (24%), trades 56.4 (20%)]
  roster 12: C- 53.9, rank 2 [lineup 0 (42%), construction 100 (23%), future 82.8 (19%), trades 94.8 (16%)] -> A 88.3, rank 1 [future 82.8 (55%), trades 94.8 (46%)]

Draft 1312224160889450496 (dynasty-ppr-tep-sflex, 12 teams)
  roster 1: D- 40.3, rank 10 [lineup 0 (42%), construction 100 (23%), future 88.8 (19%), trades 3 (16%)] -> D+ 49.8, rank 9 [future 88.8 (55%), trades 3 (46%)]
  roster 2: D 45.4, rank 7 [market 75.3 (31%), lineup 0 (29%), construction 100 (16%), future 25.8 (13%), trades 26.3 (11%)] -> C- 53.6, rank 8 [market 75.3 (56%), future 25.8 (24%), trades 26.3 (20%)]
  roster 3: D 46.2, rank 6 [market 44.2 (35%), lineup 0 (33%), construction 100 (18%), future 88 (15%)] -> C- 57.3, rank 6 [market 44.2 (70%), future 88 (30%)]
  roster 4: D 47.4, rank 5 [market 50.7 (35%), lineup 0 (33%), construction 100 (18%), future 81.3 (15%)] -> C 59.9, rank 4 [market 50.7 (70%), future 81.3 (30%)]
  roster 5: C- 57.8, rank 2 [market 69.5 (31%), lineup 0 (29%), construction 100 (16%), future 82.8 (13%), trades 85.8 (11%)] -> B 76, rank 2 [market 69.5 (56%), future 82.8 (24%), trades 85.8 (20%)]
  roster 6: D+ 48.7, rank 4 [market 50.7 (31%), lineup 0 (29%), construction 100 (16%), future 56.5 (13%), trades 88 (11%)] -> C 59.6, rank 5 [market 50.7 (56%), future 56.5 (24%), trades 88 (20%)]
  roster 7: F 34.8, rank 12 [market 29.5 (31%), lineup 0 (29%), construction 100 (16%), future 65.5 (13%), trades 12 (11%)] -> F 34.6, rank 12 [market 29.5 (56%), future 65.5 (24%), trades 12 (20%)]
  roster 8: D- 38.2, rank 11 [market 14.3 (31%), lineup 0 (29%), construction 100 (16%), future 64 (13%), trades 87.3 (11%)] -> D- 40.8, rank 11 [market 14.3 (56%), future 64 (24%), trades 87.3 (20%)]
  roster 9: D- 41.8, rank 9 [market 47.9 (31%), lineup 0 (29%), construction 100 (16%), future 42.3 (13%), trades 50.8 (11%)] -> D 47.1, rank 10 [market 47.9 (56%), future 42.3 (24%), trades 50.8 (20%)]
  roster 10: C 59.8, rank 1 [market 99.3 (35%), lineup 0 (33%), construction 100 (18%), future 50.5 (15%)] -> A- 84.7, rank 1 [market 99.3 (70%), future 50.5 (30%)]
  roster 11: D 44.8, rank 8 [market 42.3 (35%), lineup 0 (33%), construction 100 (18%), future 83.5 (15%)] -> C- 54.7, rank 7 [market 42.3 (70%), future 83.5 (30%)]
  roster 12: D+ 50.5, rank 3 [market 66.7 (31%), lineup 0 (29%), construction 100 (16%), future 48.3 (13%), trades 70 (11%)] -> C 62.9, rank 3 [market 66.7 (56%), future 48.3 (24%), trades 70 (20%)]

Draft 1312228772392505344 (dynasty-ppr-tep-sflex, 12 teams)
  roster 1: D- 41.1, rank 10 [lineup 0 (42%), construction 100 (23%), future 86.5 (19%), trades 10.5 (16%)] -> D+ 51.9, rank 9 [future 86.5 (55%), trades 10.5 (46%)]
  roster 2: C- 55.4, rank 1 [market 73.4 (31%), lineup 0 (29%), construction 100 (16%), future 59.5 (13%), trades 82 (11%)] -> B- 71.8, rank 1 [market 73.4 (56%), future 59.5 (24%), trades 82 (20%)]
  roster 3: D- 42.9, rank 9 [lineup 0 (42%), construction 100 (23%), future 86.5 (19%), trades 21.9 (16%)] -> C- 57.1, rank 6 [future 86.5 (55%), trades 21.9 (46%)]
  roster 4: F 36.4, rank 12 [market 35.4 (31%), lineup 0 (29%), construction 100 (16%), future 70.8 (13%), trades 3.8 (11%)] -> F 37.6, rank 12 [market 35.4 (56%), future 70.8 (24%), trades 3.8 (20%)]
  roster 5: D 45, rank 6 [market 74.3 (31%), lineup 0 (29%), construction 100 (16%), future 24.3 (13%), trades 27.2 (11%)] -> D+ 52.9, rank 8 [market 74.3 (56%), future 24.3 (24%), trades 27.2 (20%)]
  roster 6: D+ 50, rank 4 [market 42.9 (31%), lineup 0 (29%), construction 100 (16%), future 77.5 (13%), trades 97 (11%)] -> C 62, rank 4 [market 42.9 (56%), future 77.5 (24%), trades 97 (20%)]
  roster 7: D+ 50.9, rank 3 [market 68.7 (31%), lineup 0 (29%), construction 100 (16%), future 67 (13%), trades 45.1 (11%)] -> C+ 63.6, rank 3 [market 68.7 (56%), future 67 (24%), trades 45.1 (20%)]
  roster 8: D 45, rank 7 [market 36.4 (31%), lineup 0 (29%), construction 100 (16%), future 78.3 (13%), trades 69.3 (11%)] -> C- 53, rank 7 [market 36.4 (56%), future 78.3 (24%), trades 69.3 (20%)]
  roster 9: F 36.9, rank 11 [market 23.8 (31%), lineup 0 (29%), construction 100 (16%), future 48.3 (13%), trades 67 (11%)] -> D- 38.3, rank 11 [market 23.8 (56%), future 48.3 (24%), trades 67 (20%)]
  roster 10: D+ 48.5, rank 5 [market 40.2 (31%), lineup 0 (29%), construction 100 (16%), future 78.3 (13%), trades 89.5 (11%)] -> C 59.2, rank 5 [market 40.2 (56%), future 78.3 (24%), trades 89.5 (20%)]
  roster 11: D 44.1, rank 8 [market 26.8 (31%), lineup 0 (29%), construction 100 (16%), future 79.8 (13%), trades 86.5 (11%)] -> D+ 51.5, rank 10 [market 26.8 (56%), future 79.8 (24%), trades 86.5 (20%)]
  roster 12: D+ 51.6, rank 2 [market 99.3 (31%), lineup 0 (29%), construction 100 (16%), future 25.9 (13%), trades 15 (11%)] -> C+ 64.8, rank 2 [market 99.3 (56%), future 25.9 (24%), trades 15 (20%)]

Draft 1319953644346429440 (dynasty-ppr-tep-sflex, 10 teams)
  roster 1: C- 55.3, rank 5 [market 88 (35%), lineup 0 (33%), construction 100 (18%), future 46.8 (15%)] -> B 75.6, rank 5 [market 88 (70%), future 46.8 (30%)]
  roster 2: D- 41.6, rank 7 [market 44.2 (35%), lineup 0 (33%), construction 100 (18%), future 57.3 (15%)] -> D+ 48.1, rank 7 [market 44.2 (70%), future 57.3 (30%)]
  roster 3: F 37.5, rank 8 [market 41.6 (35%), lineup 0 (33%), construction 100 (18%), future 36.3 (15%)] -> D- 40, rank 8 [market 41.6 (70%), future 36.3 (30%)]
  roster 4: C 59.1, rank 1 [market 93.3 (35%), lineup 0 (33%), construction 100 (18%), future 59.5 (15%)] -> A- 83.2, rank 1 [market 93.3 (70%), future 59.5 (30%)]
  roster 5: F 37.2, rank 9 [market 16.3 (35%), lineup 0 (33%), construction 100 (18%), future 93.3 (15%)] -> D- 39.4, rank 9 [market 16.3 (70%), future 93.3 (30%)]
  roster 6: C 58.4, rank 2 [market 82 (35%), lineup 0 (33%), construction 100 (18%), future 81.3 (15%)] -> B+ 81.8, rank 2 [market 82 (70%), future 81.3 (30%)]
  roster 7: F 30.6, rank 10 [market 25 (35%), lineup 0 (33%), construction 100 (18%), future 28.8 (15%)] -> F 26.1, rank 10 [market 25 (70%), future 28.8 (30%)]
  roster 8: C- 56.1, rank 3 [market 71.2 (35%), lineup 0 (33%), construction 100 (18%), future 91 (15%)] -> B 77.1, rank 3 [market 71.2 (70%), future 91 (30%)]
  roster 9: D+ 49.1, rank 6 [market 70.3 (35%), lineup 0 (33%), construction 100 (18%), future 46.8 (15%)] -> C+ 63.2, rank 6 [market 70.3 (70%), future 46.8 (30%)]
  roster 10: C- 55.9, rank 4 [market 72.9 (35%), lineup 0 (33%), construction 100 (18%), future 85.8 (15%)] -> B 76.8, rank 4 [market 72.9 (70%), future 85.8 (30%)]

Draft 1376935803103506432 (dynasty-ppr-tep-sflex, 12 teams)
  roster 1: D+ 50.8, rank 5 [market 67.8 (31%), lineup 0 (29%), construction 100 (16%), future 36.1 (13%), trades 84.3 (11%)] -> C+ 63.5, rank 5 [market 67.8 (56%), future 36.1 (24%), trades 84.3 (20%)]
  roster 2: D 45.3, rank 8 [market 47.5 (31%), lineup 0 (29%), construction 100 (16%), future 51.6 (13%), trades 73 (11%)] -> C- 53.6, rank 8 [market 47.5 (56%), future 51.6 (24%), trades 73 (20%)]
  roster 3: C- 56.9, rank 2 [market 88.8 (31%), lineup 0 (29%), construction 100 (16%), future 48.9 (13%), trades 64.5 (11%)] -> B 74.4, rank 2 [market 88.8 (56%), future 48.9 (24%), trades 64.5 (20%)]
  roster 4: D+ 49.5, rank 6 [market 73 (31%), lineup 0 (29%), construction 100 (16%), future 37.1 (13%), trades 56.4 (11%)] -> C 61.1, rank 6 [market 73 (56%), future 37.1 (24%), trades 56.4 (20%)]
  roster 5: F 32.6, rank 12 [market 40.8 (31%), lineup 0 (29%), construction 100 (16%), future 22.1 (13%), trades 12 (11%)] -> F 30.6, rank 12 [market 40.8 (56%), future 22.1 (24%), trades 12 (20%)]
  roster 6: D+ 52.3, rank 3 [market 52 (31%), lineup 0 (29%), construction 100 (16%), future 71.6 (13%), trades 99.3 (11%)] -> C+ 66.2, rank 3 [market 52 (56%), future 71.6 (24%), trades 99.3 (20%)]
  roster 7: F 35.7, rank 10 [market 53.5 (31%), lineup 0 (29%), construction 100 (16%), future 20.1 (13%), trades 6.8 (11%)] -> F 36.1, rank 10 [market 53.5 (56%), future 20.1 (24%), trades 6.8 (20%)]
  roster 8: F 33.5, rank 11 [market 29.7 (31%), lineup 0 (29%), construction 100 (16%), future 51.6 (13%), trades 16.5 (11%)] -> F 32.3, rank 11 [market 29.7 (56%), future 51.6 (24%), trades 16.5 (20%)]
  roster 9: C 59.8, rank 1 [market 77.5 (31%), lineup 0 (29%), construction 100 (16%), future 87.1 (13%), trades 76.8 (11%)] -> B+ 79.7, rank 1 [market 77.5 (56%), future 87.1 (24%), trades 76.8 (20%)]
  roster 10: F 37.9, rank 9 [market 41.5 (31%), lineup 0 (29%), construction 100 (16%), future 30.6 (13%), trades 48 (11%)] -> D- 40.2, rank 9 [market 41.5 (56%), future 30.6 (24%), trades 48 (20%)]
  roster 11: D+ 49.4, rank 7 [market 52.8 (31%), lineup 0 (29%), construction 100 (16%), future 99.3 (13%), trades 37.7 (11%)] -> C 60.9, rank 7 [market 52.8 (56%), future 99.3 (24%), trades 37.7 (20%)]
  roster 12: D+ 51.9, rank 4 [market 99.3 (31%), lineup 0 (29%), construction 100 (16%), future 24.8 (13%), trades 18.8 (11%)] -> C+ 65.3, rank 4 [market 99.3 (56%), future 24.8 (24%), trades 18.8 (20%)]

Draft 1377087752381685760 (dynasty-ppr-tep-sflex, 12 teams)
  roster 1: C+ 67.8, rank 1 [market 93.3 (31%), lineup 0 (29%), construction 100 (16%), future 97.8 (13%), trades 91.8 (11%)] -> A+ 94.1, rank 1 [market 93.3 (56%), future 97.8 (24%), trades 91.8 (20%)]
  roster 2: F 32.3, rank 11 [market 29.9 (31%), lineup 0 (29%), construction 100 (16%), future 41 (13%), trades 18 (11%)] -> F 30.2, rank 11 [market 29.9 (56%), future 41 (24%), trades 18 (20%)]
  roster 3: D+ 50.4, rank 6 [market 86.5 (31%), lineup 0 (29%), construction 100 (16%), future 25.5 (13%), trades 40.5 (11%)] -> C 62.7, rank 6 [market 86.5 (56%), future 25.5 (24%), trades 40.5 (20%)]
  roster 4: D+ 50.6, rank 5 [market 49.8 (31%), lineup 0 (29%), construction 100 (16%), future 68.6 (13%), trades 93.3 (11%)] -> C+ 63, rank 5 [market 49.8 (56%), future 68.6 (24%), trades 93.3 (20%)]
  roster 5: D- 40.5, rank 9 [market 61 (31%), lineup 0 (29%), construction 100 (16%), future 9.8 (13%), trades 42 (11%)] -> D 44.9, rank 9 [market 61 (56%), future 9.8 (24%), trades 42 (20%)]
  roster 6: F 29.7, rank 12 [market 21 (31%), lineup 0 (29%), construction 100 (16%), future 50.3 (13%), trades 7.5 (11%)] -> F 25.3, rank 12 [market 21 (56%), future 50.3 (24%), trades 7.5 (20%)]
  roster 7: D- 39.8, rank 10 [market 58 (35%), lineup 0 (33%), construction 100 (18%), future 13.2 (15%)] -> D 44.6, rank 10 [market 58 (70%), future 13.2 (30%)]
  roster 8: D- 42.4, rank 7 [market 67.8 (31%), lineup 0 (29%), construction 100 (16%), future 36.8 (13%), trades 7.5 (11%)] -> D+ 48.3, rank 7 [market 67.8 (56%), future 36.8 (24%), trades 7.5 (20%)]
  roster 9: D- 42.1, rank 8 [market 68.5 (31%), lineup 0 (29%), construction 100 (16%), future 16.7 (13%), trades 27 (11%)] -> D 47.8, rank 8 [market 68.5 (56%), future 16.7 (24%), trades 27 (20%)]
  roster 10: C- 57.4, rank 2 [market 84.3 (35%), lineup 0 (33%), construction 100 (18%), future 69.6 (15%)] -> B+ 79.9, rank 2 [market 84.3 (70%), future 69.6 (30%)]
  roster 11: C- 56.9, rank 3 [market 61.8 (31%), lineup 0 (29%), construction 100 (16%), future 96.3 (13%), trades 83.5 (11%)] -> B 74.4, rank 3 [market 61.8 (56%), future 96.3 (24%), trades 83.5 (20%)]
  roster 12: D+ 51.2, rank 4 [market 85 (35%), lineup 0 (33%), construction 100 (18%), future 26.5 (15%)] -> C+ 67.4, rank 4 [market 85 (70%), future 26.5 (30%)]

Draft 1395790134355443712 (redraft-ppr-std, 10 teams)
  roster 1: D- 39.1, rank 5 [market 62.5 (26%), lineup 0 (51%), construction 100 (23%)] -> C 62.5, rank 5 [market 62.5 (100%)]
  roster 2: D 44.9, rank 2 [market 85 (26%), lineup 0 (51%), construction 100 (23%)] -> A- 85, rank 2 [market 85 (100%)]
  roster 3: D- 40.1, rank 3 [market 66.3 (26%), lineup 0 (51%), construction 100 (23%)] -> C+ 66.3, rank 3 [market 66.3 (100%)]
  roster 4: F 34.7, rank 8 [market 45.3 (26%), lineup 0 (51%), construction 100 (23%)] -> D 45.3, rank 8 [market 45.3 (100%)]
  roster 5: D- 39.9, rank 4 [market 65.5 (26%), lineup 0 (51%), construction 100 (23%)] -> C+ 65.5, rank 4 [market 65.5 (100%)]
  roster 6: F 35.3, rank 7 [market 47.5 (26%), lineup 0 (51%), construction 100 (23%)] -> D 47.5, rank 7 [market 47.5 (100%)]
  roster 7: F 34.5, rank 9 [market 44.5 (26%), lineup 0 (51%), construction 100 (23%)] -> D 44.5, rank 9 [market 44.5 (100%)]
  roster 8: D+ 48.5, rank 1 [market 99.3 (26%), lineup 0 (51%), construction 100 (23%)] -> A+ 99.3, rank 1 [market 99.3 (100%)]
  roster 9: F 31.4, rank 10 [market 32.5 (26%), lineup 0 (51%), construction 100 (23%)] -> F 32.5, rank 10 [market 32.5 (100%)]
  roster 10: F 36.6, rank 6 [market 52.8 (26%), lineup 0 (51%), construction 100 (23%)] -> D+ 52.8, rank 6 [market 52.8 (100%)]

Draft 1401337308023656448 (redraft-ppr-tep, 16 teams)
  roster 1: F 34.5, rank 12 [market 44.5 (26%), lineup 0 (51%), construction 100 (23%)] -> D 44.5, rank 12 [market 44.5 (100%)]
  roster 2: D 46, rank 4 [market 89.5 (26%), lineup 0 (51%), construction 100 (23%)] -> A 89.5, rank 4 [market 89.5 (100%)]
  roster 3: F 32.4, rank 14 [market 36.3 (26%), lineup 0 (51%), construction 100 (23%)] -> F 36.3, rank 14 [market 36.3 (100%)]
  roster 4: F 33.9, rank 13 [market 42.3 (26%), lineup 0 (51%), construction 100 (23%)] -> D- 42.3, rank 13 [market 42.3 (100%)]
  roster 5: F 34.7, rank 11 [market 45.3 (26%), lineup 0 (51%), construction 100 (23%)] -> D 45.3, rank 11 [market 45.3 (100%)]
  roster 6: F 36.4, rank 10 [market 52 (26%), lineup 0 (51%), construction 100 (23%)] -> D+ 52, rank 10 [market 52 (100%)]
  roster 7: D 45.1, rank 5 [market 85.8 (26%), lineup 0 (51%), construction 100 (23%)] -> A- 85.8, rank 5 [market 85.8 (100%)]
  roster 8: D 47, rank 3 [market 93.3 (26%), lineup 0 (51%), construction 100 (23%)] -> A+ 93.3, rank 3 [market 93.3 (100%)]
  roster 9: F 36.8, rank 9 [market 53.5 (26%), lineup 0 (51%), construction 100 (23%)] -> C- 53.5, rank 9 [market 53.5 (100%)]
  roster 10: D 47.8, rank 1 [market 96.3 (26%), lineup 0 (51%), construction 100 (23%)] -> A+ 96.3, rank 1 [market 96.3 (100%)]
  roster 11: D- 40.3, rank 6 [market 67 (26%), lineup 0 (51%), construction 100 (23%)] -> C+ 67, rank 6 [market 67 (100%)]
  roster 12: F 30.5, rank 16 [market 28.8 (26%), lineup 0 (51%), construction 100 (23%)] -> F 28.8, rank 16 [market 28.8 (100%)]
  roster 13: D 47.2, rank 2 [market 94 (26%), lineup 0 (51%), construction 100 (23%)] -> A+ 94, rank 2 [market 94 (100%)]
  roster 14: D- 38.7, rank 8 [market 61 (26%), lineup 0 (51%), construction 100 (23%)] -> C 61, rank 8 [market 61 (100%)]
  roster 15: D- 40.1, rank 7 [market 66.3 (26%), lineup 0 (51%), construction 100 (23%)] -> C+ 66.3, rank 7 [market 66.3 (100%)]
  roster 16: F 32.2, rank 15 [market 35.5 (26%), lineup 0 (51%), construction 100 (23%)] -> F 35.5, rank 15 [market 35.5 (100%)]

Draft 1401421477365944320 (redraft-ppr-std, 8 teams)
  roster 1: D 44.7, rank 3 [market 84.3 (26%), lineup 0 (51%), construction 100 (23%)] -> A- 84.3, rank 3 [market 84.3 (100%)]
  roster 2: F 33.9, rank 6 [market 42.3 (26%), lineup 0 (51%), construction 100 (23%)] -> D- 42.3, rank 6 [market 42.3 (100%)]
  roster 3: D 46, rank 1 [market 89.5 (26%), lineup 0 (51%), construction 100 (23%)] -> A 89.5, rank 1 [market 89.5 (100%)]
  roster 4: D- 40.3, rank 5 [market 67 (26%), lineup 0 (51%), construction 100 (23%)] -> C+ 67, rank 5 [market 67 (100%)]
  roster 5: F 33.2, rank 7 [market 39.3 (26%), lineup 0 (51%), construction 100 (23%)] -> D- 39.3, rank 7 [market 39.3 (100%)]
  roster 6: D- 42.2, rank 4 [market 74.5 (26%), lineup 0 (51%), construction 100 (23%)] -> B 74.5, rank 4 [market 74.5 (100%)]
  roster 7: F 28.3, rank 8 [market 20.4 (26%), lineup 0 (51%), construction 100 (23%)] -> F 20.4, rank 8 [market 20.4 (100%)]
  roster 8: D 45.1, rank 2 [market 85.8 (26%), lineup 0 (51%), construction 100 (23%)] -> A- 85.8, rank 2 [market 85.8 (100%)]

Draft 1402508519176953856 (redraft-ppr-std, 20 teams)
  roster 1: D- 39.7, rank 7 [market 64.8 (26%), lineup 0 (51%), construction 100 (23%)] -> C+ 64.8, rank 7 [market 64.8 (100%)]
  roster 2: D- 39.5, rank 8 [market 64 (26%), lineup 0 (51%), construction 100 (23%)] -> C+ 64, rank 8 [market 64 (100%)]
  roster 3: F 31.6, rank 19 [market 33.3 (26%), lineup 0 (51%), construction 100 (23%)] -> F 33.3, rank 19 [market 33.3 (100%)]
  roster 4: D- 38.3, rank 13 [market 59.5 (26%), lineup 0 (51%), construction 100 (23%)] -> C 59.5, rank 13 [market 59.5 (100%)]
  roster 5: D 46.6, rank 1 [market 91.8 (26%), lineup 0 (51%), construction 100 (23%)] -> A 91.8, rank 1 [market 91.8 (100%)]
  roster 6: F 33.2, rank 18 [market 39.3 (26%), lineup 0 (51%), construction 100 (23%)] -> D- 39.3, rank 18 [market 39.3 (100%)]
  roster 7: D 46.2, rank 2 [market 90.3 (26%), lineup 0 (51%), construction 100 (23%)] -> A 90.3, rank 2 [market 90.3 (100%)]
  roster 8: D 46, rank 5 [market 89.5 (26%), lineup 0 (51%), construction 100 (23%)] -> A 89.5, rank 5 [market 89.5 (100%)]
  roster 9: F 36.2, rank 15 [market 51.3 (26%), lineup 0 (51%), construction 100 (23%)] -> D+ 51.3, rank 15 [market 51.3 (100%)]
  roster 10: F 29.5, rank 20 [market 25 (26%), lineup 0 (51%), construction 100 (23%)] -> F 25, rank 20 [market 25 (100%)]
  roster 11: D- 39.5, rank 9 [market 64 (26%), lineup 0 (51%), construction 100 (23%)] -> C+ 64, rank 9 [market 64 (100%)]
  roster 12: F 37.6, rank 14 [market 56.5 (26%), lineup 0 (51%), construction 100 (23%)] -> C- 56.5, rank 14 [market 56.5 (100%)]
  roster 13: F 35.3, rank 17 [market 47.5 (26%), lineup 0 (51%), construction 100 (23%)] -> D 47.5, rank 17 [market 47.5 (100%)]
  roster 14: D- 39.1, rank 11 [market 62.5 (26%), lineup 0 (51%), construction 100 (23%)] -> C 62.5, rank 11 [market 62.5 (100%)]
  roster 15: D 46.2, rank 3 [market 90.3 (26%), lineup 0 (51%), construction 100 (23%)] -> A 90.3, rank 3 [market 90.3 (100%)]
  roster 16: D- 39.3, rank 10 [market 63.3 (26%), lineup 0 (51%), construction 100 (23%)] -> C+ 63.3, rank 10 [market 63.3 (100%)]
  roster 17: D 46.2, rank 4 [market 90.3 (26%), lineup 0 (51%), construction 100 (23%)] -> A 90.3, rank 4 [market 90.3 (100%)]
  roster 18: D- 38.7, rank 12 [market 61 (26%), lineup 0 (51%), construction 100 (23%)] -> C 61, rank 12 [market 61 (100%)]
  roster 19: D 44.9, rank 6 [market 85 (26%), lineup 0 (51%), construction 100 (23%)] -> A- 85, rank 6 [market 85 (100%)]
  roster 20: F 36, rank 16 [market 50.5 (26%), lineup 0 (51%), construction 100 (23%)] -> D+ 50.5, rank 16 [market 50.5 (100%)]