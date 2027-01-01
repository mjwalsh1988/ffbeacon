# MD-T125 and MD-T126B: fixes for both reviews

All 18 findings of MD-T125 and all 17 of MD-T126B are fixed. Nothing was looked at in a browser
or heard with a screen reader. No database change.

"Proven" means the old behavior was put back for a moment and the new test then failed. This was
done for 17 cases: MD-T125 H1, M1, M2 (two), M3, M4, M8 (four) and M9 (five), and MD-T126B M2, M6 and
L3. The other tests pass now and were not run against the old code. Fixes that are only a class or a
comment are checked by class name or not at all, and say so below.

## MD-T125

- H1. With no player list the board and the log get no marks, so there is no count and no switch.
  Tests: a finished room, and a live room whose list failed. Proven.
- M1. The panel stays in the page until it has been closed, in a layout effect. Focus goes back to
  the control it came from, or to the view. Tests for the reader's turn and an undo. Proven.
- M2. Any strip closes at once when the reader's turn starts. When a pick puts the reader straight
  back on the clock, only the "Drafted" stamp shows, inside the band, for 2.5 seconds. The strip now
  takes a press and closes, so a press never reaches a button under it. Proven.
- M3. " Steal." is added to the one line for another person's steal. Not for a computer, a timer
  pick, or with no ADP. The comment is corrected. Proven.
- M4. The turn line after a state read has the facts of the reader's own new pick, once. Proven.
- M5. ADP is under the value in the phone layout. Test by class and words.
- M6. The figures are two by two on a phone and use the full width of the row. Test by class.
- M7. The next picks have a row of their own in the clock band. Test by class.
- M8. One answer counts in ConfirmDialog, the backdrop takes none for the first 250 ms, Start is sent
  once, and closing the start box says "The draft has not started." Proven, all four. First focus is
  still on Wait, as the review's fix leaves it, so a second Enter closes the box. It is now said.
- M9. See "Speed".
- L1. The clock bar is new for each pick. Tested.
- L2. The season picture is named "Week by week line. Best was week 6, 14.2 over. Worst was week 11,
  9.8 under." Tested.
- L3. "Ranked 44th. 120 ranked players went before him." on the strip, the panel and in speech.
- L4. The Steal tag shows only when the reader chose the pick. Tested.
- L5. The name wraps to two lines. Tested by class.
- L6. The last ten seconds also give the band a flare left edge. No motion, no size change. Tested.
- L7. A dialog with a title and no close button keeps its hidden name. Tested.
- L8. The run strip is in the heading row from sm up. Not tested.

## MD-T126B

- M1. `maybe: 2.5`. Figures below.
- M2. With nobody marked everyone is listed, with the reason in words. With marks and no match: "No
  one here is likely gone. Press Only likely gone to see everyone." Proven.
- M3. The set of players is held from the press. A row leaves only when he is drafted. The set is
  renewed when the reader's turn starts, and then the row with focus stays. Tested.
- M4. The list, the total and both spoken counts use the same set. Tested.
- M5. The pressed position button is filled and has no outline of its own. Tested by class.
- M6. New kind "lost". Two or more that wait become "Taken from your queue: A, B and C." (three names,
  then a count). A turn message turns even one into that short line. Proven.
- M7. Three rows at most, then "and 9 more in your queue." Tested.
- M8. Below lg the filters leave out the positions the strip has, in the tray too. The strip's name is
  "Good starters left. Press one to show only that position." Tested by class.
- M9. See "Speed".
- L1. The lean is inside the picture, the ages outside. Tested.
- L2. MIN_COUNTED is 5. Tested.
- L3. A taken player stays until every team has had a pick since, and an undone pick is forgotten.
  Proven for the undo.
- L4. The explainer has "No words means he is further down the list." and is in the tray too. Tested.
- L5. One key for each position and level, checked before the lines are joined. Tested.
- L6. "New messages and draft news" when both are there. Tested.
- L7. "X was just drafted." for a next best drafted from under focus. Tested.
- L8. The mark in the tray's queue is in a div, under the name. Tested.
- "Queue" stays, as decided.
- The player card says "If you wait, X is likely gone." or "could go." over the Draft button, only on
  the reader's own turn and never for a drafted player. Tested.

## Speed

- A row of the list and of the tray is a memo component. It is compared by what it says, because each
  pick makes new row objects.
- The Draft view and the tray are memoized, and the shell gives them the same objects until something
  in them changes. A state read keeps every part that says the same as before (`keepSame`).
- The compact chat reads its messages from a context, so a chat line draws the chat alone.
- While another view is open the Draft view draws nothing, and a closed tray has no rows. The search,
  the filter and how far the list was opened are kept. An open order menu in a closed tray is not.
- The marks, supply and strip are worked out from picks, the queue and the pool only.
- New tests in room-client.test.tsx count drawn player pictures: 0 for chat, for a clock event and for
  repeated reads with new "last here" times, and under 6 for a pick by another team. All proven.
- When the reader's turn starts or ends every row is drawn, as each Draft button changes.

## Measured: likely gone

New seeds, modes dealt at random, half snake and half linear, four formats with today's players.
Limit: the same four player pools, and no rooms of real people.

| Rooms | Drafts | "Likely gone" went | "Could go" went | "Should be there" stayed |
| --- | --- | --- | --- | --- |
| All computers | 48 | 84% | 41% | 77% |
| Rounds 1 to 5 | 48 | 83% | 36% | 88% |
| Rounds 6 to 10 | 48 | 87% | 48% | 71% |
| Rounds 11 to 20 | 48 | 87% | 41% | 75% |
| Half drafting by ADP | 40 | 82% | 37% | 81% |
| Half by ADP, rounds 6 to 10 | 40 | 83% | 46% | 79% |

The reviewer measured 78 percent overall and 72 in rounds 6 to 10 for 2.5, and 66 in those rounds for
the old 2. To repeat: `npx tsx --conditions=react-server scripts/mock-draft-reads-sim.ts
--pools=folder --parts=gone --orders=snake,linear --drafts=6 --seed=7127`, and `--drafts=5 --people=1
--seed=8233`. `--seed` is new.

## The computer drafts as before

No file the auto pick engine uses was changed. The fixed-seed engine tests and cpu-rules.test.ts pass.

## Checks

- npm run typecheck: no errors.
- eslint on the files touched, with no warnings allowed: clean.
- vitest on the three mock draft folders, the toast, the other users of the two shared dialogs, and the
  guard and naming tests: 189 files, 2,696 tests, all pass. No guard or naming test was edited.
- accessibility.test.tsx looked for the Not yet button in the two files the rows were in. It now looks
  in the two row files.

## For the browser check

- 360 px: a row with a long name, an injury flag and a mark. Value and ADP, figures two by two, all
  eight next picks, one position chooser.
- The "Drafted" stamp in the band at a back to back turn: it must not cover the digits or the squares.
- The strip and the panel closing as the turn comes round in an Instant room, with focus on Close.
- Start: press Start the draft twice fast, and Enter twice. A close of the box must be heard.
- "Only likely gone" over several turns from seat 1 or 12, and focus on a row as others pick.
- The flare edge in the last ten seconds, and the pressed and focused look of the strip, both editions.
- Draft view and back: search, filter and scroll place. The page is drawn again when it is opened.

## Files

New: components/mock-draft/use-latest-callback.ts, use-same.ts, board/tray-row.tsx,
draft/available-row.tsx, draft/draft-body.tsx, room/chat-slot.tsx.

Changed in components/mock-draft: announce-settings-dialog, player-card, player-parts; board/draft-tray;
draft/available-table, draft-view, list-filters, queue-panel, risk-line, run-strip, supply-strip,
taken-targets, use-available-list, use-draft-read; lobby/lobby; room/clock-band, pick-moment,
room-shell, use-draft-turn; visuals/beat-line, window-meter.

Changed in lib/mock-draft: announce-lines, announce-queue, draft-read, gone-before, pick-moment,
room-session, room-store, supply-level, team-window.

Shared: components/confirm-dialog.tsx, components/slide-up-dialog.tsx, components/toast.tsx.
Script: scripts/mock-draft-reads-sim.ts.

Tests: components/dialog-stack, components/toast; components/mock-draft/accessibility, player-card,
board/draft-tray, draft/draft-reads, draft/draft-view, lobby/lobby, room/clock-band, room/pick-moment,
room/room-client, visuals/room-visuals; lib/mock-draft/announce-lines, announce-queue, draft-read,
gone-before, pick-moment, supply-level, team-window.
