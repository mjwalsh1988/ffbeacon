# Build report M-Z10-2-1

Issues 143, 211, 302, 144, 142, 141, 140. All seven built. None was already fixed
by an earlier commit. No database step, no dashboard step, no dependency change.

## 143 Start/sit page in the offseason

Offseason is "no regular-season week left" (remainingWeeksFrom is empty).

Changes: app/tools/who-should-i-start/page.tsx, page-helpers.ts,
start-sit-board.tsx (buildMissingPlayersAlert is now exported).

- New heading, masthead line, notice and meta description. In-season output is
  unchanged.
- Left out in the offseason: week picker, verdict board and its "check back"
  line, toughest calls, the weather sentence, the league panel and lineup tab,
  the league bar "Use" link, and the per-board share image in metadata.
- Kept: the picker, the comparison tabs, the left-out-player alert, the written
  sections.
- Design choice: the brief lists the board file, but the verdict sentence, cards
  and share links all name Week 19, so the whole verdict board is not rendered.
  week-select.tsx and toughest-calls.tsx are unchanged because they are no
  longer rendered.

New text (the page is indexed, so please read it):

- "Who should I start next season?"
- "The regular season is over. Start/sit verdicts return when projections for next season are published."
- "The {season} regular season is over, so there is no weekly verdict to give. Two or more offensive players can still be compared here."
- "Who should I start? Beacon Breakdown is the free fantasy football start/sit tool. The season is over, and weekly verdicts return next season." (meta description)
- "Loading the comparison." (screen reader loading status)

## 211 Trade search cached

Changes: page.tsx, market-tab.tsx, lib/player-trades.ts,
components/player-profile/overview-tab.tsx and overview-sidebar.tsx.

- The page uses findPlayerTradesCached(sleeperId, 3).
- Checked first: findPlayerTrades ignored the RPC, leagues, formats and player
  lookup errors. All four now throw, so a failure is never cached.
- The page catches it per player. The profile Overview rail catches it too, since
  it shares the function. The Trades tab already had a catch.

New text:

- "Real trades could not be loaded for {names}. Reload the page to try again."
- "Recent trades could not be loaded. Reload the page to try again."

## 302 Unknown player in a link

Changes: page.tsx.

- Entries that match no player are left out of the comparison. The board's
  existing alert already names the problem.
- If the loader still refuses a group of two or more, the existing sentence "The
  player comparison could not be loaded. Reload the page to try again." shows.

## 144 Bye against no projection

Changes: projections-tab.tsx, new load-slates.ts, page.tsx.

- "Bye" only when detectOnBye confirms it from that week's slate, the board's
  rule. Otherwise "No projection". A failed schedule read calls nothing a bye.
- One read of nfl_game_odds for the remaining weeks.
- Strip cells widened from w-11 to w-16 so the words fit.

## 142 Weekly waiver pages in the offseason

Changes: app/waiver-wire/[week]/page.tsx (lib/waiver-wire is only imported).

- Uses offseasonSeasonFor. The past-week link goes to /waiver-wire and the
  masthead description no longer mentions this week's board. The meta
  description is unchanged: it names no live week.

New text:

- "Open the offseason waiver wire page"
- "The week {n} waiver wire as it was saved on {date}, before that week's games. The {season} regular season is over, so there are no claims left to make."
- "The week {n} waiver wire, rebuilt with today's rosters and rankings. It is kept so the link still works. The {season} regular season is over, so there are no claims left to make."

## 141 FAAB player search highlight

Changes: components/faab/player-combobox.tsx.

- Starts on no option, uses nextComboboxIndex, and resets on typing, picking,
  Escape and Clear.
- Behavior change to know about: Enter without an arrow key no longer picks the
  top match. Nothing happens until a player is highlighted.

## 140 Free Agent Finder late answer

Changes: components/free-agent-finder-panel.tsx. A run number drops answers for
an earlier or cleared player. Clear and a player with no Sleeper id also end the
pending line.

## Tests

New: components/free-agent-finder-panel-stale.test.tsx,
components/faab/player-combobox-highlight.test.tsx,
app/tools/who-should-i-start/projections-tab.test.tsx,
lib/player-trades-read-failed.test.ts,
app/waiver-wire/[week]/page-offseason.test.tsx.
Extended: page.test.ts, page-reader.test.tsx, load-failure-words.test.tsx,
components/player-profile/trades-tab.test.tsx.

Results: 61 files, 475 tests passed (start/sit, waiver wire, FAAB, free agent
finder, player profile, player trades, guard and naming tests). eslint clean on
the changed files. tsc: the only errors at the last run were five in
lib/calculate-projection-accuracy.test.ts, another builder's file. Full suite and
build not run. Not checked in a browser or with a screen reader.

## Noticed, not fixed

- Free Agent Finder: pressing Clear removes the focused button and focus falls to
  the page body.
- Weekly waiver pages still say "Waivers close Tuesday night", "Before you put
  the claim in" and "Then set the lineup" in the offseason.
- Start/sit written sections still describe the weekly verdict in the offseason.
- The Projections tab's "Games left" counts projected weeks, so a week with no
  projection is not counted.

## Review fixes

All 2 medium and 6 low findings applied.

1. In the offseason Head to head shows the Dynasty lens alone, with no lens
   chooser, so no weekly winner and no "Win now". lens-switch.tsx has a new
   "only" prop. Visible text is the existing line "Long-term value: what this
   player is worth to hold for years."
2. A failed players read now says so and offers another try. The board and tabs
   are not drawn, so nothing calls the players unknown. The review suggested
   passing the slugs on to the loader instead; the board's own loader also
   ignores that read error, so it could still have called them unknown.
   New text: "The players in this link could not be loaded just now." and the
   link "Try again".
3. The FAAB player box drops the highlight on Tab away and on an outside click.
4. New offseason text: "Add at least two offensive players to compare them.
   Defensive players cannot be compared until next season's projections are
   published."
5. Meta description changed (below).
6. Heading changed (below).
7. In the offseason ?league= is ignored, so the header's format and source
   apply. There is nothing to clear.
8. load-slates.test.ts added, and lens-switch.test.tsx.

### Text for the owner to see

- Heading: "Who should I start? Verdicts return next season"
- Masthead line (first paragraph on the page): "The regular season is over. Start/sit verdicts return when projections for next season are published."
- First paragraph under the heading: "The {season} regular season is over, so there is no weekly verdict to give. Two or more offensive players can still be compared here."
- Meta description: "Who should I start? Beacon Breakdown is the free fantasy football start/sit tool. The regular season is over, and weekly verdicts return next season."

This replaces the heading and meta description quoted under issue 143 above.

Checks: 63 files, 482 tests passed (same set as before). eslint clean on the
changed folders. tsc: the only errors are three in lib/on-the-clock/sleeper-sync.ts,
another builder's file. Not checked in a browser or with a screen reader.
