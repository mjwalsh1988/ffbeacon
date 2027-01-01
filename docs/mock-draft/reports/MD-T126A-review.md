# MD-T126A review: compare, lineup preview, real draft range, 30 day change, stacks

Findings only. Code was read and live data was queried read only. No browser was used, so the
compare table at 360 px is checked by arithmetic, not by eye.

Counts: 1 high, 5 medium, 8 low.

## High

### H1. The confirm step tells the reader a starter goes to the bench
- Where: lib/mock-draft/lineup-spot.ts, spotFor (the findIndex over `after` and `now`). Used by
  components/mock-draft/draft/use-draft-step.tsx and room/room-shell.tsx.
- Wrong: it looks only for a spot that was open and is now taken. With a full lineup there is
  none, so a player who beats a starter is announced as "Goes to your bench." With an open spot
  it names the spot that fills, not the one he takes.
- Failure 1: one RB spot and no flex, holding the back ranked 5. Draft the back ranked 2. The
  card says "He would start at RB. Player 5 would go to your bench." The confirm step then
  says "Goes to your bench."
- Failure 2: one QB spot and a superflex, holding the quarterback ranked 9. Draft the one
  ranked 2. The card says "He would start at QB." The confirm step says "Fills your superflex spot."
- Fix: make previewLineup the only source. Replace the body of spotFor, and drop its own WORDS
  map, its `him` object and the unused imports:

      export function spotFor(lineup: LineupSlots, mine: readonly RoomPick[], entry: PoolEntry): LineupSpot | null {
        if (entry.kind !== "player") return null;
        const { starters, index, words } = previewLineup(lineup, mine, entry);
        return { starters, index, words };
      }

  No caller changes. Update the file header and the LineupSpot comments ("the lineup with him
  in it", "He would start at WR2."). In lineup-spot.test.ts the expected words become "He would
  start at WR2.", "He would start at QB." and "He would go to your bench.". Add a full lineup
  case with a better player, and one that asserts spotFor(...).words equals previewLineup(...).words.

## Medium

### M1. The spotlight makes the same false claim
- Where: components/mock-draft/draft/spotlight-card.tsx, spotlightReason, last line.
- Wrong: with no open spot it always says "Adds depth. Your starters at running back are set."
  For a better back, his card says "He would start at RB1."
- Fix: pass the lineup to SpotlightCard from draft-view.tsx (`lineup={props.lineup}`). When no
  open spot fits, call previewLineup(lineup, mine, entry) and, if index is not null, show its
  `words`. Keep "Adds depth" only for index null. Add that case to parts.test.tsx.

### M2. Shift and Tab can leave the compare dialog after "Take out"
- Where: compare-dialog.tsx `remove` focuses the title; components/slide-up-dialog.tsx, onKey.
- Wrong: the title has tabindex -1, so it is not in FOCUSABLE and it sits before the first item
  in it. Shift+Tab from it is not caught. It lands on the full screen "Close dialog" button
  behind the panel, and the next Shift+Tab goes to the card or page behind. Escape then acts on
  the card, since isTopDialog follows focus. The player card's own title has the same hole.
- Fix in slide-up-dialog.tsx: add tabIndex={-1} to the backdrop button, and wrap on Shift+Tab
  from anything at or before the first item:

      const at = document.activeElement;
      const before = at === first || !sheetRef.current.contains(at) ||
        Boolean(at && at.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (event.shiftKey && before) { event.preventDefault(); last.focus(); }

  Add a test: Take out, then Shift+Tab, and focus is on the last button of the compare dialog.
  This is a shared file, so the lead should assign it.

### M3. Pick numbers are not in the room's own scale, and the compare table does not say so
- Where: lib/mock-draft/market-words.ts, visuals/draft-range.tsx, compare-dialog.tsx.
- The scaling itself is right: ((pick - 1) x 12 / teams) + 1, in lib/draft-value/room-adp.ts.
  The card adds "Pick numbers are set to a 12 team draft." The compare row "Picks 18 to 41 in
  113 drafts" has no such note.
- Failure: in a 10 team room, 41 means the first pick of round 5 (12 team pick 49 is the first
  of round 5; 41 is round 4, pick 5). The same place in this room is pick 34. Someone on pick 36
  reads "18 to 41" as still inside his range, when by round he has already gone past it.
- Fix: convert for the room when drawing: Math.round(((pick - 1) * teams) / 12 + 1) for the
  earliest, latest and middle picks. Pass settings.teams to DraftRange and CompareInput, and
  change the note to "Pick numbers are set to this room's 10 teams." Put the same note under the
  compare table when the Real drafts row is there. Smallest acceptable fix: add the existing 12
  team sentence under the compare table.

### M4. A failed read removes the feature for the whole room, with no retry and no record
- Where: lib/mock-draft/pool-loader.ts, orLeftOut. fetchAllRows does not retry.
- Right today: a failure is absent, not "no history". But one dropped request at draft start
  removes the change or the range for every reader for the life of the room. Only a server log
  says why, and on screen it looks the same as a format with no data.
- Fix: try the read a second time inside orLeftOut before giving up. If the lead wants it said
  on screen, save a flag on the snapshot and show "The 30 day change did not load for this
  room." once in the Dynasty market part.

### M5. The middle pick is drawn as a hidden copy beside a spoken copy
- Where: visuals/draft-range.tsx. "Yellow mark: middle pick, 27" is aria-hidden text, and the
  same 27 is in the aria-label. CLAUDE.md: a figure is one real text node, never drawn twice.
  It also names the mark by its color alone.
- Fix: put it in real text under the sentence, "His middle pick is 27, the narrow mark on the
  bar." Make the whole bar aria-hidden, as the sentence and this line then say all of it. Remove
  role img, the summary and the middle span. Update the test that looks for the img label.

## Low

- L1. pool-loader.ts, loadTrends. If the read works but finds no rows at all for the source and
  format, every player gets "No 30 day value history", which is a placeholder for a feature with
  no data. It cannot happen today. Fix: return null when rows.length is 0, so the field is left
  out. Add a test.
- L2. pool-loader.ts, loadTrends. Nothing checks the age of the trend row. If the nightly job
  stops for a week, "Up 340 in 30 days" describes an older month beside today's value. Fix:
  select updated_at and leave the feature out (log it) when the newest row is over 3 days old.
- L3. The change is worked out on the value without FF Beacon's own formula adjustments
  (formula_offset in lib/calculate-trends.ts). The value beside it includes them. Today that
  moves one player by at most 56 points of 677 checked per format, and it matches the rankings
  page. Fix: correct the ValueTrend comment in types.ts, which says it is the change in "his
  value". No change on screen needed.
- L4. "Real startup drafts" is not proven for every draft. 14 of about 120 superflex TE premium
  drafts from 2026 have no league attached. Most have 10 to 13 different people picking, but one
  has 100 of 250 picks with no person, and one of the one quarterback drafts has 66 of 322.
  Those two look like practice drafts. A few 7 to 10 round drafts are counted too. Fix for the
  lead to decide: leave drafts with blank pickers out in room-adp.ts (this also feeds the draft
  value model), or accept it.
- L5. player-card.tsx, StackLine is shown for a player another team has drafted, so "Pairs with
  your quarterback" stands on someone the reader cannot have. Fix: show it only when
  `!drafted || team.picks.some((pick) => pick.entryId === entry.entryId)`.
- L6. use-compare.ts. Adding to a full list silently removes a drafted player. Fix: have toggle
  report who was removed and say it through the announcer: "Bo was taken off the list. He has
  been drafted."
- L7. slide-up-dialog.tsx, FOCUSABLE has no `summary`. The new "Show your starters with him in"
  is a summary. If it or another summary is the last stop in a card with no buttons after it,
  Tab wraps before reaching it. Fix: add `summary` to FOCUSABLE.
- L8. market-words.ts, rangeBar. When the earliest pick is at the right end of the scale (pick 60
  every time), left is 100% and the 4 px minimum width is drawn outside the box. Fix: in
  draft-range.tsx use left: min(X%, calc(100% - 4px)) for the span.

## Questions in the brief, answered

- Source and format: the trend and the value both use FFBEACON_SOURCE_SLUG and the room's
  format. Rooms are FF Beacon only by plan, and the label uses the display name. In dynasty
  superflex TE premium, 0 of 691 trend rows have a current value that differs from the newest
  stored value. 20 of 711 recent players have no trend row.
- History by source, rows that pass the 30 day check: FF Beacon 675 of 691 in each of the four
  dynasty formats; KTC 448 of 466 in three; DynastyProcess 552 of 573 in two; FantasyCalc 381 of
  402 in two.
- Range, players with 10 or more drafts in 2026: superflex TE premium 516, superflex 320, one
  quarterback 287, one quarterback TE premium 0. In 2025 only superflex TE premium has any (399).
  No player is counted twice in one draft.
- Reads: once, at draft start, paged, ordered by a unique key. None on the page render or per pick.
- Pool size: stored in mock_draft_room_pools, fetched once by each reader from GET /pool, never
  on the live channel. The one stored pool is 484 KB as text for 600 entries, so 17 to 34 KB is
  4 to 7 percent more before compression. It does not matter for first load.
- NFL teams: every team code on the board is in the site's list; 60 players have none and never
  match. Teams are as of draft start.

## Checks

- npm run typecheck: no errors.
- eslint on the reviewed files: clean.
- vitest on lib/mock-draft, components/mock-draft, guard and naming tests: 142 files, 2,360
  passed. No failures, so none from the other build agent.
- Not checked: a browser, both editions on screen, three players at 360 px (the table works out
  at 358 px wide, about 78 px of text in each player column), a real screen reader.
