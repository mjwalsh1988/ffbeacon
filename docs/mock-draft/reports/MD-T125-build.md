# MD-T125 build: live room visuals and faults (design spec 3)

Nobody has looked at this in a browser yet. Everything below is checked by type check,
lint and tests only. The list at the end is what a browser check should look at.

No database change. No guard or naming test was edited.

## Lead note items

- lib/projections/raw-column-guard.test.ts passes. The weekly line no longer reads the
  projection table itself. lib/mock-draft/pool-loader.ts uses loadProjections in
  lib/power-pulse/load.ts, the shared raw reader the guard already knows, with the pool's
  one projection source. It needs the published number and not the adjusted one, because
  the beat rate beside the line grades a source against what it published.
- The 89 failures came from a half finished rename (StatLine to StatCells). Fixed.

## Faults in part 1

- F1 to F4, tray: never opens by itself over the board. From 1280 px wide it is a column
  beside the board. Below that it is one 56 px row until opened, so a pick row stays in
  view. One scroller. Figures in columns.
- F5 to F8, board: fixed team columns, an edge on the sticky Round column, a hint that
  more teams are to the right, caption at full width.
- F9: P1 and P2.
- F10, F11, F23, spotlight: 6 px under labels, figures lined up at the bottom, "Beat
  rate" on a phone, and the right half now has value, ADP and the next best player.
- F12: one text node in the Draft button.
- F13 to F16, list: Value column, 56 px Order column, Actions as wide as its buttons. The
  first row is kept, as the spec suggests.
- F17: injury flag 8 px from the tag, still a 44 px target.
- F18: nothing is drawn with no timer. "No time limit" shows only for an empty team the
  owner has to pick for.
- F19: Read the room is in the header. The reason line is in the list heading row. The
  autopick notice is one line.
- F20: view links stay under the clock band from 1024 px up.
- F21: the shortcut hint shows from 640 px up.
- F22, phone rows: name line, team line, then four equal columns with the value first.
  PARTLY AS WRITTEN: Draft and Queue stay stacked at the right. Beside four figures they
  do not fit a 360 px screen.
- F24: queue arrows are 44 px icon buttons with the same spoken names. Draft is on line 1.
- F25, F26: one title, in the strip with the close box, for the queue and lineup sheets,
  settings, controls, fix a pick, take a team, choose a name and change settings. The
  player and member cards keep their own name heading, moved up against the strip.
- F27 to F29: one heading box on Teams, lineup cells, fixed log columns.
- F30, F31, player card: blocks hold the height while it loads. The action bar sits at the
  very bottom with nothing showing under it.
- F32, F33: controls list people, then "11 computer teams". Close the room is an outline
  button with flare text, in the controls and the lobby.
- F34: 12 px between a heading and its rule.
- F41: the start bar is a block under the heading from 1024 px up. On a phone it stays at
  the foot of the screen and the page has that much room under it.
- F42 to F47, lobby: done. Take this team is still lamp for someone who is not the owner,
  as they have no Start button.
- F48: NOT FIXED and not reproduced. I found no cause in the code. Needs a tester, ten
  tries.

## Visuals in part 2

- P1, P2: room/pick-moment.tsx. Strip for 4 seconds, 2.5 when the reader is on the clock
  again. NICE PICK or ROBBERY panel for 7 seconds with up to three facts, a Close button
  and Escape. Pointer or focus in it holds it open. No focus move, no live region, nothing
  waits for it. Uses judgePicks only. Another person's steal is a strip, a computer's is a
  mark on the board only.
- P2 speech: one sentence added to the line already said for the pick.
- P2 switch: "Show pick celebrations" in the room settings, kept in this browser. Off also
  leaves the steal words out of the spoken line.
- P3: value bars, and "Big drop after this. 3 left above it." Only with a QB, RB, WR or TE
  filter, no search, and FF Beacon or ADP order. A board with its own tiers shows those.
- P4: next 12 picks (8 on a phone), flare in the last 10 seconds, one lamp flash on the
  reader's turn, lamp sweep on the board column. The bar moves by transform, not width.
  Computers and timers of 10 seconds or less never turn flare.
- P5: lineup cells in the rail, the sheet, the phone button and the Teams headings, with a
  "Lineup set" stamp. "Your starting lineup is full." is said once.
- P6: steal and reach marks on the board, the list layout and the log, with a switch.
  Finished boards read the stored steals.
- P7: the season line in the list, the spotlight and the card, where it is a chart with a
  table. Loaded once at draft start for the first 300 players. A room started before this
  has no line.
- P11: last picks strip and run line over the list and the board. Said once when a run
  starts, not on the reader's turn, not with picks switched off.
- P12: photo, three figures and the lineup with his cell marked. "Fills your WR2 spot." is
  read with the question. The figures are outside the description, so they do not delay it.
- P13: season columns and missed game cells, tables under a disclosure.
- P14, P15, P17: done. The start screen is skipped for a late arrival and for the first
  pick.
- P23: "Average starter age 25.4" on Teams, in the live room only.

## Left out on purpose

- P16, setup faults F35 to F40, results, landing, share and entry bars: other tasks.
- The three new features: another task.

## Decisions and limits

- With no player list loaded there are no marks and no celebration, since half of the
  steal rule (ADP) is missing.
- When live updates are down and the room falls back to polling, the steal words can be
  missing from the spoken line at a snake turn.
- Missed game cells say how many games, not which weeks.
- ADP in a list row shows from 640 px up. A phone has it in the spotlight and player card.
- The value drop rule has not been run on a real pool. The spec asks for 3 to 6 groups at
  each position before launch.

## Files

New in lib: projection-week.ts. New in lib/mock-draft: weekly-beats.ts, pick-marks.ts,
value-steps.ts, position-run.ts, pick-moment.ts, lineup-spot.ts. Each has a test.

Changed in lib: calculate-projection-accuracy.ts (uses the shared week rule), and in
lib/mock-draft: types.ts, pool-build.ts, pool-loader.ts, stat-words.ts, announce-lines.ts,
room-store.ts, with tests.

New in components/mock-draft:
- visuals: use-media.ts, use-stored-switch.ts, beat-line.tsx, pick-tag.tsx, value-bar.tsx,
  season-columns.tsx, missed-games.tsx, room-visuals.test.tsx
- draft: run-strip.tsx
- room: pick-moment.tsx, draft-path.tsx, start-overlay.tsx, draft-progress.tsx,
  pick-moment.test.tsx, draft-path.test.tsx

Changed in components/mock-draft:
- top level: player-parts, player-card, member-card, injury-flag, injury-section,
  read-the-room, announce-settings-dialog
- visuals: lineup-row
- board: board-table, board-cell, board-list, board-view, draft-tray
- draft: available-table, spotlight-card, draft-confirm, draft-view, queue-panel,
  roster-panel, phone-sheets, use-available-list, use-draft-step
- room: room-shell, room-client, clock-band, view-links, room-header, autopick-notice,
  take-team-dialog, use-room-voice
- lobby: lobby, seat-row, plan-select, name-dialog
- owner: owner-controls, fix-pick-dialog
- teams: teams-view. chat: log-panel. results: results-view (passes stored steals)

Shared files outside the mock draft:
- components/bottom-sheet.tsx and components/slide-up-dialog.tsx: an optional title prop.
  Nothing changes for a dialog that does not pass it.
- app/globals.css: the "Mock draft room" block at the end.

Existing tests changed because the spec changed the words or sizes they checked: clock
band, autopick notice, injury flag, room announcer (one more switch), owner controls,
phone sheets, draft tray, board view.

## Checks

- Type check, whole project: no errors.
- eslint on components/mock-draft, lib/mock-draft and the shared files: clean.
- vitest on components/mock-draft, app/mock-draft, lib/mock-draft, every guard and naming
  test, projection week and projection accuracy: 149 files, 2,436 tests, all pass.

## What a browser check should look at

Use 360, 390, 1024, 1280 and 1512 px, night and day.

1. Draft list at 1280 and 1512: do Value, three figures and both buttons fit beside the
   320 px rail without squeezing the name? This is the likeliest layout problem.
2. Phone rows at 360: four columns of figures, and the beat line inside its column.
3. Make a pick: strip, stamp, and that it covers nothing needed. Then a steal: panel,
   bars, Close, Escape, and that it goes when the reader is on the clock.
4. Clock: bar and digits turn flare at 10 seconds. The lamp flash covers the words for a
   moment as a turn starts. Is that short enough?
5. Scroll the room: band, view links and progress line stay stacked with no gap.
6. Board on your turn: tray beside it from 1280, closed row below that, a pick row in view
   on a phone.
7. Lobby on a phone: start bar does not cover the last rows. Two lines for each open team.
   Two columns of teams on a desktop.
8. Dialogs on a phone and desktop: title beside the close box, no empty strip.
9. Player card: no jump on load, bar flush with the bottom, season line with real data.
10. Start a draft where the reader does not pick first: "Round 1" for under a second.
11. Reduced motion on: everything is there, nothing moves, no start screen, no bars.
12. F48: press Start in the confirm box ten times.
13. Value drops with each position filter on a real pool: 3 to 6 groups for each.
