# MD-T132 review: the draft tray

Read from the code. No browser was used. Widths were worked out from the font files in assets/
(static weights, so a word can be 2 to 3 percent off), the classes and an 11 px thin scrollbar.
Verdict: saving and security are sound. Fix 1 to 5 before launch. They are layout and color only.

## Must fix before launch

### 1. HIGH. 330 to 430 px of controls still come before the first player in the card trays
`board/tray-toolbar.tsx:131-162` (TrayTools), `:95-102` (TrayChips).

"Back to the board" is about 159 px, "Order: FF Beacon rankings" about 225 and Position supply at
least 260, so the tools line never fits on one line in a card tray.

| Tray | Room for a line | Tools line | Top of the first player |
|---|---|---|---|
| Phone 360 and 390 | 336, 366 | 3 lines, 156 px | 380, or 428 when the chips take two lines |
| Side 400 | 355 | 3 lines, 156 px | 380 to 428 |
| Side 440 | 395 | 2 lines, 104 px | 328, or 376 when the chips take two lines |

The sum at 360: edge 4, header 52, rule 1, turn lines 55, toolbar 60, chips 52 or 100, tools 156.
The spec's limit at side 440 is 290.
The chips take two lines in any room with the Rookie picks chip (about 407 px with Rookies).

Failure: on a 390 by 750 phone the open tray is about 490 px tall (spec 2.5). A card is 129 px, so
NO WHOLE PLAYER shows when the tray opens, and on a shorter phone none at all. This is the owner's
first complaint and their phone request.

Fix, in the card states (phone, side 400, side 440):
- One tools line with two buttons. Show "Order: FF Beacon", with the full order name kept in the
  button's hidden text. Show "Supply", and "2 thin" when it applies, with "Position supply, 2
  running thin" as the spoken words. Drop `min-w-[260px]` there and give the button a set width
  that holds the longest form (about 140 px).
- Draw "Back to the board" after the list, beside "Show 25 more". On a phone Close does this too.
- Show the "Rookie picks" chip as "Picks" in the tray, with "Rookie" as hidden text before it.
Result: about 276 px at 390 and at side 440, and 324 at 360, where the chips may keep two lines.

### 2. MEDIUM. The bottom tray opens with about one player in view
`board/draft-tray.tsx:51` (HALF), `board/tray-table.tsx:59` (heading), `tray-toolbar.tsx`.

| Screen | Half height | Left for rows after header, toolbar, tools and table heading |
|---|---|---|
| 1280 by 720 | 288 | about 68 px, no whole row (80) |
| 1366 by 768 | 307 | about 87 px, one row |
| 768 by 1024 | 400 | about 73 px, no whole row |
| 1440 by 900 | 360 | about 140 px, two rows (66) |

The heading is two lines because "2026 finish" (92 px) and "Beat rate" (75 px) are in 54 px.
This confirms the builder's worry 11. The height left in a real 1366 by 768 browser is less again.

Fix:
- From 1280 px, put Order and Supply (short forms from 1) on the search and chips line. With the
  search at `w-56` the line needs about 1121 of the 1174 px at 1280. "Back to the board" goes after
  the list. That frees 52 px.
- Table heading on one line: "Finish" and "Beat", with " in 2026" and " rate" as hidden text.
  That frees 17 px, and the explainer already names the season.
- From 768 to 1023 px use `min(50dvh, 480px, ...)` in HALF, and the same numbers in `onDrag`.
Result: about two rows at 1366 by 768 and about two at 768 by 1024.

### 3. MEDIUM. "Wider" at 1280 px makes rows taller than the normal tray
`board/tray-table-row.tsx:73-75`, widths in `tray-table.tsx`.

At 1280 the wide tray is 689 px. The fixed columns take 476, and after the photo and padding the
player has about 120 px. Tag, team and age need about 134, so that line wraps on EVERY row. Names
over 120 px wrap too (Patrick Mahomes 138, Amon-Ra St. Brown 154). Such a row is about 125 px,
against 109 for a card in the normal tray. That is the squished look again. It is fine from about
1320 px (1366 gives 191 px).

Fix: in the wide side state under 1366 px, do not draw the 32 px photo, which is decoration. That
gives 160 px, which holds the facts line and nearly every name.

### 4. MEDIUM. On your turn, hovering a header button in the day edition makes its words vanish
`board/tray-header.tsx:31`, `app/globals.css:496` and `:775`.

`ss-row-mine` sets ink to white and leaves `--c-wash` alone. `.ss-btn-outline:hover` fills with the
wash, which is #E0E1DC by day: white on that is about 1.3 to 1. It hits Wider, To bottom, Taller,
Close and Open. On a touch screen the hover can stay after a tap, and on a phone the whole bar is the
button, so Close is unreadable just after it opens the tray.

Fix in globals.css: `.ss-row-mine .ss-btn-outline:hover { background-color: rgb(var(--c-ink));
color: rgb(var(--c-ground)); }`, which is violet on white. Look at other outline buttons inside
`ss-row-mine`, as they gain the same fix.

### 5. MEDIUM. At 320 px the Queue button runs off the side (WCAG 1.4.10, reflow)
`board/tray-row.tsx:67`, `tray-figures.tsx:42`, `tray-actions.tsx:54`.

Figures 148, gap 8 and buttons 180 need 336 px. There is exactly that at 360 and 296 at 320, and
neither side shrinks. The tray scrolls sideways by about 28 px. A 1280 px screen at 400 percent zoom
is this case, and there the tray is not clipped, so the page itself can scroll sideways. On the
reader's turn the header also needs 327 px.

Fix: `flex-wrap` on the strip and on the header, under 360 px only (`max-[359px]:flex-wrap`).

## Low

6. Side 440, strip 2 needs 398 px (210 + 8 + 180) and has 395 beside a Windows scrollbar. Queue sits
   3 px into the margin. No scrollbar comes of it. Fix: `gap-x-1.5` in the four column grid.
7. Side 440, facts line: team, age, "ADP 123.4" and "Should be there" need about 303 to 308 px of 307.
   If it wraps when a mark arrives, the row grows 20 px and the list moves. Fix: `gap-x-2`.
8. `room-shell.tsx:549`: "Go to the draft tray" opens the phone tray without the page scroll that Open
   does, so from the top of the page its lower part is under the fold. Fix: in DraftTray, set
   `risePage` whenever `phoneOpen` turns true, not only in `setPhoneOpen`.
9. With the phone tray open, a keyboard can reach board controls that lie wholly behind it, and
   nothing uncovers them without moving focus (WCAG 2.4.11). Needs a keyboard on a narrow window.
   Fix: Escape closes an open phone tray, from anywhere in the Board view. The spec says Escape does
   nothing, so this changes the spec.
10. Going back to a room with the browser's Back button can restore the page data from before the
    change, so the old place shows until a reload. Nothing saved is lost. From how Next keeps
    visited pages, not tested. Fix: keep the last choice in a module variable in
    `use-tray-layout.ts` and start from it.
11. `MD-T132-build.md` still opens with "the tray choice cannot be saved yet". 0487 fixed that.

Outside this task: on the live database `anon` and `authenticated` hold TRUNCATE on
`user_preferences` from the default grants. Row policies do not cover TRUNCATE. The site's API has no
way to send one. Worth one revoke across the public schema some day.

## 1. Saving and security: proved on the live database, rolled back

| Check | Result |
|---|---|
| Columns | text not null default 'side', boolean not null default false |
| Check constraint | side or bottom only |
| Column grants | insert and update for authenticated on both. Nothing for anon or public |
| Policies | own row only, with the three account_is_active policies restrictive |
| Own row, upsert and update | 1 row each |
| First insert, member with no row | works, the other column takes its default |
| Another member's row | update 0 rows, upsert refused by row level security |
| Bad dock value | refused by the check |
| is_admin, sleeper_league_settings, current_sleeper_league_id | permission denied |
| Anon | reads 0 rows, update refused |

The grant list was not compared with a copy from before 0487. is_admin, sleeper_league_settings and
current_sleeper_league_id have no column grant today.

Action order is right: feature, session, suspended, validate, slot, write. It shares the 120 a minute
view limit. A guest or a suspended member never reaches a room page, so neither sees a save error.
The choice is in the page data before the room is drawn. lib/database.types.ts gains only the two columns.

## 2. Must not change: holds

- One `QueueButton`, no second copy. Only a width class is passed, and 98 px holds "Queued" (about 93).
- Item 23: every state uses the shared `DraftButton` with the reason line, which stays as hidden text
  during a refusal. Item 22: queue changes go through the same `changeQueue`.
- The confirm step and pick call are the same. No engine or pick route file is in the diff.
- `NaFigure` is reused as it is. The reserved box is in every open state. Finding 7 is its one weak spot.

## 3. Accessibility: otherwise holds

- The layout buttons keep their element and focus, as the section and button keys do not change.
  Each move is said once. Wording that changes, with no pressed state, is right for these.
- Phone button: aria-expanded, aria-controls, a name, and a closed body that is `hidden` with no rows.
  Focus inside a closing tray goes to the title. No trap. It sits under the clock band and above the bar.
- The table has a caption, column and row headers. Headings run h2, h3, h4. Buttons are 44 px, 6 px apart.

## 4. Fields in each state

| Field | Side 400, phone | Side 440 | Wide | Bottom |
|---|---|---|---|---|
| Order, photo, name, position, injury, team, age | yes | yes | yes | yes |
| Value, ADP, gone mark | facts lines | figures and facts line | cells, mark under the name | cells, own mark column from 1440 |
| Finish, PPG, beat rate or N/A | yes | yes | yes | yes |
| Beat by week | player card | player card | yes | yes |
| Value bar | no, the figure is there | no, the figure is there | yes | yes |

Search and every filter are in all states. Tier headings and value drop lines stay on the Draft tab, as before.

## 5. Layout: the rest

- Side 440 header: title 159, Wider 89, To bottom 120 and gaps make 387 of 406 px. It fits, on turn too.
- 1440 and 1920 are sound in every state. One vertical scroller each.
- The board keeps 472 px, three teams, beside any side tray.
- Deviations: 98 px Queue is right. The 380 px queue column is right (the list keeps about 770 px at
  1280). Chips on the search line is right and should go further (finding 2).
- Toasts are at z 30 over a tray at z 18, so none is hidden behind it.

## 6. Tests

Would fail without the change: the same button element keeps focus and one line is said; every field in
each of the six states; the action's refusals before a slot is claimed; one save at a time with the
newest sent; the phone tray starts closed and saves no height; a refusal drawn in the turn lines' space.

Gaps:
- Nothing tests `useTrayHeight`: the toast lift (0 over an open phone tray), the bleed and the
  sticky height. The toast test only checks that the variable's name is in a string.
- `useTrayState` is not tested at its own width and height limits, only the pure `trayState`.
- No test for the scroll on Open (finding 8).
- The fake page has no layout, so findings 1 to 7 need the browser pass. Count whole rows in view at
  360 by 640, 390 by 750, 768 by 1024, 1280 by 720 and 1366 by 768.

## Checks run

- `npm run typecheck`: exit 0.
- `npx eslint --max-warnings 0` on the task's files: exit 0.
- `npx vitest run components/mock-draft app/mock-draft lib/mock-draft components/toast.test.tsx guard naming`:
  exit 0, 163 files, 2694 tests.
- Not run: build, browser.
