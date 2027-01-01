# MD-T132 second fix pass: more players in the draft tray

Measured in Chrome on the dev server, room haf1kq010a ("TEST tray fix 2"). Sizes are the browser
viewport, not the screen. The page was scrolled until the tray stood under the view links.

## Where the height went, side tray, 1280 by 720 (px)

| Part | Before | After |
|---|---|---|
| Clock band, stuck at the top | 146 | 146 |
| View links, draft progress line and gap | 64 | 64 |
| Gap under the tray | 16 | 16 |
| Tray | 494 | 494 |
| of it: header, with the top edge | 56 | 66 (holds the turn lines now) |
| of it: turn lines in the scroller | 56 | 0 |
| of it: switch and search line | 60 | 61 |
| of it: filter chips, then Order and Supply | 104 | 0 (under Filters) |
| From the tray's top to the first player | 276 | 127 |
| One player | 106 | 78 |

- At 768 and 1080 px of height the tray is 542 and 854 px. Every other figure is the same.
- The site header, the room header and the Board heading (872 px in all) are over the tray only while
  the page is at its top. There, no player is in view at 1366 by 768. "Go to the draft tray" scrolls
  to it. This was so before and was not changed.
- Nothing reserves dead space under the tray: 16 px is the page's gap.
- There was no queue strip to collapse. Beside the board the queue is the other side of the "Players"
  and "Queue 0" switch, which shares the search line.

## Whole players in view

At rest and on the reader's own turn the counts are the same in every row below.

| State | Viewport | Before | Now | Target |
|---|---|---|---|---|
| Side | 1366 by 768 | 2 | 5 | 4 |
| Side | 1280 by 720 | 2 | 4 | 4 |
| Side | 1920 by 1080 | not measured | 9, worked out (7 measured at 1904 by 902) | 6 |
| Wide | 1366 by 768 | 3 | 5 | 5 |
| Wide | 1280 by 720 | 2 | 4 | 4 |
| Bottom, tall | 1366 by 768 | not measured | 5 | 5 |
| Bottom, tall | 1280 by 720 | not measured | 5 | none |
| Bottom, half | 1366 by 768 | 3 | 3 | 3 |
| Bottom, half | 1280 by 720 | 2 | 2 | 2 |
| Bottom, half | 1024 by 768 | 2 | 2 | 2 |
| Side 400 | 1100 by 768 (before: 1024) | 2 | 3 | none |
| Phone | 390 by 750 | 3 | 3 | 3 |
| Phone | 360 by 640 | 2 | 2 | 2 |

- Every target is met. The monitor gives at most 902 px of height, so 1080 was worked out.
- "Before" comes from the first pass's report. Side at 768 and 720 was measured again: 2 and 2.
- A browser window on a real 1366 by 768 laptop is shorter, near 640 px. By the sizes that is 3 players.

## What changed

- Header: one block with the title, the turn lines under it, and the two buttons beside both.
- Filters: the phone's button, with its count, is in every side tray. Search is on the same line.
- Side is 500 px wide, not 452. By the sizes this costs no whole team at 1280, 1366, 1440 or 1920.
- New card from 1280 px (tray-compact-row.tsx). Every field is still there. Figures are 13 px bold, the
  smallest body size, and were 15. The beat rate is under the photo, the one place where the 44 px
  press area of an N/A meets no other control.
- A missing finish on that card is the words "No finish". As an N/A button it would have met the name.
- Wide rows have 4 px above and below, were 6, and a shorter position tag: 73 px, were 81.
- The turn lines keep the height a long team name once took, so a later turn does not move the list.
- The team on the clock is no longer a second visible line in the side tray. It is hidden text there,
  as on the phone, and the clock band shows it right above.

## Checked in the browser

- Turn start, side, 1366 by 768, watched through the picks before it: the first player's top stayed at 337 px, and
  the header at 62 px. At rest and on turn the first player's top is equal in the other states too,
  except bottom tall at 1024, where the page itself was scrolled differently (the offset is the same).
- Press areas on all 510 players at 1384 px: none overlap. 502 rows are 78 px. Eight are 97 to 103 px,
  where a long name beside an injury flag, or a free agent with a three digit ADP, needs another line.
- No sideways scroll in any state while paused. Night and day both looked at.
- "Narrower" kept focus after its press.

## The stored tray choice

It is kept with the member's id, which the server page now passes (memberId in RoomPageData). Another
member in the same tab starts from their own saved choice. The room also starts again when the
account changes. Covered by unit tests only, not by a second sign-in.

## A closed room that still says paused

By design. Migration 0457 says "Closed is closed_at, not a status", and the status check does not
allow "closed". The close step in 0472 sets closed_at and clears the deadline, and every answer to the
browser sends "closed" when closed_at is set. Nothing to fix.

## Files

New: components/mock-draft/board/tray-compact-row.tsx, this report.
Changed: board/draft-tray.tsx, tray-header.tsx, tray-toolbar.tsx, tray-row.tsx, tray-figures.tsx,
tray-table-row.tsx, board-view.tsx, and draft-tray, tray-rows and board-view tests;
room/use-tray-layout.ts and its test, room/room-client.tsx, room-client and room-wiring tests;
na-figure.test.tsx; app/mock-draft/page-data.ts and its test; design-spec-4.md section 10.

## Checks

All exit 0: npm run typecheck; the eslint command of the brief; vitest on components/mock-draft,
app/mock-draft, lib/mock-draft and toast (152 files, 2651 tests, the seeded engine tests and
cpu-rules among them); guard and naming tests (14 files, 101 tests). No guard or naming test changed.
Tests changed for the new design: 500 px, the turn space, Filters in the side trays, "No finish".
The new tests were not each run against the old code.

## Not verified

- 1920 by 1080, a real laptop and a real phone.
- A refusal, a very long team name and a second account, in a browser (unit tests only).
- In the wide table and the older cards an injury flag's press area still runs up to 6 px into the
  name's. That predates this pass. It is fixed in the new card only.
