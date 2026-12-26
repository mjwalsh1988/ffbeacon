Batch M-DATA-03-1: audit 88 and 89

DATABASE STEP (both unapplied, additive, safe before or after deploy)
- supabase/migrations/0411_projection_accuracy_shown_availability.sql: nullable
  shown_availability_rate and weeks_ruled_out on player_projection_accuracy.
  After applying, run the projection accuracy calculation (or wait for the
  nightly run) so the columns are filled. Until then every page shows the old
  availability_rate.
- supabase/migrations/0412_waiver_wire_boards.sql: table waiver_wire_boards
  (public select, service role writes, no client write policies). Check
  pg_policies and test anon/authenticated access after applying.
- lib/database.types.ts needs regenerating. Not required to compile: the new
  columns and table are read through an untyped client cast
  (lib/projections/shown-availability.ts, lib/waiver-wire/saved-boards.ts).
- Before 0411 the accuracy calc retries its upsert without the two columns.
  Before 0412 the cron reports skipped "no-table" and is not marked failed.

Issue 88
Design: a separate displayed figure, as the verifier says. availability_rate,
beat_rate and every projection multiplier are unchanged, so Power Pulse,
Positional WAR, draft value and FAAB do not move. The new
shown_availability_rate counts each finished ruled-out week as missed, or played
if a stat row has gp > 0 (verifier point 1: "finished" comes from the kickoff
calendar via firstUnplayedWeek, not from a stat row; point 3: the calc now reads
the availability column). Beat rate leaves ruled-out weeks out (owner: "for
availability").
Files: lib/calculate-projection-accuracy.ts, lib/projections/shown-availability.ts
(new), lib/start-sit/load.ts, lib/breakdown/{load-extras,types,metrics,verdict}.ts,
lib/league-schedule/{data,matchup,types}.ts,
components/league-schedule/player-detail-dialog.tsx,
app/tools/who-should-i-start/{reliability-tab,start-sit-card}.tsx,
app/guides/how-ff-beacon-works/page.tsx.
Note for review: the breakdown compare metric and the "Safer floor" verdict now
score on the shown figure, so the number printed and the winner agree. The label
"Played when projected" is the verifier's wording; with ruled-out weeks counted
it is looser than the figure, and the longer texts say "projected or ruled out".
The owner may prefer another label.

New or changed text
- "Played when projected" (stat label, card label, metric label, dialog term)
- "Ruled out for {n} more week(s)." (after "From ... projected weeks.")
- "Beats projection counts a week a player was projected for and did not play as
  a miss. A week he was ruled out has no projection, so it is left out of that
  rate and counts as a missed week under Played when projected. Recent seasons
  count for far more than old ones, because roles and offenses change year to
  year. A week that has not been played yet counts for nothing."
- Metric help: "Share of the finished weeks he was projected or ruled out for
  that he actually played. Weeks not yet played do not count."
- Verdict: "{name} is the steadier weekly hold, and has played in {pct} of the
  weeks he was projected or ruled out for."
- Dialog: "Played {n}% of the weeks he was projected or ruled out for." ("or
  ruled out" only when such weeks exist)
- Guide: "The figure shown as Played when projected also counts the weeks a
  player was ruled out as missed. The multiplier does not count them."

Issue 89
Wording (rebuilt past weeks) plus saved boards. The live week's board is saved
for every format and value source a reader can resolve to, once, between seven
days before the week's first kickoff and that kickoff; the first save wins.
This is earlier than "when the week ends" on purpose: after the Wednesday claims
run, the players picked up drop off the board. Chained in
/api/cron/recalculate-derived after rankings, trends and roster rates (skipped
if any failed). No league is iterated. New boards stop starting after 45
seconds; any left over are taken the next night. A past week shows the saved
copy when there is one, with sentences rewritten in the past tense; otherwise it
is rebuilt and says so. Weeks already played have no saved copy.
Files: lib/waiver-wire/{load,types,hot-claim-words}.ts, saved-boards.ts and
save-boards.ts (new), app/waiver-wire/[week]/page.tsx,
components/waiver-wire/hot-claims.tsx, app/api/cron/recalculate-derived/route.ts.
The audit 9 code is kept; a saved board carries its rosterRatesWindowDays.

New or changed text
- Intro, rebuilt: "The week {w} waiver wire, rebuilt with today's rosters and
  rankings. It is kept so the link still works. For the claims you can still
  make, open this week's board."
- Intro, saved: "The week {w} waiver wire as it was saved on {date}, before that
  week's games. For the claims you can still make, open this week's board."
- Note, rebuilt: "Roster percentages, rankings and values below are today's.
  Projections, usage and claim prices are from week {w}."
- Note, saved: "The board below is the copy saved on {date}, with that day's
  roster percentages, rankings, values and projections."
- Top add answer: "leads the week {w} list when it is ranked with today's
  rosters and rankings" or "led the board saved on {date}"; "The suggested bid
  was ..." on past weeks; rebuilt adds "Players added to most rosters since that
  week are left off, so the top add at the time may not be listed."
- Missing player answer prefix: "Going by today's rosters: " or "On the board
  saved on {date}: "
- Rostered answer, saved: "as counted for the board saved on {date}" in place of
  "rebuilt nightly"
- Most-claimed, saved: "Listed on the saved board.", "Rostered in {n}% of
  leagues when saved.", "... such as those who are out or suspended, were left
  out."

Tests
Added: lib/calculate-projection-accuracy.availability.test.ts, one case in
calculate-projection-accuracy.test.ts, lib/projections/shown-availability.test.ts,
lib/waiver-wire/saved-boards.test.ts and save-boards.test.ts, one case each in
load.test.ts and hot-claims.test.tsx.
Results: 72 files / 975 tests passed for the touched areas; guard and naming
tests 71 passed; tsc clean; eslint clean on changed files. Full suite, build and
a browser check not run. No test pins the page sentences.

Noticed, not fixed
- Past seasons have few or no "out" rows, so their missed weeks are still
  uncounted (the proposed team-weeks fallback is outside the owner note).
- A player with only ruled-out weeks has no accuracy row and shows no figure.
- lib/faab/signals.ts still says "Played only X% of the weeks he was projected
  for" from availability_rate, which is accurate for that column.
- lib/league-lineups/build.ts and start-sit/toughest-calls.ts carry the old rate
  but do not print it.
- A past week with an empty rebuilt board answers the top add question with "We
  have not published a ranked board for week N yet".
- saveWaiverBoards has no CLI script (lib/waiver-wire/load.ts is server-only).

Review fixes
(Replaces anything above that differs.) 0411 and 0412 are unchanged.

1. Out marks count only from season 2026 (RULED_OUT_FROM_SEASON), all positions.
2. The label is "Share of weeks played" everywhere. No heading is abbreviated,
   so no hidden full name was needed.
3. Added the 2026 sentence to the tab, the guide and the metric help.
4. The verdict says "or ruled out" only when ruled-out weeks were counted, and
   words a missing figure. The tab shows "Not available", not "-". The metric
   help no longer says "projected or ruled out".
5. No code change. Owner to be told: the figure is scored in the start or sit
   comparison, so "Safer floor" and the win-now and dynasty meters can move
   (about 10 percent of top-150 pairs change the floor call, per the review).
6. Start budget is 120 seconds, cut down on a slow night so it stays inside the
   route's 280 (maxDuration 300 unchanged). Default source goes first. Saving
   stops at 12:00 AM Eastern on the Wednesday before the week's first kickoff
   (lib/nfl-week.ts waiverRunMs), so in a normal week only the Tuesday run can
   save and nothing is retried after claims. deferred, incomplete (empty or no
   market read) and failed are in the result, and any of them marks the run
   failed.
7. The save reads the claim market past the cache (loadClaimMarketFresh). The
   week's schedule is still read from its cache.
8. Replacement text applied. Page sentences moved to
   lib/waiver-wire/past-week-words.ts. A failed saved-copy read is flagged
   (savedCopyUnread) so the page does not claim there is no copy.
9. Tests added: the shown-rate formula, the 2025 and 2026 out marks, the save's
   null and failed cases, the claims cutoff, and the past-week sentences.
10. Saved boards carry shapeVersion 1 inside the board; other versions are no
    copy.
11. "When saved: " prefixes injury words on a saved board.
12. Not changed, follow-up: On The Clock still shows the old rate as "On the
    field".
13. No change, as the review says the effect is small.

Visitor-facing sentences, final
- "Share of weeks played"
- "Not available"
- "Ruled out for {n} more week(s)."
- "Beats projection counts a week a player was projected for and did not play as
  a miss. A week he was ruled out has no projection, so it is left out of that
  rate and counts as a missed week under Share of weeks played. Ruled-out weeks
  are counted from the 2026 season on. Recent seasons count for far more than
  old ones, because roles and offenses change year to year. A week that has not
  been played yet counts for nothing."
- "Share of finished weeks he actually played. Weeks not yet played do not
  count. Ruled-out weeks are counted from the 2026 season on."
- "{name} is the steadier weekly hold, and has played in {pct} of the weeks he
  was projected or ruled out for." (or "... he was projected for.")
- "{name} has the steadier, lower-risk profile. His share of weeks played is not
  available."
- "Played {n}% of the weeks he was projected or ruled out for." (or "... he was
  projected for.")
- "The figure shown as Share of weeks played also counts the weeks a player was
  ruled out as missed. The multiplier does not count them. Ruled-out weeks are
  counted from the 2026 season on."
- "The week {w} waiver wire as it was saved on {date}, before that week's games.
  For the claims you can still make, open this week's board."
- "The week {w} waiver wire, rebuilt with today's rosters and rankings. It is
  kept so the link still works. For the claims you can still make, open this
  week's board."
- "The board below is the copy saved on {date}, with that day's roster
  percentages, rankings, values and projections."
- "Roster percentages, rankings, values and suggested bids below are worked out
  from today's figures. Projections are from week {w}, usage is from the weeks
  before it, and claim prices are from the waiver runs around it."
- "There is no saved copy of this week's board." (follows the line above)
- "led the board saved on {date}" / "leads the week {w} list when it is ranked
  with today's rosters and rankings"
- "The suggested bid was {x} of your season budget." (saved) / "The suggested bid
  works out to {x} of your season budget." (rebuilt)
- "Players added to most rosters since that week are left off, so the top add at
  the time may not be listed."
- "On the board saved on {date}: " / "Going by today's rosters: "
- "as counted for the board saved on {date}"
- "Listed on the saved board." / "Rostered in {n}% of leagues when saved."
- "Players not projected to play in week {w}, such as those who are out or
  suspended, were left out."
- "When saved: {injury words}"

Release steps, in order
1. Rerun the full gate.
2. Apply 0411 and 0412.
3. Regenerate lib/database.types.ts.
4. Check pg_policies for waiver_wire_boards; test anon and authenticated reads
   and writes.
5. With the new code, run npm run calculate:projection-accuracy, before the push.
6. Check rows: Jalen Hurts about 0.65, A.J. Brown about 0.63, Jake Golday at or
   near 1.0.
7. Push. To save week 17 it must be live before Tuesday 2026-12-29 10:00 UTC;
   after Wednesday 00:00 Eastern that week gets no copy. Weeks 1 to 16 are
   always rebuilt.
8. After that run, read the recalculate-derived result: waiverBoards should show
   saved near 24, with deferred, incomplete and failed all 0.

Results: 85 test files, 1057 tests passed (touched areas, guard and naming); tsc
clean; eslint clean on changed files. Full suite, build and browser check not run.

Second review fixes
(Replaces anything above that differs.) 0411 and 0412 are unchanged.

1. A board is not saved when the week's schedule read fails or is empty. It
   counts as incomplete and marks the run failed.
2. These are now failures: no format and source pairs, an unreadable season or
   kickoff calendar (the week now comes from the calendar, not the page's
   clock), and failed inputs (waiverBoards skipped "inputs-failed"). In the
   off-season, a new season with projections but no kickoff calendar would also
   report a failure each night.
3. Rates must be a non-empty, all-successful result.
4. Both settings rows are read once with an error check and passed to the build.
   Not covered: resolveProjectionSourceForWindow still uses Sleeper if its own
   count fails, which the review did not ask to change.
5. The window is the 24 hours before claims Wednesday, week 1 included.
6, 7, 9, 10. Wording applied (below).
8. No change, per the review.
11. Added app/api/cron/recalculate-derived/route.test.ts and waiverRunMs cases
    for a Wednesday kickoff and week 18's placeholder.
12. Comment added at RULED_OUT_FROM_SEASON.

Changed visitor-facing sentences
- "Played {n}% of the weeks he was projected or ruled out for. Recent weeks
  count for more." (or "... he was projected for. Recent weeks count for more.")
- "{name} is the steadier weekly hold, and has played in {pct} of the weeks he
  was projected or ruled out for. Recent weeks count for more." (or "... he was
  projected for. Recent weeks count for more.")
- "Of the finished weeks he was projected for, or ruled out of from the 2026
  season on, the share he played. Recent weeks count for more. Weeks not yet
  played do not count."
- "The board below is the copy saved on {date}, with that day's roster
  percentages, rankings, values and projections. Claim prices are the ones known
  that day, before week {w} claims ran."
- "There is no saved copy of this week's board for this format and value
  source."

Release steps, in order
1. Run the full gate.
2. Apply 0411 and 0412.
3. Regenerate lib/database.types.ts.
4. Check pg_policies for waiver_wire_boards; anon and authenticated can read and
   cannot write.
5. With the new code, run npm run calculate:projection-accuracy before the push.
6. Check rows: Jalen Hurts about 0.67, Lamar Jackson about 0.67, A.J. Brown
   about 0.65, Jake Golday 1.0, Rueben Bain Jr. about 0.90, Treydan Stukes about
   0.95.
7. Push. For week 17 it must be live before Tuesday 2026-12-29 10:00 UTC. Weeks
   1 to 16 are always rebuilt.
8. Read that run's recalculate-derived result: waiverBoards week 17, saved 24,
   deferred, incomplete and failed 0. A "skipped" value or saved 0 means the
   week was lost.

Results: 89 test files, 1077 tests passed (touched areas, cron routes, guard and
naming); tsc clean; eslint clean on changed files. Full suite, build and browser
check not run.

Two follow-ups
1. The save now resolves the projection engine strictly: a failed coverage count
   throws, so the board is counted failed and the run is marked failed. The
   resolved engine is passed to the projection read, which does not resolve it
   again. The code is shared, changed by opt-in only (strict in
   lib/projections/source.ts, projectionSource in lib/projections/read.ts). The
   live page behaves as before. A clean count showing no coverage still means
   Sleeper.
2. A kickoff calendar that reads fine but holds no games for the season is now
   skipped "no-calendar", not a failure. A failed read still throws, as does a
   calendar with a gap that leaves the live week unnameable.
