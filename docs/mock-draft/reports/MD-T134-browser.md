# MD-T134 browser pass: beat rate N/A, draft tray, Chat view

Chrome on the dev server, room "TEST browser 5", code qua7go97fg (12 teams, 30 rounds, no timer,
computer speed Instant, chat on). Night edition, with a short look in day.

How sizes were made: resize_window was ignored on this machine, so exact sizes are a script opened
popup, measured by script. Screenshots exist only for the main tab at 1384 by 771. Every phone and
tablet result below is a measurement, not something anyone looked at. Escape and drag inside the
popup were events sent by script.

## Faults

### Medium

1. "Go to the draft tray" leaves the tray mostly off screen. Steps: Board tab, page at the top, press
   the button. It focuses the "Draft from here" heading but barely scrolls. Whole players in view:
   1920 by 1080 (902 px inner): 0, page did not scroll, tray top at 858. 1366 by 768: 2, tray top 454,
   scrollY 404. 1280 by 720: 0, tray top 559. 1024 by 768: 0, tray top 627. Confirmed with a real
   click at 1384 by 771 (2 players). Scrolling by hand until the tray is under the view links (tray
   top 210) gives 7, 5, 4 and 3.
2. Three console errors "two children with the same key, done" when the draft finishes.
   components/mock-draft/room/clock-band.tsx line 190 (key={pickNo ?? "done"} on the square) and
   line 199 (key={complete ? "done" : "going"} on the sibling p) collide once the room is complete
   with no pick number. May predate these three changes.

### Low

3. Pick log: rows show through above the sticky "Round 3" heading. Scroll the log at 1384 by 771.
   The scroller has 8 px top padding and the heading is sticky at top 0; part of row 3.05 (29) is
   readable above the heading.
4. Phone, 390 by 750: after a pick with the tray open, the "You drafted" strip lies over the tray
   header, search and switch (x 16 to 374, y 150 to 336) for a few seconds. Escape then closes the
   tray underneath and leaves the strip. A tap on the strip closes it.
5. Wide tray at 1384: the same strip ends at x 600 and the tray starts at 570, so it covers the start
   of "Draft from here" and of the "Players" button for a few seconds.
6. Confirm step for a rookie: "Rookie, no games yet" wraps with "yet" alone on the second line.
7. Wide table headings "ORDER" and "PLAYER" nearly touch and read as one word.
8. Chat view at 1280 by 720: the message list is only 215 px high (about two bubbles).
9. Phone Draft list: the row header is the whole stacked line, including the beat rate reason, so a
   screen reader would repeat all of it as the row's header.
10. The accessibility tree gives the Draft list name as "N/A . This rookie has no games yet..." (a
    space before the period). The reason is there once.
11. Paused, bottom tray: the header says "Team 12 is on the clock." to the reader who is Team 12.

## Passed

### A. Beat rate N/A

- Draft list (rookie Ty Simpson, and players with fewer than 4 games): "N/A", name "N/A" plus the
  reason once. Rows 123 px, same as neighbors. Veterans show a percent.
- Tooltip opens on hover, keyboard focus and click; Escape closes it.
- Board tray (wide table, row 72 px; phone card at 360, row 126 px, same as others), compare table,
  confirm step and the phone stats line all show N/A. Tooltip at 360: x 16 to 256, y 383 to 442,
  inside the screen and the tray. In the confirm and compare dialogs Escape closes only the tooltip
  first.

### B. Tray

- Buttons are named "Wider draft tray" / "Narrower draft tray", "To bottom, move draft tray" /
  "To side, move draft tray", "Taller draft tray" / "Shorter draft tray", "Open draft tray" /
  "Close draft tray". None has aria-pressed (the name changes instead); open and close have
  aria-expanded and aria-controls.
- Focus stayed on the pressed button (document.activeElement) and each change gave one announcement.
- Saves: POST 200 for wide, dock and stop; no "could not be saved" text. The choice survived a reload
  and the server page passes it to the room. I did not capture first paint frames, so "no jump" is
  not proven.
- Draft and Queue on one line in every tray state. "+ Queue", "Queued", "Remove" on hover or focus,
  width 98 px throughout. Draft is muted when paused or off the clock.
- Filters: count shown ("Filters, 1 on"); every filter, Order and Supply reachable at 320 px by
  scrolling inside the tray.
- Phone: aria-expanded true and false, Escape closes and focuses "Open draft tray", the clock band
  (y 12 to 58) is never covered (tray top 150), drag down closes and drag up opens.
- First player's top at turn start: 337 px before and after (side, 1366 by 768); 277 px before and
  after (phone, 390 by 750, tray open).
- Drafted from the tray with the confirm step and without it; queued and unqueued.
- No sideways page scroll at 320 px.

### C. Chat view

- From 1024 px chat left, pick log right, each scrolls alone, message box does not move. Below 1024
  chat then log. No tabs.
- Own messages on the right, a run is grouped under one "You", times carry EST, focus stays in the
  box, "Sent." is announced once.
- "Jump to latest" appears when scrolled up and works. The log kept its place while picks arrived.
- 18 Steal or Reach rows: no overlapping text at 1920, 1280, 1024, 768, 390, 360 or 320. Row height
  61 or 98 px (121 for some at 320).
- A member's name in the log is plain text (the only button in the row is the player).
- Announcements: one assertive line for my pick and turn, batched polite lines for computer picks,
  nothing twice.
- Lobby chat, results page chat (768 px wide) and the Draft tab side chat (320 px) fit one column.
  There is no side chat at 390.

## How it looks (from screenshots at 1384 by 771 only)

- Side tray: composed and dense. Figures sit in a clean second line, buttons align, nothing clipped.
  It reads as a finished tool. The tray's own scroll cuts the last row, which is normal.
- Wide: the best looking state, a proper table. The board beside it drops to about three teams.
- Bottom half: tidy and roomy across, but only two or three players and a thin slice of board.
  Bottom tall: good list, board almost gone.
- Day edition (board tray and chat): clean, good contrast by eye, nothing off.
- Chat: yes, it now feels like a chat. Bubbles on the right, times inside, box at the foot, log
  beside it. With one account, nothing on the left side of a conversation was seen.

## Whole players in view

Counts were the same paused (at rest) and on my turn. "Under links" means the page scrolled until the
tray stood under the view links (desktop side and wide), or until the bottom tray stuck.

| State | Viewport | Under links or stuck | Page at top | After "Go to the draft tray" |
|---|---|---|---|---|
| Side | 1904 by 902 | 7 | 0 | 0 |
| Side | 1366 by 768 | 5 | 0 | 2 |
| Side | 1280 by 720 | 4 | 0 | 0 |
| Side (400 px) | 1024 by 768 | 3 | 0 | 0 |
| Wide | 1904 by 902 | 7 | 0 | not measured |
| Wide | 1366 by 768 | 5 | 0 | not measured |
| Wide | 1280 by 720 | 4 | 0 | not measured |
| Wide | 1024 by 768 | not offered (no Wider button) | | |
| Bottom half | 1904 by 902 | 3 | 0 | |
| Bottom half | 1366 by 768 | 3 | 0 | |
| Bottom half | 1280 by 720 | 2 | 0 | |
| Bottom half | 1024 by 768 | 2 | 0 | |
| Bottom half | 768 by 900 | 3 | 0 | |
| Bottom tall | 1904 by 902 | 7 | 0 | |
| Bottom tall | 1366 by 768 | 5 | 0 | |
| Bottom tall | 1280 by 720 | 5 | 0 | |
| Bottom tall | 1024 by 768 | 5 | 0 | |
| Bottom tall | 768 by 900 | 4 | 0 | |
| Phone collapsed | 390, 360 | 0 (a 56 px bar) | | |
| Phone open | 390 by 750 | 3 | | |
| Phone open | 360 by 640 | 2 | | |
| Phone open | 320 by 640 | 1 | | |

1920 by 1080 could only be 1904 by 902 here.

## Room state and settings

- qua7go97fg is FINISHED (360 of 360), not closed with "Close the room". To see the results page chat
  I turned on Autopick for my team and let the draft run out. A finished room has no close control.
  Chat showed "open until 7:28 AM EST" on January 1, 2027. Nothing was deleted; the room, its picks,
  grades and 8 chat messages remain.
- "Ask before I draft": on, turned off, turned back on.
- Tray: ends side and not wide (checked in the server page data). The bottom stop was last saved as
  half; I did not read its value before the test.
- Autopick for Team 12: off, turned on, left on (finished room).
- Queue emptied, filters reset. Day edition was only an attribute on the page, nothing saved.
- Popup and both tabs closed. Dev server stopped (the background task I started); port 3000 is free.

## Not tested

- The NICE PICK panel, over an open tray or anywhere. It never shows while the reader is on the clock
  and none of my other picks met the steal mark.
- The "New" line: needs a second account.
- The side dock at 768 px, and the first paint frames after a reload.
- A real phone, real touch, a real screen reader, a true 1080 px viewport.
