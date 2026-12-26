# Batch M-Z12-5-1 (Brief Desk)

Issues 79, 80, 163, 216, 78, 162. All six were still open in the code and are built.

## Commit dependency

bundle.ts and game-data.ts import getAvailableSourcesStrict from lib/source.ts.
That export is NOT in HEAD: it is part of another builder's uncommitted change.
lib/source.ts must be committed with or before this batch. This batch did not
edit it.

## #79 failed reads

- lib/brief-desk/bundle.ts: every unchecked read now throws (period editions and
  their articles, rolled off-season period, Relay count, Relay players and teams,
  team names, players, previous editions, source cadence). relay_players and
  relay_teams are also paged now. The source and format lists use the strict
  loaders. Brief desk settings are read strictly, so the run is never handed the
  seed instructions after a failed read. The routes already answer 500.
- lib/brief-desk/week-results.ts, game-data.ts, edition-write.ts (taken slugs):
  throw on a failed read.
- Season Pulse (shares loadGameLines): lib/season-pulse/data.ts loadWeekResults
  returns null on a failed line read. app/season/page.tsx and
  app/season/[week]/page.tsx show, under the heading "Week N results":
  "The week N results could not be loaded. Reload the page to try again."

## #80 missing game cards

- validate-draft.ts: in a regular or postseason week, each game block that was
  skipped adds a warning. The edition still goes to review.
  - "missing a game_cards block: the bundle has no week_games data (building the game data failed), so it was not required"
  - "missing a game_cards block: the bundle has no week_games data (there are no box scores or finished games to build it from), so it was not required"
  - The same two forms for week_awards and projection_report.
  - "the bench figures could not be read, so the week awards have no bench figures"
- bundle.ts logs the failure to beacon_brief_logs, names it in the new
  failed_datasets field (types.ts) and does not keep that bundle in the memo, so
  the next call builds it again. If the second build succeeds, the validator
  requires the cards and the run has to fetch the bundle again.

## #216 bench read

game-data.ts gives the bench read its own try/catch. A failure costs the bench
figure only, with the warning above. The optional database function was not
built (it needs the owner's agreement). No database change.

## #163 missed week shown as return week

datasets.ts: "out", "miss", "sidelined", "inactive", "won't play" tied directly
to a week number is no longer a return week. A return week stated beside it is
still read. With none, expected_return_week is null and earliest_return_week is
the week after. "Out until week 8" is unchanged. Those players now appear in the
injury block's existing "No timeline given" group, with the report's own words in
the table. Published editions keep their stored data.

## #78 Saved while the page keeps old words

New lib/brief-desk/edition-pair.ts, used by publish.ts and backfill.ts: draft
first, then article; the old draft is put back if the article write fails.
Errors shown on the review page:
- "Nothing was saved: <reason>"
- "The save failed part way (<reason>) and the old draft could not be put back (<reason>). Check the page and save again."

## #162 picked title undone

- publish.ts: approval stores the picked title and slug in draft_payload. An edit
  writes the article title only when the title was edited; otherwise the live
  title is copied into the draft (covers editions already approved).
- edition-review.tsx and the review page: the title box starts from the live
  article title and sends a title only when changed.

## Checks

- npx tsc --noEmit -p . : clean.
- eslint on lib/brief-desk, lib/season-pulse, app/season, the brief desk admin
  files: clean.
- vitest, default reporter: brief desk, season pulse, article cache and related
  folders passed (one new test of mine failed first, was wrong about which table
  is read, fixed and rerun: 10 of 10). Guard and naming tests 71 of 71.
- Not run: full suite, build, browser, screen reader. No review agents run.
- verify:idp-invariant not needed (no League Pulse loader or engine changed).

Tests added: failed-reads.test.ts, game-reads.test.ts, edit-edition.test.ts
(lib/brief-desk), lib/season-pulse/results-read.test.ts, new cases in
datasets.test.ts and validate-draft.test.ts, one prop in
edition-review.test.tsx.

No DATABASE STEP. No DASHBOARD STEP. Nothing published or sent.

## Noticed, not fixed

- loadFaabSettings and loadPowerPulseSettings fall back to defaults on a failed
  read, so a bundle can use default waiver thresholds.
- A failed Sleeper state read makes the bundle answer "not due".
- publish.ts and backfill.ts: loadEdition, loadPublishedEditionForWeek and the
  earlier-redo read treat a failed read as not found; rejectEdition and the
  revision snapshot do not check their writes.
- The admin review page and loadEditionForPreview do not check their reads.
- loadPublishedEdition renders plain copy if the draft read fails.
- "Doubtful for week 14" is still read as a return in week 14.

## Review fixes

All five medium and eight low findings from review-M-Z12-5-1.md are applied.

1. Missing data now needs a tick at Approve (and at the backfill "Apply to the
   live edition" confirm). The validator stores missing_data on the validation
   report (no migration, it is jsonb), approveEdition and applyBackfill refuse
   without it, and the ready email lists it. New lib/brief-desk/missing-data.ts.
   Heading "This edition is missing data (N)", box "Publish this edition with
   the data above missing.", error "Tick the box about the missing data before
   publishing." Server refusal: "This edition is missing data. <items> Nothing
   was published. Reload the page, then tick the box about missing data, or
   reject the draft." Email row and text line "Missing data".
   The items (also first in the warning list; they replace the four sentences
   quoted under #80 above):
   - "Game cards are missing: <why>."
   - "Week awards are missing: <why>."
   - "The projection report is missing: <why>."
     <why> is "building the game data failed", "a game that was played has no
     box score", "it was not built", "no games were found for this week" or "no
     projection was stored for this week".
   - "Games played with no box score, so they have no game card: AWY at HOM."
   - "Bench figures are missing from the week awards: they could not be read."
2. Parser: "didn't/did not play", "not expected to play", "ruled out of", "at
   least through", comma lists, curly apostrophes, "since week N" (no week),
   "after week N" (N + 1 at the earliest). A week at or before the edition's week
   counts only with return wording; "his back in week 5" is not return wording.
3. Unscored games are the scheduled games that kicked off before the period
   closed and have no box score, so bye teams and short playoff weeks do not
   count. A playoff week with no projections warns nothing.
4. New resolveSeasonClockStrict in lib/start-sit/clock.ts, used by the season
   pages only: a failed projection season or kickoff read (or no NFL week when
   there are no kickoffs) throws to the error page, never 404. Other callers of
   the clock behave as before.
5. A played game with null points counts as zero in the projection report
   (offense candidates only).
6. A failed finals, teams or performances read also shows "The week N results
   could not be loaded. Reload the page to try again."
7. The admin edition page throws on a failed edition, article, backfill target
   or cited Relay read.
8. Errors now say "fetch the bundle again" (unknown dataset) and "missing <block>;
   fetch the bundle again, your copy may not offer its data".
9. Injury block: "No return week given, N players", "N reports gave no return
   week.", and in the return planner "had no return week and is/are listed under
   the timeline above, by status." and "No return week given: <names>." Dataset
   note: "a player whose report gave no return week is listed without one".
10. The review page's Title block shows the live title and, once published, the
    live address.
11. Approval warns: "The reviewer stamp, your notes and the picked title were
    not saved to the edition record."
12. Tests added for the cache clear on restore, a failed restore, the title box,
    the approval tick, both season page sentences and the strict clock.
13. The types.ts comment is back on game_index.

Also touched: lib/beacon-brief/email.ts (Missing data row only).

Checks: tsc and eslint clean. vitest default reporter on the related folders and
guard and naming tests: 891 of 892, the one failure was a parser case, fixed,
datasets.test.ts rerun 34 of 34. Full suite, build, browser and screen reader
not run.

Left for a follow-up: the sitemap and other non-season callers of the season
clock still read a failed season read as no season (lib/start-sit/clock.ts).

For the owner, #216 database function (not built): to write the bench points
figure for one week, the desk loads every league's whole season of weekly grades
and keeps one week (7,120 rows from 555 leagues today, per the review). If it
fails the edition loses only that figure and the review page says so. Choices:
leave it, or add one database function that returns only the week. The reviewer
suggests leaving it this season and adding it before next season.

## Second review fixes

All seven findings in review-M-Z12-5-1-second.md are applied.

1. Shutouts (week-results.ts): a missing points-allowed figure is zero when the
   line shows a game was played (gp above 0, or the shutout flag). A line with
   no game still gives no result. Tests: shutout, not yet played, bye.
   Read-only check on stored 2026 data with the new code: week 8 is TB 16, ATL 0
   and week 14 is IND 27, PHI 0, and both are counted in team records (TB 5-9,
   ATL 4-10, IND 4-10, PHI 4-11). This ran the derivation and the records
   builder, not the live pages. The cached finals key is now
   "season-pulse-finals-v2" (lib/season-pulse/load.ts), so the old records are
   not reused. The published week 8 and 14 editions stay without those two
   cards unless the owner wants a backfill.
2. Parser (datasets.ts): a week is a return week only with wording about coming
   back, or when the week is named alone and is still ahead. Negation or doubt
   before the week (with no "until" or "before" between) or doubt after it makes
   it a missed week. Kick and punt returns, "his back" and time already missed
   are not counted. Wording the parser does not know gives no return week.
3. Deploy before the week 16 draft (it closes December 29): a report stored by
   the old code has no missing_data, so approval would not ask for a tick. If it
   is drafted first, read its warnings by hand. No code change.
4. No missing-data item when the week's stored games all kick off after the
   period closes (week 22). New no_games_yet bundle field.
5. Test added for the backfill refusal.
6. actions.ts: a failed review_notes read now refuses with "Your review ticks
   could not be read. Nothing was published. Try again."
7. Test comment moved.

Checks: tsc and eslint clean; the related folders and guard and naming tests,
62 files, 851 tests passed. A temporary script folder used for the read-only
check was deleted. Nothing published, sent or written to the database.

## Third check fixes (part A, findings 1, 3 and 8)

- Named weeks (datasets.ts) are now read narrowly. A week is the return week
  only when its sentence has a listed positive form (return in, back in,
  expected/set/slated/cleared to play, activated or available for, "Week N
  return", out or sidelined until, or the week alone while still ahead) and no
  negation or doubt word anywhere in that sentence. Anything else gives no
  return week and no earliest week. The "week after a missed one" logic is gone.
  Beside talk of playing again, no figure is worked out from a length of time.
- One exception, to flag: "out until week N" and "ruled out until week N" still
  give week N, because the approved issue (#163) says "out until week 8" must
  keep working. Drop OUT_UNTIL and one form to remove it.
- Now no return week (accepted losses): "could return in week N", "hopes to play
  week N", "will miss the next game, back in week N", "will miss week 7, back in
  week 8", "ruled out week 7 and expected to return in week 8", "will not return
  until week 16", "not ruled out for a week 17 return".
- Finding 3: "no earlier than week N" and "should be ready for week N" give no
  return week (the first has "no"; "ready" is not a listed form).
- Lengths of time with no named week ("4 to 6 weeks", "day to day") read as
  before.
- Finding 8: a missing points-allowed figure is zero only with pts_allow_0.
  Games played alone is not enough.
- Checks: tsc and eslint clean; lib/brief-desk and lib/season-pulse tests pass.
