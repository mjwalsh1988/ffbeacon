Build report: M-Z08-3-1 (issues 287, 128, 289, 126, 288, 127)

All six were still open in the code. None had been fixed by an earlier commit.
One part of 287 was already handled: a failed refresh of stale leagues is
reported through staleNotice (app/actions/trade-finder.ts, staleRostersNotice).

## 287: all-leagues search hid leagues that failed to load

Files: lib/trade-finder-cross-league.ts, app/actions/trade-finder.ts,
components/trade-finder.tsx.

A thrown league read is logged with its league id and counted in a new
`failed` field, apart from `unreadable`. The page says how many, offers the same
search again, and no longer answers "No trade to suggest" for them. The
component tolerates the field being absent.

New sentences:
- "1 league could not be loaded, so it was not searched."
- "{n} leagues could not be loaded, so they were not searched."
- "No trade found in the leagues that loaded."
- "Search again for the rest of your leagues."
- "Search those leagues again to cover them."
- "{n} not searched yet." (existing wording, now also after the sentence above)

## 128: projection window could start in weeks already played

File: lib/trade-finder-data.ts. The window starts at the later of the current
week and the week after the last scored one. The card and the evaluation share
it through lineupWindow.

Deliberate choice for the NFL postseason: the start is capped at week 18
(MAX_MATCHUP_WEEK), so a league not yet marked complete keeps a lineup figure
from the last week instead of losing it.

## 289: a failed read of saved trades looked empty

Files: lib/trade-finder-saves.ts, app/actions/trade-finder.ts,
components/trade-finder.tsx. loadSavedTrades returns null on a failed read
(logged) and otherwise { saved, skipped }. The action answers ok: false with the
existing message. loadSavedKeys is unchanged and still fails softly.

New sentences:
- "1 saved trade could not be shown because its stored copy could not be read."
- "{n} saved trades could not be shown because their stored copies could not be read."

## 126: the reasons could contradict the call on value

Files: lib/trade-impact/reasons.ts, evaluate.ts. The value, direction and their
side reasons use the package-adjusted totals the call uses. valueDelta stays
plain for the Value tab and the relay write-up. When the two differ, the
sentence says "after the package adjustment" and drops the "about X% of your
roster" part, which is a plain-value figure.

New wording: "... points of trade value after the package adjustment" and
"... points of value after the package adjustment".

## 288: missing projections were reported as the season being over

Files: lib/trade-impact/types.ts, evaluate.ts, outcome.ts, reasons.ts,
components/trade-ideas/trade-verdict.tsx, lib/league-relay/trade-writeup.ts.
New causes "not-started" and "no-projections". "Over" is said only when the
league is finished or stored weeks exist with no unplayed regular-season game.
The end-of-season sentences are unchanged.

evaluate-grade.test.ts: its fixture is meant to be a finished league but had no
schedule and no finished flag, so seasonComplete: true was added to it. The
pinned output did not change.

New sentences:
- "This league has no schedule yet, so the odds figures are unavailable for now."
- "No projections are loaded for the rest of this season, so the odds figures are unavailable for now."
- "{value part}, and your season cannot be measured until this league has a schedule."
- "{value part}, and your season cannot be measured without projections."
- "{value part}, and your season could not be measured."
- Discord: "This league has no schedule yet, so the odds are not modeled yet."
- Discord: "Projections for the rest of the season are not loaded, so the odds are not modeled yet."

## 127: chopped leagues were told no games remain

Files: lib/trade-impact/reasons.ts (no caveat for the chopped cause),
lib/league-relay/trade-writeup.ts (same for Discord),
components/trade-ideas/trade-verdict.tsx (the weeks note under the tabs says
nothing about an ended season in a chopped league).

## Extra fix from the M-Z08-2-2 review

lib/trade-impact/reasons.ts, gradeReason: a grade marked `unread` adds no
reason, so "On  values, Signal Check returns ." can no longer appear. Nothing
else in lib/trade-impact prints from the grade. trade-verdict.tsx's existing
"could not be loaded" wording is the only thing said. Test added with an unread
grade. lib/trade-finder-grade.ts was not edited.

## Shared file

components/trade-ideas/trade-verdict.tsx holds another builder's uncommitted
change. Two places were edited for 288 and 127 before the coordinator's note
arrived, and theirs was not touched:
1. offseasonOutcome passes simulationCause "season-over", so the sentence it
   strips is still produced.
2. The weeksConsidered === 0 note depends on the cause.

lib/trade-finder-grade.ts, lib/breakdown, lib/signal-check and lib/trade-builder
were not edited.

## Tests and checks

Added: cross-league (failed load), data loader (window: no rows, old rows, last
scored week, postseason), saves (failed read, skipped rows), action (both saved
answers), component (failed leagues and retry, skipped bookmarks), reasons
(adjusted figure, unread grade, chopped and new causes), outcome (new causes),
evaluate (cause selection).

- vitest, trade-finder, trade-impact, trade-finder and trade-ideas components,
  action, league-relay, trade-ideas page, trade OG: 61 files, 943 tests passed.
- eslint on the changed files: clean.
- tsc: one error, in a file not touched here:
  components/admin/brief-desk/edition-review.test.tsx(35,4), missing
  articleTitle.
- Not run: full suite, build, verify:idp-invariant, browser or screen reader.

No database step. No dashboard step.

## Noticed, not fixed

- Trade Ideas cards and the evaluation's survival odds in chopped leagues come
  from loadPowerPulseView with no freshness check, so an old Power Pulse row
  shows with no notice. readCachedWeekly filters old rows only for the
  simulation.
- survivalDeltaFor (lib/trade-finder/pulse.ts) prices a single cut even in a
  league that cuts two (lib/chopped/league.ts chopsPerWeek).
- Skipped bookmarks cannot be removed from the page and still count toward the
  limit of 100 and the Saved tab's count.

## Review fixes

Applied the three medium findings and low findings 4 to 8, plus 10 and 11.

- 288 playoffs: new causes "playoffs" and "playoffs-out". "season-over" means a
  finished league or the league's own last week behind. A team still alive is
  priced on the playoff weeks left (priceableWeeks in lib/trade-impact/load.ts,
  using playoffWeekCount through the new lastLeagueWeek in
  lib/power-pulse/simulate.ts). No Power Pulse figure is recomputed.
- 287 outage: when no league in a search loads, the retry state says so.
  Unsynced leagues count as not loaded there.
- 128: the window stops at the league's own last week (chopped leagues use
  resolveFinalWeek). There is none once that week is behind.
- Low 4 and 5: the shared odds sentence is left out of the Discord caveats; tests
  added for the write-up and the note under the verdict.
- Low 6: failed leagues are held until the walk starts over, and the retry goes
  back to where the first one failed.
- Low 7 and 8: focus lands on the skipped notice; no empty paragraph.
- Low 10: the Power Pulse row age is read before the claim. An out-of-date league
  is metered in its own bucket of the same size, so being told to reload does not
  use up the normal budget. Gate order test added.
- Low 11: the printed weeks are now the window itself. One inline snapshot in
  evaluate-grade.test.ts gained lineupSpan weeks 15 to 17.

Changed or new visitor-facing sentences:

- "The regular season is over and the playoffs are under way. Trades are not run through the bracket, so there are no odds figures."
- "The playoffs are under way and your team has no title left to play for, so there are no odds figures."
- "the playoffs are not simulated for a trade" (end of the verdict summary)
- "your team has no title left to play for" (end of the verdict summary)
- "The regular season is over and the playoffs are under way, so the odds are not modeled." (Discord)
- "No games are left in this league, so the odds are not modeled." (Discord)
- "No games are left in this league, so there are no win or playoff odds to change."
- "Your team has no title left to play for, so lineup impact is unavailable."
- "No games are left in this league, so lineup impact is unavailable."
- "None of the leagues in this search could be loaded."
- "Search those leagues again in a moment."

Left for a follow-up:

- There is no limit on saving or removing a trade, and saveTrade ignores a failed count.
- Chopped survival odds taken from an old Power Pulse row show with no notice.
- The survival change prices one cut in leagues that cut two a week.

Checks: tsc clean; eslint clean on changed files; lib/trade-impact, trade-finder,
league-relay, power-pulse, trade components, actions and page: 90 files, 1246
tests passed. A -u run for the one snapshot ran the whole suite by mistake: 16444
passed, 1 failed in lib/brief-desk/datasets.test.ts ("reads stored wording about
a week already missed"), which is another batch's file and was not touched. Not
run: build, verify:idp-invariant, browser or screen reader.

## Second review fixes

All seven findings applied.

- 1 (medium): hasPlayoffs (no Sleeper playoff start) is honored. Such a league is
  priced on every stored week left, its window ends at its last paired week (17
  when none is stored), bracket status is ignored, and no playoff or title figure
  or sentence is shown in the trade verdict. The season simulation still counts
  only weeks before the default week 15; from then on there are no odds. The
  "Your team" rail on the page (your-team-panel.tsx) still shows its cached
  playoff odds tile, which predates this batch.
- 2: one lineupGapSentence used in every place that says why lineup is missing.
- 3: a team with no title left gets no lineup figure, weeks or start counts.
- 4: in a Discord report the season is done for the pair only when both teams
  are out; each team's own lineup decides its own lines.
- 5: in the playoffs the start counts name the league's weeks, and the note
  under the verdict mentions byes.
- 6: "playoffs" now needs the week to have reached them or the last regular week
  stored as final; otherwise the new "schedule-missing" cause.
- 7: one limit of ten a minute. The separate bucket and the age check before the
  claim are removed, so the first review's low 10 is undone on purpose: an
  out-of-date league still gets a full evaluation, so it uses one claim.

Changed or new visitor-facing sentences:

- "Season odds are not worked out this late in this league's season, so there are no odds figures."
- "Season odds are not worked out this late in this league's season, so none are shown." (Discord)
- "The rest of this league's schedule is not stored yet, so the odds figures are unavailable for now."
- "The rest of this league's schedule is not stored yet, so the odds are not modeled yet." (Discord)
- "No games are left in this league, so lineup impact is unavailable."
- "Your team has no title left to play for, so lineup impact is unavailable."
- "They have no title left to play for, so lineup impact is unavailable."
- "No games are left in this league, so there are no season odds to change."
- "A week your team has off on a bye is counted too."
- "[player] starts for you in [n] of [n] weeks left in the league."
- "... fewer points a week over [n] weeks left in the league."

Checks: tsc clean; eslint clean on changed files; targeted vitest (trade-impact,
trade-finder, league-relay, power-pulse, breakdown, trade-builder, trade
components, actions, page): 1503 tests, one inline snapshot then updated for
outRosterIds and its areas rerun, 618 passed. Not run: full suite, build,
verify:idp-invariant, browser or screen reader.

## Last check fixes (part B findings 2, 4, 5, 6, 7)

Changed or new visitor-facing sentences:

- 2: "Compete, because your team is still in the race." (no playoffs)
- 2: "A chopped league is played for survival, so there are no season odds to show."
- 4: "The projected wins count games through week [n]." (no playoffs)
- 5: "They have no title left to play for, so lineup impact is unavailable." now
  shows only when the other team is marked out.
- 6 (Discord, in the playoffs):
  "{player} makes {name}'s best lineup in {starts} of up to [n] weeks left."
  "{player} does not crack {name}'s best lineup in any of up to [n] weeks left."
  "{name} gave up {player}, who would have made the lineup in {starts} of up to [n] weeks left."
  "{player} was not starting for {name} in any of up to [n] weeks left."
- 7: with the regular season over, the closer "Check back in December to see who
  was right." is not drawn, and the dynasty line reads "Selling from [rank] is
  either a long game or a mistake."

New test lib/trade-impact/no-playoffs-wording.test.ts walks the sentence
builders for a league with no playoffs. tsc and eslint clean; trade-impact,
trade-finder, league-relay, league-blueprint and trade-ideas tests: 1149 passed.
