# Review M-Z10-2-1

Issues 143, 211, 302, 144, 142, 141, 140.

Verdict: FIX FIRST. No high, 2 medium, 6 low. Issues 211, 142 and 140 are right as
built. 143, 302 and 141 each leave part of the original problem in place.

## The reported 7 failures

Nothing fails now. The requested tests pass: 31 files, 243 tests. With the neighboring
start/sit, projection, keyboard and free agent finder tests: 59 files, 619 tests, all pass.

Probable cause (from reading, not reproduced): the database stub in
page-reader.test.tsx (about line 24) has select, eq, in, order and limit but no gte.
load-slates.ts calls .gte("week", ...), so any test that draws the board would have thrown
"gte is not a function" until the test file gained its mock of ./load-slates. The code was
right and the test stub was incomplete. page-reader.test.tsx is not a guard test, and the
batch only added to it. No assertion was weakened.

## Findings

1. MEDIUM. #143. app/tools/who-should-i-start/page.tsx (the "head-to-head" tab,
   `<LensSwitch panels={panels} />`) and lens-switch.tsx:32.
   The offseason page still names a weekly winner. LensSwitch opens on "This week", whose
   text is "The next game only: projection, matchup, and whether he is healthy." The
   takeaways under it say "{name} takes N% of the composite for this week."
   (breakdown-summary.tsx:61, 93). Several figures with weight in that lens do not need a
   projection (opportunity and the reliability rows), so a leader can still be named.
   Case: week 19, ?p= two receivers with graded games. The page says "there is no weekly
   verdict to give", then the first tab gives one.
   "Win now" is also untrue then: "The rest of this season".
   Fix: in the offseason open on Dynasty and leave out the "This week" and "Win now"
   lenses (LensSwitch already takes defaultLens; add a list of lenses to show). Leave the
   in-season default alone. Add a test.

2. MEDIUM. #302. page.tsx, resolveStartSitEntries (`const { data } = await db.from("players")`)
   and the new unknownSlugs filter.
   A failed read now removes every tab with no word, which is the fault #302 is about. The
   slug read ignores its error. Each slug then goes to the name search, where
   "ja-marr-chase-7564" becomes "jamarrchase7564" and matches nobody, with no failure
   flagged. Every player lands in unknownSlugs, breakdownSlugs is empty, the loader is not
   called and comparisonFailed stays false. Before this batch the slugs still went to
   loadBreakdown, which does its own read, so the tabs showed.
   Case: one timeout on that players read. The board, which reads for itself, shows its
   verdict; the tabs and league panel are gone and nothing says why.
   Fix: read the error. On failure set lookupFailed and do not put unmatched slugs in
   unknownSlugs, so the loader still gets them. Add a test.

3. LOW. #141. components/faab/player-combobox.tsx, the outside-click handler and the
   wrapper's onBlur.
   Both close the list without resetting the highlight, and onFocus opens it again.
   Case: type "pat", press Down four times, Tab away, Shift+Tab back. The list opens with
   the fourth player active and Enter picks him. If the player list changed in between
   (another league or format), it is a different fourth player. This is the stale
   highlight from the brief by another route, and the comment "Typing and picking reset
   the highlight" does not cover it.
   Fix: setActiveIdx(NO_ACTIVE_OPTION) in both places. Add a test.

4. LOW. #143. page.tsx, BoardSection's offseason return.
   A group with fewer than two offensive players shows nothing below the picker.
   Case: two linebackers with the defender switch on. "Loading the comparison." is
   announced, then the area is empty. With one receiver and one linebacker, the alert says
   "Compare them on a board of their own", and that board is empty too.
   Fix: when there are no tabs, say so, for example "Add at least two offensive players to
   compare them. Defensive players cannot be compared until next season's projections are
   published."

5. LOW. #143. page-helpers.ts, the offseason meta description.
   "The season is over" is untrue during the NFL playoffs, when this text first shows.
   The page itself says "regular season". Fix: "The regular season is over, and weekly
   verdicts return next season." The whole description is then about 149 characters, inside
   the 155 the test allows.

6. LOW. #143. page.tsx, the h2 "Who should I start next season?".
   The page does not answer that question: there is no projection for next season and the
   section compares players on what is stored now. Suggested: "Who should I start? Verdicts
   return next season". This is indexed text, so the owner should see the final wording.

7. LOW. #143. page.tsx, the hidden LeaguePanel.
   Its clear link was the way to drop ?league= from the address. An offseason visit through
   an old league link is still priced by that league's format and FF Beacon values, and the
   header's format and source are ignored, with no control on the page to undo it.
   Fix: ignore the league in the offseason, or keep a plain "Stop using this league" link.

8. LOW. Tests. load-slates.ts has no test of its own, and page-reader.test.tsx mocks it.
   Fix: one test that rows are grouped by week, and one that an error gives an empty map.

Also seen, already in the build report and not counted: the written sections still describe
the weekly verdict in the offseason. One sentence is plainly untrue then: "The timestamp
above the board is the exact time the numbers you are looking at were last pulled"
(written-sections.tsx, HowCalculatedSection). No timestamp is shown.

## Confirmed

A note on the task text: the verdict board, week picker and weekly blocks belong to the
start/sit page (#143). The weekly waiver page (#142) only changed its description and link.

- #143: every new sentence was read. Apart from findings 5 and 6 they are true, plain ASCII
  and within the writing rules. One h1 (the masthead); the h2 stays and the tab headings are
  h3, so no level is skipped. In season the week picker, board, toughest calls, weather line
  and league panel all still render, and the in-season text is unchanged. The "Closest calls
  this week" headings do not show in the offseason, because empty slots are skipped.
- #211: the cache key is the player's Sleeper id and the limit. That is complete: the trades
  read uses no value source, and the format shown is each trade's own league format. All four
  reads throw, including both passes of the player name lookup, inside the cached function,
  so a failure is not stored. The Trades tab, the Overview rail and the Market tab each say
  the read failed and none says there are no trades. One failed player does not take down the
  board. The cached shape did not change. findPlayerTrades has no uncached caller left.
- #302: with one unknown entry and two known, the known two are compared.
- #144: "Bye" needs a slate of at least 26 teams without the player's team. The database
  holds all 18 weeks of 2026 with 26 to 32 teams each, and every offensive player's team code
  matches the slate, so real byes keep their label. Otherwise the words are "No projection",
  never 0. The strip still scrolls by keyboard and hides nothing on a phone.
- #142: no link to week 19 remains, including the week list in the rail. Both new sentences
  hold for a saved and a rebuilt board.
- #141: Down and Up from nothing land on the first and last option. Home and End work. Enter
  with no option active does nothing (the FAAB form also blocks submit). Escape closes and
  resets. Tab closes. aria-expanded, aria-activedescendant and the debounced result count are
  right. A keyboard pick keeps focus in the box. Options are at least 44 px, the field is
  48 px and Clear is 44 px wide and the height of the field.
- #140: a late answer or error for an earlier player is dropped, and the pending line ends on
  Clear and for a player with no Sleeper id.
- Projection source: the batch adds no read of the projection tables. The value source and
  format still come through lib/preferences.ts and lib/source.ts.
- No guard test or allow list was touched. No hunk from another builder is in this batch's
  files. Typecheck is clean for the whole tree and eslint is clean on the batch's folders.

## Not checked

- No browser or screen reader. The full suite and the build were not run.
- Offseason behavior was read from the code and tests; the live clock is still in season.
