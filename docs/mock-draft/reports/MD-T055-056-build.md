# MD-T055 and MD-T056 build

## Files created (under components/mock-draft/)

- board/board-view.tsx, board-table.tsx, board-cell.tsx, board-list.tsx
- draft/roster-panel.tsx
- teams/teams-view.tsx
- board/board-helpers.ts (seat names, pool lookup, rookie numbers)
- board/use-kept-focus.ts (focus keeper for cells, list rows, roster rows)
- board/md-t055-fixtures.ts
- Tests: board/board-view.test.tsx (view, table, cell, list),
  draft/roster-panel.test.tsx, teams/teams-view.test.tsx

None of the section 20 files existed before. No existing file was edited.

## Checks

- npx vitest run on the three test files: 28 passed.
- npx tsc --noEmit -p . : clean.
- npx eslint on all files above: clean.

## Bug found in an existing file (not edited)

player-parts.tsx, PlayerNameButton: it tests `"round" in entry` to tell a pool
rookie pick from a saved one, but a saved RoomPick also has `round` (the draft
round) and no `slot`. A saved rookie pick reads "2027 Rookie Pick 1.undefined"
and the `number` prop is ignored. Fix: test `"slot" in entry`, as pickNumber()
in the same file does. The board list and roster panel draw the name themselves,
so they are right either way. Check other callers that pass a RoomPick
(results, log).

## For the room shell (MD-T052)

BoardView (BoardViewProps)
- seats (Seat[], its length is the team count), rounds, order (DraftOrderType),
  picks (RoomPick[], all of them), entries (PoolEntry[], [] when the pool is
  gone), mySeat, onClockPickNo (null when not on the clock, paused with no
  current pick, finished, results), latestPickNo (null on results).
- onEditPick(pickNo): pass only to the owner while paused.
- tray: the DraftTray. onGoToTray: open to half if closed, then focus the
  tray's headingRef. handleRef.current.focusBoard() is the tray's
  onBackToBoard. headingRef: the h2, for 13.5.
- layout and onLayoutChange are optional. Without them the view starts on
  Board each time it is mounted.
- The view renders its own section and h2.

TeamsView (TeamsViewProps): seats, lineup, picks, entries, mySeat, headingRef.
It renders its own section and h2.

RosterPanel for DraftView's `roster` slot: variant="rail", lineup, picks (all),
seat (the reader's), teams (count), entries.

All three need CardHostProvider for names to be buttons, and
RoomAnnouncerProvider is not needed by them. None of them speaks.

Results page: BoardView with no tray, onClockPickNo and latestPickNo null;
TeamsView as is.

## Decisions where the spec was silent or unclear

- The board help text is the table caption (not repeated under the h2). The list
  has its own help, plus the 3RR sentence.
- "Yours", "latest" and "Changed" also show on list rows. A made cell that is
  both reads "#6, yours, latest". Open cells of your own seat are not filled.
- Computer column plan tag uses resolvedCpuPlan, else cpuPlan.
- Bench rows show the position tag where starters show the spot.
- An empty team says "No picks yet." in place of the count, with open spots
  still listed.
- Teams below md: the h3 sits inside the summary, with a "+" or "-" mark that is
  aria-hidden. "Open all teams" and "Close all teams" show only below md.
  Choosing one team in "Show" opens it.
- A cell or row redrawn under focus: focus goes to the same pick, else the
  nearest earlier pick, else the board box (table) or h2 (list, teams) or
  "Your lineup" (rail).

## Unverified

Nothing was viewed in a browser or with a screen reader: sticky Round column,
sideways scroll to the column on the clock, the narrow Teams layout, both
editions. Some screen readers drop heading level for an h3 inside a summary;
check that with NVDA or VoiceOver on a phone width.
