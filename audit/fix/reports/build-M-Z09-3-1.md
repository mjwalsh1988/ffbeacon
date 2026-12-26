Batch M-Z09-3-1: issues 137, 136, 243, 297, 296, 298, 64, 65

#137 Keepers listed ahead of their turn: NO CODE CHANGE, behavior not observed
Checked (SELECT only, plus public Sleeper GET requests):
- The room cache has no keeper pick (is_keeper) in any of 107 rooms. No unfinished
  room has a gap in pick numbers.
- draft_selections has 51 drafts with 1,257 keeper picks, all complete. In finished
  drafts keepers hold ordinary pick numbers, late ones (182 on, 145 on) or early ones
  (3, 4, 5, 7). A finished draft cannot show whether they were listed early.
- Six drafts in keeper leagues stored as pre_draft were read from Sleeper: three are
  now complete, three are still pre_draft with 0 picks.
So no keeper draft in progress exists to look at. Per the owner note, nothing changed.
The verifier's small step (lock only on Sleeper's own complete status) is already in
the code: lib/on-the-clock/draft-snapshot.ts, "Only the status a sync stored counts"
(from 78ac98fd), tested in draft-snapshot-finalize.test.ts.
Open: the owner can settle this in draft season with a link to a keeper draft that
has keepers set and has not reached them.

#136 Perfect construction score with nothing projected: BUILT
lib/on-the-clock/draft-grade.ts. A team with no projected player, or no filled
starter in the weeks left, gets no construction score and is reweighted.
New visitor sentences:
- "No drafted player has a projection, so construction was not scored."
- "There are no projected starters in the weeks left, so construction was not scored."
No version bump: the stored grade shape is unchanged, live grades are not cached, and
locked snapshots keep their grade.
Test: draft-grade-spread.test.ts.

#243 First opener chooses the saved format: BUILT
lib/on-the-clock/draft-snapshot.ts. Format and league name come from the stored
league (or the Sleeper league just fetched). The browser's format, label and name are
accepted and ignored. The route keeps its parameters; only its comment changed.
Checked: 50 stored snapshots, 0 with an unknown format slug.
Test: draft-snapshot-finalize.test.ts.

#297 Locking on a failed read: BUILT (part already fixed)
Already fixed: draft cache row, league lookup and format list errors.
Built: history-lookup.ts throws SnapshotReadError (new snapshot-read-error.ts) for
failed format, pick value, format list, value probe and ADP date reads;
draft-snapshot.ts returns "error" and saves nothing.
Left on purpose (documented choice): a value row or ADP row lookup that throws still
locks with current values or without ADP.
Tests: history-lookup-errors.test.ts, draft-snapshot-finalize.test.ts.

#296 Failed NFL state: PARTLY ALREADY FIXED, PARTLY BUILT, one part held
Already fixed: pulse-service.ts cachedNflState stores only a real answer.
Built: an unknown week now throws NflWeekUnknownError, so the pulse route says
"Projections are unavailable right now." and not "That draft has not been synced yet."
HELD for the owner: refusing to lock a finished draft while the week is unknown. The
verifier says this reverses a documented choice and needs the owner's agreement. Today
such a draft still locks without projections, for good.
Test: pulse-service-nfl-state.test.ts.

#298 Database error reads as switched off: BUILT
The tool page, the eight On The Clock routes with a settings read (draft, sync,
snapshot, board, leagues, player-brief, transactions, pulse) and the trade action use
readOnTheClockSettings. Routes answer 500, not 503. settings.ts unchanged.
New files: lib/on-the-clock/load-failed-message.ts,
app/tools/on-the-clock/load-failed-notice.tsx.
New visitor sentences:
- "We could not load On The Clock. Try again in a moment."
- "We could not load On The Clock." (page heading)
- "This is a problem on our side. Reload the page in a moment."
Tests: sync route.test.ts, page.test.tsx; route test mocks updated.

#64 Sync failures record nothing: BUILT
lib/on-the-clock/sleeper-sync.ts logs "[on-the-clock/sync] <what> failed for draft
<id>" for claim, budget, lock release, unanswered Sleeper draft and the main catch.
Test: sleeper-sync-ledger.test.ts.

#65 Picks missed by the permanent record: BUILT
sleeper-sync.ts sends the whole pick list to draft_selections on the first sync that
sees the draft complete. Pick timing stays on new picks only. Comments corrected.
Limits: if that one write fails it is not retried, and drafts already stored as
complete are not refilled.
Seen in data: two rooms' ledger rows had gaps of 19 and 26 picks, stored while paused,
where the finished drafts have the picks.
Test: sleeper-sync-ledger.test.ts.

DATABASE STEP: none. DASHBOARD STEP: none.

Checks
- vitest lib/on-the-clock, app/api/on-the-clock, app/tools/on-the-clock: 74 files,
  843 tests passed; snapshot route test rerun after the comment edit, passed.
- eslint on those folders: clean.
- tsc: no error in this batch's files. Errors seen belong to other builders:
  app/tools/who-should-i-start/page.tsx (first run),
  lib/calculate-projection-accuracy.test.ts (last run).
- Not checked in a browser or with a screen reader. No review agents run.

Noticed, not fixed
- draft-grade.ts lineup component: with projected players and no week left, every team
  gets a lineup score of 0.
- A finished stored draft has pick_no 169 in a 12 by 14 draft with 167 missing, so
  pick numbers are not always 1..N. sleeper-sync.ts still says they are, and
  draft-derive.ts calls a live room complete at the last pick number.
- snapshot, leagues, transactions and player-brief routes still answer some transient
  database errors with 503. Their messages are right and the sync loop does not read
  them.

Review fixes (review-M-Z09-3-1.md)
These replace what the sections above say where they differ.

1 (High, #136). draft-grade.ts also leaves out the lineup score when a team has no
filled starter in the weeks left, and names no weakest spot. A whole league with no
week left is tested: it grades on what was measured. New visitor sentences:
- "No drafted player has a projection, so the lineup was not scored."
- "There are no projected starters in the weeks left, so the lineup was not scored."

#296 (orchestrator decision). An unknown NFL week no longer locks a finished draft.
draft-snapshot.ts returns "error", saves nothing and the next open tries again. Other
projection failures still lock with an empty pulse. New file
lib/on-the-clock/nfl-week-unknown-error.ts. The room shows its existing sentence:
- "We could not lock the final results yet, so these are current values. Reload later
  to lock them."

2. The unanswered first Sleeper draft lookup is now logged.
3. A failed draft_selections write is logged with the draft id, and the completion send
is tried once more.
4. load-failed-notice.tsx has a "Try again" button (router.refresh, so the address is
kept). Focus stays on it while it fails and moves to the page heading when it works.
New or changed visitor sentences:
- "This is a problem on our side." (replaces "This is a problem on our side. Reload the
  page in a moment.")
- "Try again"
- "Trying again."
- "On The Clock still did not load. Try again in a moment."
New test: load-failed-notice.test.tsx.
5. pulse-service.ts adds the pick count to the Draft Pulse cache version. One recompute
per open draft after the deploy.
6. Test added: the stored league is used ahead of the one just fetched.

DATABASE STEP (owner decision, nothing written)
11 rows in on_the_clock_draft_snapshots hold wrong grades: no week was left, every
team has a lineup score of 0 and a construction score of 100, and the reviews say
"Projects 0.0 points a week". By sleeper_draft_id (saved date):
1401337308023656448 (Dec 21 UTC, 16 teams), 1319953644346429440 (Dec 22, 10),
1376935803103506432 (Dec 22, 12), 1377087752381685760 (Dec 22, 12),
1395790134355443712 (Dec 22, 10), 1401421477365944320 (Dec 22, 8),
1312182987567149056 (Dec 22, 12), 1312228772392505344 (Dec 23, 12),
1402508519176953856 (Dec 24, 20), 1312224160889450496 (Dec 24, 12),
1312157867129733120 (Dec 24, 12).
One-time repair, after the deploy: a script that runs computeDraftGrades again on each
row's own stored board, draft, transactions and pulse, and writes only the grades
column. It uses today's grade settings, so compare those with the settings in force
when saved. Record the 11 old grades values first. Deleting the rows instead would
rebuild them on the next visit from a fresh read, which can change more than grades.
If nothing is done, those 11 drafts keep the wrong letters.

Checks: 75 files, 851 tests passed. eslint and tsc clean. Not checked in a browser or
with a screen reader.

Second review fixes (review-M-Z09-3-1-second.md)
These replace what the sections above say where they differ.

1 (Medium). With nothing to project, the completion screen and the rosters view show
no 0.0, rank or status label, and the rosters view offers no Draft Pulse ordering.
The completion screen also drops the "Thinnest slot" tile. New visitor sentences:
- "No projection"
- "There is no weekly projection to score your lineup with."
2. When no team has a scored component there are no grades. Visitor sentences:
- "This draft could not be graded yet." (completion screen, replacing "Grades are not
  available for this draft.", and the grades tab for a finished draft, under "No
  grades yet.")
draft-intel.test.ts: the omission test now gives the other team one measured figure.
3. draft-snapshot.ts asks for the NFL week before the board reads and the trade walk.
Tests added: draft-complete.test.tsx, rosters-rankings.test.tsx (new),
draft-grade-spread.test.ts, draft-snapshot-finalize.test.ts.

DATABASE STEP (replaces the earlier one; owner decides; not run)
Run after the deploy. Pick rows by condition, since the old code can save more until
then (11 rows match today):
  select sleeper_draft_id from on_the_clock_draft_snapshots s
  where s.snapshot_version = 2
    and case when jsonb_typeof(s.pulse->'weeks') = 'array'
        then jsonb_array_length(s.pulse->'weeks') = 0 else false end
    and exists (select 1 from jsonb_array_elements(s.grades) g,
        jsonb_array_elements(g->'components') c where c->>'key' = 'lineup');
One-time script: save the old grades first; rerun computeDraftGrades on the row's own
stored inputs; check that the recomputed market, future and trades scores equal the
saved ones, and skip and report any row that differs; write only the grades column.
A repaired row no longer matches, so a second run changes nothing. Manager Pulse can
show the old score for up to 24 hours.

Checks: 76 files, 856 tests passed. eslint and tsc clean. Not checked in a browser or
with a screen reader.
