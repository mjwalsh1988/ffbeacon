# Mock draft design spec 4: the draft tray on the board, and the chat view

Written 2027-01-01 from the code. Nothing here was looked at in a browser, so every
height is worked out from type sizes and padding. Section 7 says what to measure.
"MD/" means `components/mock-draft/`. Design spec 3 still holds where this is silent.

Contents
- 0. What exists today
- 1. Tray: states, sizes, rows
- 2. Tray: controls, saving, phone
- 3. Chat view
- 4. Build list for the tray
- 5. Build list for the chat
- 6. Must not change
- 7. Browser checklist
- 8. Open questions
- 9 and 10. Changes after the reviews of the tray
- 11. Maximized room

---

# 0. What exists today

Board tab, 1280 px and wider and at least 480 px tall (`DOCKED_TRAY`, `MD/visuals/use-media.ts:6`)
- The tray is a fixed 400 px column beside the board (`MD/board/board-view.tsx:141`), sticky,
  `100dvh - band - 80px` tall (`MD/board/draft-tray.tsx:62`). No width or position choice.
- Everything is in one scroller, in this order: clock line, reason line, Back to the
  board, Order, supply strip two by two, a paragraph, search, filter chips, then the first
  player (`draft-tray.tsx:402-503`). About 500 px of controls come before the first name.
  "Your queue" comes after all the players.
- A row (`MD/board/tray-row.tsx`) has: order, 28 px photo, name, position tag, injury flag,
  a Queued tag, the "Likely gone" mark, finish, PPG, beat rate with its small line, and one
  button: Draft (or Choose, or Not yet). About 200 px is left for the name and the
  figures, so they wrap, and a row is about 130 to 150 px tall.
- THE TRAY HAS NO QUEUE BUTTON. A player can be queued from the Draft tab or the player
  card only. Value, ADP, team and age are not in the tray either. The card has them.

Board tab, narrower than that
- The same tray is at the foot of the board, sticky over the bottom bar, not a dialog and
  not a bottom sheet. Three heights: a closed 56 px row, half (`min(40dvh, 400px)`) and
  tall. Open, Close, Taller and Shorter buttons, and a grip to drag (`draft-tray.tsx:46-69`).
  The height is saved per room (`mock_draft_member_views.tray_stop`).
- On a phone half is about 300 px, and the controls fill all of it.

Draft tab
- `MD/draft/available-table.tsx` and `available-row.tsx`: a real table. From 1280 px it has
  Order, Player, Value with ADP, Next pick, Finish, PPG, Beat rate, Actions, with Draft over
  Queue. Below 1280 px the figures stack under the name, and the buttons are side by side
  from 1024 to 1279 px only.
- On a phone "Queue (n)" and "Lineup (n of m)" open `components/bottom-sheet.tsx`
  (`MD/draft/phone-sheets.tsx`). `components/slide-up-dialog.tsx` holds the player card.

Chat tab
- `MD/chat/chat-tabs.tsx` has Chat and Log tabs at every width, one panel at a time, each as
  wide as the page (up to 1464 px).
- `MD/chat/chat-line.tsx` draws every message the same: tile, name, time, text, More button,
  a rule under it. Only the tile color tells your own message apart.
- `MD/chat/chat-panel.tsx` has the list (`role="log"`, `aria-live="off"`, one tab stop, arrow
  keys), a count of new messages, and the form. It is also drawn in the Draft tab's side
  column (`compact`), the lobby and the results page.
- "Read chat aloud" is All, Only when closed, or Off. The room announcer speaks, never the
  list. Report, Remove, Mute and Unmute are in each line's More menu.

---

# 1. Tray: states, sizes, rows

## 1.1 The states

Two member choices, `dock` ("side" or "bottom") and `wide` (true or false), and the screen
decide the state. One pure function, `trayState()`, gives the answer (section 4).

| Screen | dock side | dock side, wide | dock bottom |
|---|---|---|---|
| Under 768 px, or under 480 px tall | phone tray | phone tray | phone tray |
| 768 to 1023 | bottom | bottom | bottom |
| 1024 to 1279 | side, 400 px | side, 400 px | bottom |
| 1280 and up | side, 440 px | side, wide | bottom |

- At 768 to 1023 a side tray would leave fewer than two teams in view, so the position
  button is not drawn. At 1024 to 1279 Wider is not drawn, as there is no room to give it.
  The saved choice is kept and comes back on a wider screen.
- THE SMALLEST BOARD is 472 px wide: the 64 px Round column and three 136 px teams. No
  side tray may take it under that. The board keeps its own sideways scroll, and "Teams 1 to
  3 of 12" with Previous and Next updates by itself (`use-visible-teams.ts` watches the size).

## 1.2 Measurements

`C` is the content width. Desktop figures allow for a 15 px page scrollbar.

| Screen | C | Side | Board beside it | Wide | Board beside it | Bottom |
|---|---|---|---|---|---|---|
| 360 | 328 | | | | | phone tray, 360 |
| 390 | 358 | | | | | phone tray, 390 |
| 768 | 692 | | | | | 753 |
| 1024 | 929 | 400 | 505, 3 teams | | | 1009 |
| 1280 | 1185 | 440 | 721, 4 teams | 689 | 472, 3 teams | 1265 |
| 1440 | 1345 | 440 | 881, 6 teams | 760 | 561, 3 teams | 1425 |
| 1920 | 1464 | 440 | 1000, 6 teams | 760 | 680, 4 teams | 1905 |

Grid on the wrapper in `board-view.tsx`, `items-start gap-6`:
- side 400: `minmax(0,1fr) 400px`
- side 440: `minmax(0,1fr) 440px`
- wide: `minmax(0,1fr) min(760px, calc(100% - 496px))`
- bottom and phone: no grid. The tray is under the board in the page.

At 1280 px the side tray takes 40 px more than today, so the fifth team is cut at its edge
where it was whole. That is the price of rows that are not squeezed.

Heights
- Side: as today. `top: calc(var(--md-band-h, 0px) + 64px)`,
  `height: calc(100dvh - var(--md-band-h, 0px) - 80px)`.
- Bottom, closed: 56 px.
- Bottom, half: `max(260px, min(40dvh, 400px, calc(100dvh - var(--md-band-h, 0px) - var(--md-links-h, 0px) - var(--tab-bar-h, 0px) - 220px)))`.
  The 220 px is the least board left in view: the team names and one round. On a screen so
  short that both do not fit, the tray keeps its 260 px and the member can close it.
- Bottom, tall: as today, capped at 640 px from 1024 up.
- Phone, closed: 56 px. Phone, open:
  `max(320px, calc(100dvh - var(--md-band-h, 0px) - var(--tab-bar-h, 0px)))`.
- Under 480 px of height every sticky part is static, as today. Keep those classes.

Full screen width at the bottom: the bottom and phone tray reach both edges of the screen.
Do not use `100vw`, which adds a sideways scroll beside a scrollbar. `useTrayHeight` already
measures. Have it also measure the tray's parent and set, on the section, `--md-bleed-l`
(the parent's left edge) and `--md-bleed-r` (`documentElement.clientWidth` minus its right
edge), in a layout effect and on resize. Then `margin-left: calc(-1 * var(--md-bleed-l, 0px))`
and the same on the right. Inside, the header and the body are padded back by the same two
values, so text lines up with the page. On a phone the inside padding is 12 px instead.

## 1.3 The parts of an open tray, top to bottom

One scroller: the tray body (`ss-scroll`, `overscroll-contain`). Nothing in it scrolls on
its own. The header is outside it.

1. HEADER, 56 px, never scrolls. Title, then the controls of section 2.1.
   - Title: `h3`, "Draft from here", `ss-display`, 24 px (20 px on a phone).
   - ON THE READER'S TURN the whole header is `ss-row-mine` (Beacon violet, the color of the
     reader's own things on this site) with a lamp tag "Your turn" after the title. Off turn
     it is `bg-wash`. Only the fill and the tag change. The size does not. `ss-row-mine`
     resets the tokens inside it, so the outline buttons stay readable.
   - The tag is plain text, not a live region. The room already says the turn.
   - In the bottom state from 1024 px up, part 2 sits in the header between the title and the
     controls.
2. TURN LINES, `min-h-[47px]` (two lines of 15 px), in the scroller, not sticky. The
   existing clock line and `ReasonLine`. Keep `id={reasonId}`. A refusal takes this same space:
   while there is one, draw it here and give the turn `ReasonLine` the `sr-only` class. So
   neither a turn starting nor a refusal moves the list.
3. TOOLBAR, sticky at the top of the scroller, `bg-wash`, `z-[5]`, 8 px above and below.
   - The switch, a `role="group"` named "Show in the tray" with two `ss-seg` buttons and
     `aria-pressed`: "Players" and "Queue 3" (spoken "Queue 3 players"). Not drawn without a
     team. Not drawn in the bottom state from 1280 px, where both show at once.
   - Search, the rest of the line, 44 px tall, with a visible search icon (aria-hidden), a
     placeholder "Search players" and a real `label` in `sr-only`. Hidden on the Queue side.
4. FILTER CHIPS, one line in most rooms and two at most. Chips in the tray are tighter:
   `!min-w-11 !px-2.5`. Same buttons, same names, and here all of them at every width (leave
   `onStrip` out, as the supply strip is closed at first). Sticky under the toolbar only on a
   screen at least 760 px tall. On a shorter one they scroll away, so the list has the room.
5. TOOLS LINE, not sticky: "Back to the board", `OrderControl mode="tray"`, and a new button
   "Position supply" (`aria-expanded`, `aria-controls`) that shows the existing
   `SupplyStrip` and its paragraph under the line. Closed at first, and the strip's words are
   unchanged. In the wide and bottom states the strip is four across.
   While a position is thin, last or gone, the button has a small lamp square (aria-hidden)
   and the words "1 running thin" or "2 running thin" inside it, counted with `supplyLevel`.
   Draw this button last on the line with `min-w-[260px]`, so its words do not wrap the line.
6. NOTES, where they apply: the fallback line, the skipped board line, the rookie picks line.
7. THE LIST, 1.4 or 1.5, then "Show 25 more", then the PPG explainer.

On the Queue side parts 4 to 7 give way to the queue (1.6).

`--md-tray-stick` on the scroller is the height of its sticky block: 60 px, or that and the
chips on a tall screen. Measure it with the observer already in `useTrayHeight`. Use it for
`scroll-padding-top`, so a focused row is never under the toolbar, and for the table
heading's `top`.

## 1.4 Rows as cards: side 400, side 440 and phone

An `ul` of `li`, as now. Padding 8 px above and below, one `border-line-soft` rule, and a
4 px left edge: `border-l-lamp` when queued, else transparent. Two strips.

```
 [ 1] [photo] Name  [WR] flag                       strip 1
      [ 40  ] SF   age 24   ADP 3.2   Likely gone
 8,123  WR10  16.3  34%           [Draft] [+ Queue]  strip 2
 VALUE  FINISH PPG  BEAT
```

Strip 1: grid `28px 40px minmax(0,1fr)`, gap 8 px.
- Order number: `ss-fig`, 15 px bold. `EntryPhoto` 40 px.
- Name: `PlayerNameButton`, 16 px bold, with `inline-flex items-start pb-5`. The text line
  is 24 px and the 20 px under it makes the 44 px target. The line of facts is pulled up
  over that padding with `-mt-5 pointer-events-none`, so a press on it still opens the card,
  and a name on two lines is never covered.
- `EntryTag` (the filled or outlined tag is the position mark: no second color code) and
  `InjuryFlag` on the name's line. Nothing is cut with an ellipsis. A long name wraps.
- Facts line, 20 px, 13 px type, `text-ink-muted`.

Strip 2: 44 px tall, 4 px under strip 1, starting at the row's left edge. Figures on the left,
buttons on the right with `ml-auto`. Each figure is `ss-fig` 15 px bold in ink, with an
`ss-label` under it in `text-ink-muted`. The columns have set widths, so figures line up down
the list.

Where every field is:

| Field | Side 440 | Side 400 and phone |
|---|---|---|
| Order, photo, name, position, injury | strip 1 | strip 1 |
| Team, age | facts line | facts line 1 |
| Value | strip 2, column 1 (48 px) | facts line 1, "Value 8,123" |
| ADP | facts line, "ADP 3.2" | facts line 2 |
| Likely gone mark | facts line, last | facts line 2, last |
| Finish | strip 2 (44 px) | strip 2 (44 px) |
| PPG | strip 2 (40 px) | strip 2 (40 px) |
| Beat rate, or N/A with its description | strip 2 (36 px) | strip 2 (36 px) |
| The small beat line | player card | player card |
| Stat season | " in 2026" after the Finish label, `sr-only`, and said in the explainer under the list | the same |

- The facts line, or both lines, is ALWAYS there (`min-h-5`, `min-h-10`), with or without the
  mark. The marks come and go as turns change, and a row must not change height for them.
- A missing finish ("Rookie, no games yet", "Did not play in 2026") takes the finish and PPG
  columns together, 13 px, two lines at most. No ADP is "No ADP", no team is "Free agent". Use
  the words from `lib/mock-draft/stat-words.ts`.
- "No market value" does not fit a 48 px column. In the side 440 row it goes at the start of the
  facts line, and that row's facts may take a second line.
- A rookie pick has "Ranks about 36th overall" in the facts line and, where it applies,
  "Opens after 1.01 is taken." in strip 2 in place of the figures, with its `lineId`.

Row height, with the name on one line: 109 px at side 440, 129 px at side 400 and on a phone.
Today it is 130 to 150 px with fewer facts and one button. A name on two lines adds 24 px.

Buttons, on one line, 6 px apart, 176 px in all:
- `DraftButton`, `!px-1 w-[76px]`. The set width holds "Draft", "Choose" and "Drafting".
- `QueueButton`, `!px-2 w-[94px]`. The one from item 38, as it is. It sizes itself to its
  longest label, and the set width keeps both buttons in line down the list. If the browser
  check finds 94 px too tight for "Queued" with its check mark, widen it in both places.
- "Not yet" takes the whole 176 px. A watcher has no buttons, and the figures spread out.
- Queue is drawn when the reader has a team and the row can be drafted, on or off the clock.

## 1.5 Rows as a table: side wide and bottom

A real table, new file `MD/board/tray-table.tsx`, `ss-table` with 6 px cell padding above and
below and 10 px between columns. Caption (`sr-only`): "Available players, FF Beacon rankings
order.", built with `orderName` as on the Draft tab. The heading row is sticky at
`--md-tray-stick` on `bg-wash`, in `ss-label`.

| Column | Width | Holds |
|---|---|---|
| Order | 36 | the number, with the 4 px lamp edge when queued |
| Player (`th scope="row"`, `abbr` the name) | the rest | photo 32, name and flag on line 1, tag, team and age on line 2, the mark on line 3 |
| Value | 76 | `ValueBar`, then ADP |
| Next pick | 146 | the mark. From 1440 px in the bottom state only, and then line 3 goes |
| 2026 finish | 60 | |
| PPG | 48 | |
| Beat rate | 68 | the figure or N/A, and the small beat line |
| Actions | 180 | Draft and Queue on one line, as in 1.4 |

- Player gets about 187 px at 1280 wide, 258 px at 1440 wide, 216 px at 768 bottom and 365 px
  at 1280 bottom.
- Row height: 80 px with the mark under the name, 66 px with the Next pick column. Line 3 is
  always there (`min-h-5`) while the reader has a team.
- A missing finish spans Finish and PPG (`colSpan={2}`). A rookie pick spans Value to Beat rate.
- Every field of the Draft tab's table is here. Tier headings and value drop lines stay on the
  Draft tab only, where they are today.

## 1.6 The queue in the tray

- Rows as now (number, 28 px photo, name, the mark), 60 px tall, with `DraftButton` and a
  `QueueButton queued` at the right on one line, in the same widths. So a player can be taken
  off the queue here too. Moving up and down stays in the Draft tab's queue.
- One line under the heading: "To change the order, use your queue on the Draft view." Only
  with two or more players.
- `h4` "Your queue", 24 px. Empty: "Your queue is empty. Use the Queue button on a player to
  line him up." (the Draft tab's words). `TakenTargets` under the list as now.
- Bottom state from 1280 px: a column 320 px wide at the right, 24 px from the list, with no
  scroll of its own. It scrolls with the list.
- Anywhere else it is the Queue side of the switch. Both sides keep their state: search,
  filter and rows are in `useAvailableList`, which stays mounted.

## 1.7 Empty, loading, finished

- Nothing matches: the existing line and Clear button, 24 px under the tools.
- No player list yet: as now there is no tray and `PoolWait` speaks for it. Do not add a
  skeleton. The board keeps the whole width.
- Finished: the board alone, full width, no tray column. Today a finished room has no tray from
  the shell already (`room-shell.tsx:552`). Keep that.

## 1.8 What premium means here

- Three fonts with set jobs: Big Shoulders for the title and headings. Schibsted Grotesk for
  names and words. Martian Mono for every figure and label, so digits line up.
- Type sizes in the tray: 24, 16, 15, 13 and 11 px (and the 20 px title on a phone).
- Spacing in steps of 4: 4 inside a strip, 8 between parts, 16 between groups.
- One heavy edge: the 4 px `border-accent` at the top of the tray. One mid rule under the
  header. Soft rules between rows. No boxes around rows.
- Lamp is kept for what can be acted on or is yours: the Draft button on your turn, and the
  edge of a queued row. Off turn Draft is the muted `ss-btn-waiting` of item 23.
- Row hover (mouse): `bg-ground`, 180 ms, no move.
- Nothing wraps to a line of its own by accident: every field has a place at every width.

---

# 2. Tray: controls, saving, phone

## 2.1 The buttons

In the header, right side, `ss-btn ss-btn-outline ss-btn-sm`, icon 16 px (`aria-hidden`) and a
word. Order in the page and for Tab:

| Order | Button | Drawn in | Icon (lucide) | Shows | Spoken name |
|---|---|---|---|---|---|
| 1 | Width | side, from 1280 | ChevronsLeft / ChevronsRight | Wider / Narrower | Wider draft tray / Narrower draft tray |
| 2 | Height | bottom, open | ChevronsUp / ChevronsDown | Taller / Shorter | Taller draft tray / Shorter draft tray |
| 3 | Open | bottom, phone | ChevronUp / ChevronDown | Open / Close | Open draft tray / Close draft tray |
| 4 | Position | from 1024 | PanelBottom / PanelRight | To bottom / To side | To bottom, move draft tray / To side, move draft tray |

- Each is a plain button whose words say what a press does, like Taller and Shorter now. So
  no `aria-pressed`: a button that changes its words and its pressed state says it twice.
- Open has `aria-expanded` and `aria-controls={bodyId}`, and with Height is described by the
  existing hidden state line. On a closed tray `aria-controls` still points at the body, which
  stays in the page with `hidden`.
- Give each a fixed `key`, and draw Position last always. When the tray moves, only classes and
  styles on the same section change: no portal, no second copy, no new `key` on the section.
  So the pressed button is the same element and keeps focus.
- After a move, in a layout effect, call `scrollIntoView({ block: "nearest" })` on the pressed
  button. Instant, no smooth scroll.
- Moving to the bottom opens the tray to half if its saved height is closed, or it would look
  as if it had gone.

## 2.2 What is said, once, through the room announcer

Use `announcer.now`, as the reader asked for it. Never `aria-live` of its own.
- Wider: "Draft tray is wider, with more columns."
- Narrower: "Draft tray is back to its normal width."
- To bottom: "Draft tray moved to the bottom of the screen."
- To side: "Draft tray moved beside the board."
- Open, close, taller, shorter: the existing lines. On a phone the open line is "Tray open."
- A change that comes from the screen's size (a turned tablet) is not announced.

## 2.3 Motion

- Open, close, taller and shorter slide, 220 ms, `cubic-bezier(0.16, 1, 0.3, 1)`, with
  transform only: note the section's top before, and after the change play
  `translateY(oldTop - newTop)` to none with `element.animate`, where it exists. The height
  itself is not animated. Skip it under `prefers-reduced-motion: reduce`.
- Width and position change at once, with no motion.

## 2.4 Saving: per account

Owner ruling. Migration 0486 is live: `user_preferences.mock_draft_tray_dock` ("side" or
"bottom", default "side") and `mock_draft_tray_wide` (default false).

Shared module `lib/mock-draft/tray-layout.ts` (safe in the browser):
`TrayLayout { dock: "side" | "bottom"; wide: boolean }`, `DEFAULT_TRAY_LAYOUT`,
`isTrayDock(value)`, and `trayState(layout, screen)` for the table in 1.1.

Read
- `app/mock-draft/page-data.ts`, `readMockDraftPageData(userId)`: add one read of the two
  columns from `user_preferences` with `.eq("user_id", userId).maybeSingle()`, in the existing
  `Promise.all`. No row gives the default. An error is logged and gives the default, as a room
  must open without it. Return it as `trayLayout` in `RoomPageData` (`MD/room/room-client.tsx`).
- It reaches the browser as a prop with the page, before the room is asked for, so the first
  tray drawn is already in place. Nothing is read from localStorage.

Write
- New server action `saveTrayLayoutAction(change: { dock?: TrayDock; wide?: boolean })` in
  `app/mock-draft/actions.ts`, in this order: the feature switch, `checkSession` (the user id
  comes from here and never from the caller), `suspendedRefusal`, validate (a plain object with
  one or both known keys, `dock` by `isTrayDock`, `wide` a real boolean, nothing else), then
  `claimSlot("view", userId)`, then the write.
- Write with the member's own client, so row level security applies:
  `upsert({ user_id, ...only the changed columns }, { onConflict: "user_id" })`, the pattern in
  `app/actions/preferences.ts`. Return `{ ok: true }` or `{ ok: false }`.
- `lib/database.types.ts` must be regenerated first. It did not have the two columns when this
  was written.

In the browser: new hook `MD/room/use-tray-layout.ts`, called in `Room` in `room-client.tsx`,
so the choice lives as long as the page.
- A press changes the screen at once, then saves. Saves go one at a time. A press during a save
  waits, and only the newest state is sent after it.
- If the last save fails: keep the choice on screen, and say once, and show under the tools
  line of the tray, "Your tray choice was not saved. It stays this way until you leave this
  page." Shown until a later save works. Said again only after a save has worked in between.

Not saved: the phone tray, which starts closed on every visit and is plain component state in
the shell, so it survives a change of view. The closed, half and tall heights of the bottom
state keep their existing per room save (`tray_stop`, `changeTray`). A phone neither reads nor
writes `tray_stop`.

## 2.5 The phone tray

Closed, 56 px, on the bottom bar: the title, the "Your turn" tag when it is, and Open. The
Open button has an `::after` that covers the whole header (`after:absolute after:inset-0`,
header `relative`), so a tap anywhere on the bar opens it while there is one real button.
Close works the same way when it is open.

Open, it fills the space between the clock band and the bottom bar, about 490 px at 390 by 750.
So the team on the clock, the time left and the next picks are always in view above it, and
the room's bottom bar below it. Two states only. Taller and Shorter are not drawn.

- It can never cover the clock band: it is `position: sticky` inside the wrapper that starts
  under the band. Keep it sticky. Do not make it `fixed`.
- If the page has not been scrolled, the band is still low on the screen, and part of the open
  tray would be under the fold. On the reader's own Open press, scroll the page just enough
  that the wrapper's top meets the bottom of the band (instant under reduced motion).
- Dragging is extra. The grip stays (aria-hidden, 48 px wide, `touch-none`). A drag of at least
  12 px goes to the nearer of open and closed. A shorter press on the grip counts as a tap and
  opens or closes, as the grip lies over the button's press area.
- It does not open by itself on your turn. The violet header and the tag are the sign.
- It is a region, not a dialog: no focus trap, no scroll lock. Escape does nothing. When it
  closes with focus inside, focus goes to the title, as now.
- After a pick made from it, it stays open, and focus goes to the title, as now.
- `h3` and its `id` are unchanged, so "Go to the draft tray" opens it and lands there.

With other layers
- Set the bottom and phone tray to `z-[18]` (now 20). The band is 20 and the view links 15. The
  NICE PICK panel, the "Drafted" strip and the stamp hang from the band, so they now lie over
  an open tray and their Close button can be reached. They never show while the reader is on
  the clock, so they never cover a Draft button that can be used.
- The player card, the confirm step, the queue and lineup sheets and the settings are dialogs
  at z 50 on the body. They open over the tray, and focus comes back to the row.
- Chat toasts sit above the tray (`components/toast.tsx:227`, `--md-tray-h`). Over an open
  phone tray that would put them on the clock. Have `useTrayHeight` also set
  `--md-toast-lift`: the tray's height, or 0 while the phone tray is open. Take it away when the
  tray goes. In `toast.tsx` read `var(--md-toast-lift, var(--md-tray-h, 0px))`. The toast then
  lies over the last rows, which scroll, and never over the clock.
- The acting banner stays outside the scroller, in view with the tray closed, as now.

---

# 3. Chat view

## 3.1 Layout

Owner ruling: the chat is on the left and the log on the right, and on a phone they stack in
that order, chat first. So there are NO TABS at any width. The page order is heading, chat, log
everywhere, and CSS never reorders them.

From 1024 px: chat 60 percent, log 40 percent.
`grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-8`.

| Screen | Chat | Log |
|---|---|---|
| 1024 | 538 | 359 |
| 1280 | 692 | 461 |
| 1440 | 788 | 525 |
| 1920 | 859 | 573 |

- Both are as tall as each other:
  `clamp(420px, calc(100dvh - var(--md-band-h, 0px) - var(--md-links-h, 0px) - 112px), 760px)`.
- Each is `flex flex-col min-h-0` with a 4 px `border-line-strong` top edge, a 48 px heading
  row with a mid rule under it, and its own scroller filling the rest. The log has a 1 px
  `border-line` on its left and 24 px of padding from it.
- Headings: `h1` the room name (as now), `h2` "Chat and log" (visible, takes `headingRef`), `h3`
  "Chat", `h3` "Pick log". Each column is a `section` with `aria-labelledby` its `h3`. The same
  at every width.

Under 1024 px: one column, chat then log, 32 px apart.
- The chat is
  `clamp(360px, calc(100dvh - var(--md-band-h, 0px) - var(--tab-bar-h, 0px) - 96px), 640px)`
  tall, with the message box at its foot. So the last messages and the box are in view together,
  and the top of the "Pick log" heading shows under it: a sign that there is more.
- The log is as tall as its content and scrolls with the page, so there is one inner scroller on
  the page and not two. The chat list does not use `overscroll-contain`: a swipe at its end
  carries on down the page to the log.
- In the chat's heading row, under 1024 px only, a button "Go to the pick log" moves focus to that
  `h3` (`tabIndex={-1}`), so nobody has to pass the chat to reach it.

With chat off: the log alone, at most `max-w-reading`, as now with `h2` "Log".

`ChatTab`, `tab` and `onTabChange` go away. `chatOpen` in `room-client.tsx:88` is then true when
the Chat view is open and chat is on. Someone who chose "Only when closed" and has scrolled down
to the log on a phone still gets the toast and the count, which follow what is on screen.

## 3.2 A message

The bubble is a square corner block, at most 78 percent of the column and 520 px (86 percent
in the compact side column and on a phone).

Another person's, on the left:
- A 32 px tile with the first letter (as now, outline) at the top left, then the name line
  (`MemberNameButton` with its badge), then the bubble: `bg-wash text-ink`, 4 px
  `border-l-line-strong`, padding 10 by 14 px, text 15 px.
Your own, on the right:
- No tile. The name line says "You", right aligned, 13 px bold. Bubble `bg-violet
  text-on-violet`, no left edge. "Open your card" stays in the More menu.
Both:
- The time is the last line inside the bubble, `ss-fig` 11 px, right aligned, `text-ink-subtle`
  (`text-on-violet` in your own). `chatTime()` as it is: "8:42 PM EST", with the date in front
  on another day. It uses `lib/datetime.ts` and always has the zone.
- The More button (44 by 44) is beside the bubble on its inner side, and its menu opens under
  the bubble on that side. Always drawn, not on hover only.
- Text keeps `dir="auto"`, `break-words` and one text node.

Groups: a message joins the one before it when both have the same sender key, both are shown,
they are under five minutes apart, and nothing (a system line, the New line, a removed
message) is between them. It then has no tile and no name line in view, and 4 px above it in
place of 16 px. Every bubble has its own time, so nothing is lost. Its name is still there as
`sr-only` plain text, for the line's spoken name.

Other lines:
- System: centered, 15 px `text-ink-subtle`, 1 px dashed rules above and below, at most 90
  percent wide. The player's name still opens the card.
- Removed: "Message removed." in a dashed `border-line` box on the side it was on, muted text.
- Muted: "Message from Jo hidden. Jo is muted." in the same box on the left, with Show and, for a
  moderator, Unmute under the words. Shown again, it is a normal bubble with Hide under it.

New line: "New messages" in `ss-label text-accent` between two 1 px `border-accent` rules, over
the first message from someone else that had not been on screen when the reader opened the
chat or moved up. Held in state by message id. It goes when the reader sends a message or leaves
the view. It is an `li` with no `data-message`, so the arrow keys pass it, and it is text, not a
color alone.

## 3.3 Moving in the list

- At the newest line, new messages keep the list at the end. Further up, it stays put (as now).
- A button over the lower right of the list, 12 px in, `ss-btn ss-btn-sm`: "3 new messages"
  when there are some (as now, it goes to the first of them), else "Jump to latest", which
  focuses the newest line and scrolls to it. Drawn only when not at the newest line. It is after
  the list in the page and lies over it, so it does not change the height. Give the list
  `scroll-padding-bottom: 64px` so it does not cover a focused line.
- The keys line ("Use the up and down arrow keys...") shows only with a mouse or trackpad
  (`hidden [@media(any-pointer:fine)]:block`), and stays the list's description everywhere.

## 3.4 The composer

Fixed at the foot of the chat column by the flex layout, never `position: fixed`. 1 px
`border-line` above, 12 px of padding. Everything in the form stays: label "Message", one line,
280 characters, the count from 40 left, Enter to send, violet Send, `aria-disabled` while
sending or blocked, and the reasons in words under the field. A reason makes the list shorter
and does not move the page. The closed line takes the form's place. "Chat is open until..."
stays over the label.

## 3.5 The log column

Newest first. From 1024 px one scroller, `role="region"`, `tabindex="0"`, named "Pick log". Under
that, no scroller, no role and no tab stop: the section is enough.

A row, 60 px, soft rule under it: grid `64px 32px minmax(0,1fr) auto`, gap 12 px.
- Pick: "2.06" in `ss-fig` 15 px bold, with "(18)" under it in 13 px muted. Same text, same order.
- Photo, 32 px.
- Line 1: player name (the card button) and the position tag. Line 2, 13 px: the team that
  picked, then the NFL logo and team, "(changed)", "(time ran out)", "(picked by the owner)".
- The steal or reach tag at the right.
- The reader's own picks: a 4 px `border-l-violet-ink` edge and "(You)" after the team's name.

Over the first pick of each round, a 32 px line "Round 2" in `ss-kicker`, sticky in the
scroller on `bg-ground` (not sticky under 1024 px). Each round is its own `ol` with
`aria-label="Round 2 picks, newest first"`, and the visible line is `aria-hidden`, so it is heard
once.
- The help line ("2.06 is round 2, pick 6...") stays at the top.
- Empty: "No picks yet. Each pick shows here as it is made."

## 3.6 Empty and loading

The existing words, centered in the list, 15 px: "Loading messages.", "No messages yet. Say
hello.", "No messages to show."

## 3.7 Accessibility

- KEEP `role="log"` with `aria-live="off"` around an `ol`. The `log` role says what it is, and
  "off" stops the screen reader reading new lines by itself. The room announcer is the only
  voice and follows "Read chat aloud" (All, Only when closed, Off). Anything else, such as
  dropping "off" or adding `role="status"`, reads each message twice.
- Whose message it is is in the words: each line's name is sender, time, text: "You, 8:43 PM EST,
  Nice pick" or "Jo, 8:42 PM EST, ...". Three ids in `aria-labelledby`, in that order, though
  the time is drawn last.
- One tab stop for the list, arrow keys, Home, End, Enter for the actions: as now.
- Tab order: view links, "Go to the pick log" (under 1024 px), the chat's line, the jump button,
  the field, Send, the log. The order in the page is the order on screen at every width.
- Contrast: white on violet is about 7 to 1 in both editions. Ink on wash is about 14 to 1.
  `ink-subtle` on wash is 6.7 at night and about 5.3 by day.
- In forced colors, bubbles get a 1 px border, as the fills are lost.

---

# 4. Build list for the tray

Do these in order. One task each.
1. Regenerate `lib/database.types.ts`. New `lib/mock-draft/tray-layout.ts`. Read in
   `app/mock-draft/page-data.ts`. Action in `app/mock-draft/actions.ts`. `RoomPageData` gains
   `trayLayout`, so update its fixtures.
2. New `MD/room/use-tray-layout.ts`, used in `MD/room/room-client.tsx`, passed through
   `MD/room/room-shell.tsx`. Phone open state in `room-shell.tsx`. Replace every use of
   `DOCKED_TRAY` with the state from `trayState`, and remove it from `MD/visuals/use-media.ts`.
   `onGoToTray` opens whichever tray is closed, phone or bottom.
3. `MD/board/board-view.tsx`: new prop `trayState`, the grids of 1.2.
4. `MD/board/draft-tray.tsx`: header, controls, scroller, switch, bleed, motion. It is 548 lines
   now, so split: `tray-header.tsx`, `tray-toolbar.tsx`, `tray-queue.tsx`, and
   `use-tray-height.ts`.
5. `MD/board/tray-row.tsx` (cards, prop `narrow`), new `tray-figures.tsx`, new `tray-table.tsx` and
   `tray-table-row.tsx`, new `tray-actions.tsx` (the two buttons, used by card, table and queue).
6. `MD/draft/list-filters.tsx`: a `part` prop ("search", "chips" or both) and `tight`.
   `MD/draft/supply-strip.tsx`: with `narrow` left out it goes four across at the page's sm width,
   which is right for the wide and bottom states, so only the value passed in changes.
   `components/toast.tsx`: the one variable.
7. `MD/draft/available-row.tsx` (the div around the two buttons, now `lg:flex-row xl:flex-col`): add
   `min-[1440px]:flex-row`, so Draft and Queue share a line on the Draft tab too where there is
   room. Change no other class there. Another agent is editing this file for the N/A cell.

Reuse: `useAvailableList`, `useDraftStep`, `useRowFocusKeeper`, `useLatestCallback`,
`sameRowProps`, `DraftButton`, `QueueButton`, `NotYetButton`, `NaFigure` (with `rowId`),
`PlayerNameButton`, `EntryPhoto`, `EntryTag`, `NflLine`, `InjuryFlag`, `GoneMark`, `ValueBar`,
`BeatLine`, `TakenTargets`, `OrderControl`, `SupplyStrip`. Rows stay memoized with stable
handlers: a chat line must still redraw no row.

Tests
- `tray-layout.test.ts`: `trayState` at 360, 767, 768, 1023, 1024, 1279, 1280, 1920 and at 479 px
  of height, for each choice.
- `page-data.test.ts`: the saved choice, no row, and a failed read, which still opens the room.
- `actions.test.ts`: refuses in order, before the next step (feature off, signed out, suspended,
  bad dock, a text `wide`, an unknown key, an empty change, no slot). Validates before the slot is
  claimed. Writes only the changed column, for the session's user.
- `use-tray-layout.test.tsx`: at once on screen, one save at a time, newest wins, a failure keeps
  the choice and is said once.
- `draft-tray.test.tsx`: which buttons each state has, their names, one announcement each, the same
  button element has focus after a move, moving to the bottom opens a closed tray, the phone has
  Open only, starts closed and never calls `onStopChange`, a tap on the grip toggles.
- Rows: every field of 1.4 and 1.5 is in each state for a full player, a rookie, one who did not
  play, a null value, a null ADP, a free agent and a rookie pick. Queue and Draft are in one flex
  line. Queue off the clock works, Draft is blocked and says why. A watcher has neither.
- Refusal and turn lines share the one box with its least height.
- Update tests that looked for the queue under the list, or for the Queued tag.

---

# 5. Build list for the chat

1. New `MD/chat/chat-and-log.tsx` (3.1) in place of `MD/chat/chat-tabs.tsx`, which goes with its
   test. `MD/room/room-client.tsx` and `MD/room/room-shell.tsx`: `tab` and `onTabChange` go, and
   `chatOpen` as in 3.1. One chat and one log element at every width: only classes change.
2. New `MD/chat/group-messages.ts` (pure: groups and the place of the New line).
   `MD/chat/chat-line.tsx`: bubbles, `grouped`. `MD/chat/message-actions.tsx`: menu side.
3. `MD/chat/chat-panel.tsx`: prop `fill` (takes the height it is given), the jump button over the
   list, the New line. `compact` keeps `max-h-72`, the lobby and results keep `max-h-[60vh]`.
4. `MD/chat/log-panel.tsx`: two line rows, rounds, `mySeat` (passed by `room-shell.tsx:588`).
5. `MD/room/lobby-chat.tsx`: `max-w-reading` on the section, so the lobby's chat is not as wide as
   the page either. The results page is already narrow.

Bubbles show in all four places the panel is drawn. Reuse `useRoomChat`, `useChatToasts`,
`MemberNameButton`, `MessageActions`, `ModerationConfirm`, `chatTime`.

Tests
- `group-messages.test.ts`: same sender, other sender, five minutes, a system or removed line
  between, the New line between, a muted sender.
- `chat-panel.test.tsx`: the line's spoken name has sender, time and text for your own, another's
  and a grouped one. "You" shows for your own. The New line comes, is passed by the arrows and
  goes after a send. Jump to latest focuses the newest line. Still one log with `aria-live="off"`.
  Replace the test about the violet tile.
- `chat-and-log.test.tsx`: chat comes before the log in the page, no tablist, h2 then two h3, no
  class that reorders, the log button moves focus, chat off shows the log alone.
- `room-client.test.tsx`: with "Only when closed" nothing is read in the Chat view, and it is read
  in the other three. Take out the Log tab case.
- `log-panel.test.tsx`: rounds, the reader's own picks, the empty line.

---

# 6. Must not change

- Item 38: the queue button's words, spoken names, hover and focus look, and one width. Use
  `QueueButton`. Do not write another.
- Item 22: only a pick or "Take back control" ends autopick. Queue, switch, width, position and
  filters do not.
- Item 23: off the clock every Draft button is muted, `aria-disabled`, described by the reason
  line, and says the reason on a press.
- The pick path: `useDraftStep`, the confirm step, `onDraft`, rate limits, the engine, the store.
- What the room announces, and when. The only new lines are in 2.2 and 2.4.
- Focus rules: `useRowFocusKeeper`, never landing on Draft after a row goes.
- The Draft tab's reserved space: the turn lines (`data-turn-space`), the queue warning box
  (`risk-line.tsx`), the run strip and the held spotlight height.
- Chat: limits, moderation, muting, the 30 minute window, one tab stop, the unsent text kept
  between views.
- Signal Sheet: tokens and `ss-` classes only, zero radius, no gradients, no shadows.

---

# 7. Browser checklist

Night and day. 360, 390, 768, 1024, 1280, 1440 and 1920 px wide, and 1366 by 768.

Tray
- Widths of tray and board match 1.2 within 2 px. Board never under 472 px beside a side tray.
- No sideways page scroll in any state (`scrollWidth <= clientWidth`).
- Row heights with a one line name: 109, 129, 80 and 66 px, each within 6 px.
- First player's top edge is at most 290 px under the tray's top at side 440, with the chips on
  one line (now about 500).
- Draft and Queue have the same top, and are at least 44 px tall. N/A has a 44 px press area.
- Queue a player: button width changes by 0 px. Press Draft: the width stays while "Drafting".
- Let a turn start with the pointer on a row: that row's top moves 0 px. The same for a refusal.
- Reload with bottom saved, then with wide saved: the tray is never drawn in the other place.
  Sign in on a second browser: the same choice is there.
- Block the save request: the choice stays, the line shows and is heard once.
- Press each layout button with the keyboard: focus is still on it, one line is heard.
- Phone: closed is 56 px. Open, the clock, the team on the clock and the bottom bar are all in
  view, also when opened from the top of the page. Draft from it, with the confirm step.
- Phone: a NICE PICK panel over an open tray can be closed. A chat toast does not cover the clock.
- Turn a tablet from 768 to 1024: no lost focus, no announcement.
- Reduced motion: no slide.

Chat
- Column widths match 3.1. Chat is left and log right from 1024 px, chat over log under that.
- The page does not scroll when a message comes or is sent.
- Send 30 messages: the box stays in view, the list is at the end. Scroll up, get three: the
  list is still, the button says 3 new messages.
- With a screen reader and All: each message is heard once. With Only when closed: not at all here.
- Menus on a first, last, own and grouped message are in view and not cut off.
- A 280 character message with no spaces wraps inside its bubble at 360 px.
- Phone: the pick log's heading shows under the message box. A swipe at the end of the chat goes
  on to the log. With the keyboard open, the field is in view.

---

# 8. Open questions

None that stop the build. Two things the owner may like to know, both easy to undo:
- The tray gets a Queue button. It has only Draft today.
- At 1280 px the tray is 40 px wider than today, so one team less fits whole beside it.

---

# 9. Changes after the review of MD-T132

These replace what sections 1 and 2 say. Measured in Chrome, see reports/MD-T132-fix.md.
- Escape (2.5, lead ruling): closes an open phone tray from anywhere in the Board view, gives focus
  to its button and says "Tray closed." once. The tray is the lowest layer: a dialog, the NICE PICK
  panel or a tooltip over it takes the key first. Words in a focused search box are cleared first.
- Phone (1.3): the turn lines are in the header under the title, in 12 px type with two lines kept.
  The chips, the order and the supply are under one "Filters" button (`aria-expanded`,
  `aria-controls`), which says "Filters, 2 on" when a filter or another order is in use.
- Wide and bottom (1.3): Order and Supply are on the search line. Side: on one line under the chips.
  They read "Order: FF Beacon" and "Supply", with the full names as hidden text.
- "Back to the board" is after the list, beside "Show 25 more", in every state.
- Half (1.2): 46dvh up to 400 px from 1024, 50dvh up to 480 px from 768. The board's 220 px is kept.
- Table heading (1.5): "Finish" and "Beat" on one line. The mark is beside the team from 1024 px at
  the bottom. Wide has no photo under 1366 px.
- Side from 1280 px (1.1): 452 px, not 440, as a value of 10,000 is 63 px wide.
- Under 360 px (1.4) a card's buttons go under its figures, and the search has its own line.

---

# 10. Changes after the second fix pass of MD-T132

These replace what sections 1, 2 and 9 say. Measured in Chrome, see reports/MD-T132-fix2.md.
- Side from 1280 px is 500 px wide, not 452. The board shows as many whole teams beside it as before.
- Every side tray has the turn lines in the header under the title (13 px type, two lines kept, and more
  once a long team name has needed them). The "Your turn" tag is beside the title. The line about the
  team on the clock is seen only in the bottom tray. Elsewhere it is hidden text, as the clock band is
  right over the tray.
- Side and wide have the "Filters" button of the phone, on the search line. Order and Supply are in it.
- A side card from 1280 px (tray-compact-row.tsx) is 78 px tall: the name, then tag, team, age and ADP,
  with Draft and Queue beside both lines; then one line of figures. The beat rate is under the order
  number and the photo, so the 44 px press area of an N/A meets no other. A missing finish is the words
  "No finish" there, as a button under the name would meet the name.
- Wide rows have 4 px above and below, and are 73 px.
- The side tray under 1280 px and the phone keep the two strip card.

---

# 11. Maximized room

Owner request (MD-T137): a desktop button that undocks the whole room and gives it the full width of
the screen, and a button that puts it back.

## 11.1 What it is

- From 1024 px only. It is a control, so nothing is lost where it is not drawn.
- The whole room goes along: room header, clock band, view links and the open view. In every room
  state: lobby, live, paused, finished, and for a watcher.
- It is the same page with the site around it taken away. The room is not moved, copied or drawn in
  a portal, and the page itself still scrolls. So the sticky band, links and tray, the focus
  scrolling, the dialogs and the toasts work as they do in the normal room, and nothing remounts.
  There is no scroll lock, no Fullscreen API and no dialog role.
- `data-room-max` on the root element is the switch. `app/globals.css` hides the masthead, the
  strips, the bookmark bar, the breadcrumb, the section menu and the footer with `display: none`, so
  they are out of the tab order and the accessibility tree too. The skip link is outside all of them
  and `#main` is inside what stays, so it still works.
- The policy change notice is the exception. It has `data-room-keep` and stays over the room, in the
  tab order, until it is dismissed, as the policies promise it. The suspended strip is hidden: a
  suspended reader never sees a room.
- The Tailwind variant `room-max:` styles a part of the room while it is maximized.

## 11.2 The button

- In a draft it is at the right end of the row of the view links, in both states. That row stays under
  the clock band as the page scrolls, so the way back is always in reach. The lobby has no view links,
  so there it is at the right of the header. There is only ever one. At least 132 px wide, so the
  change of word does not move it. Its focus ring is drawn inside it, as the band is right over it.
- `ss-btn ss-btn-outline
  ss-btn-sm`, 16 px icon and a word, as in 2.1: "Maximize" (Maximize2) and "Restore" (Minimize2),
  spoken "Maximize draft room" and "Restore draft room". No `aria-pressed`, for the reason in 2.1.
- One element in both states, so it keeps focus. If the window drops under 1024 px with focus on it, the
  button goes and focus moves to the room's h1.
- Said once through `announcer.now`: "Draft room maximized." and "Draft room restored." Only for the
  reader's own change, never for a screen that got smaller or a saved choice on arrival.
- Escape restores as well, and the words "or press Escape" are drawn before the button. It is the lowest
  layer of all: a dialog, the strip or panel after a pick, a tooltip, a menu and the phone tray take
  the key first. In a text field or a select it does nothing. A checkbox or radio takes no
  typing, so it works there. A held key does nothing, as its first press may have closed a dialog.

## 11.3 Sizes

Side padding is 24 px. The header is packed on one or two lines, the band has 8 px over and under it
and the gaps under it are smaller, so the board and the tray start higher. A side tray starts beside
the "Draft board" heading, not under it, so its first players are in view on a laptop with no
scrolling. The page order is the same. Under 1280 px the words "or press Shift and R" are not drawn in
the maximized header, which keeps it to two lines. They stay for a screen reader, and the button has
`aria-keyshortcuts`. The view links are at most 1328 px wide together, as in the normal room.

| View | Maximized width |
|---|---|
| Board | all of it. The tray keeps its place and its width, and the board gets the rest |
| Board as a list | at most 1464 px |
| Bottom tray | both edges of the screen. All that is in it, title and buttons too, is at most 2000 px and centered, with a team or without |
| Draft | at most 2000 px, centered. From 1800 px the right column is two columns of 344 px: the queue, then the roster and the chat. So the list is about as wide at 1920 as in the normal room |
| Teams | all of it, in as many columns of at least 380 px as fit: 3 at 1366, 4 at 1920 |
| Chat and log | at most 1464 px, centered, and up to 1200 px tall in place of 760 |
| Log with chat off | 804 px, as now |
| Lobby | at most 1464 px, centered |

## 11.4 Motion

320 ms, `cubic-bezier(0.16, 1, 0.3, 1)`, the easing of the tray and of the pick panel.
- Maximize: the page is laid out once at its new size. The room then starts where it was docked and
  moves to the corner while its right edge opens, and a 4 px accent line around it grows from the
  docked outline to the edges of the screen.
- Restore is the reverse: a ground colored sheet and the line close from the screen's edges to the
  docked outline, uncovering the site, while the room moves back to its place.
- Only `transform` and `clip-path` are animated. No layout runs during it, and the clock goes on.
- `prefers-reduced-motion: reduce`: no motion at all.
- A second press during the motion ends the first one.
- The bottom tray works out its distance to the edges of the screen from layout, never from
  `getBoundingClientRect`, which has the moving transform in it. The room sends `md-room-moved` on the
  window when it has its new size and when the motion ends, and the tray measures at both.

## 11.5 Place on the page

- From the top of the room, maximizing and restoring both go to the top of the page. Further down,
  the room keeps its place under the reader. What has focus is then brought into view if it is not.
  A control held at the top already is left alone, or each press would move the page a little.

## 11.6 Remembering it

- localStorage `md-room-maximized`, "on" or "off", on this device. Blocked storage: it lasts while
  the room is open.
- It is read before the room is first painted. The room is only ever drawn in the browser, after it
  was asked for, so there is no server markup to disagree with. The loading page keeps the site.
- Under 1024 px the room is normal and the choice is kept. It comes back when the window is wide
  again. Another open tab does not change with it.
- Leaving the room, or a notice taking its place, brings the site back.
