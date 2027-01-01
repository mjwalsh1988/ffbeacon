# MD-T137 review: maximize the draft room

One high finding, four medium, five low. Four are marked must fix.
"Seen" means measured in Chrome. "Read" means worked out from the code.

## High

### H1. The bottom tray lands in the wrong place after every Maximize and Restore. MUST FIX

components/mock-draft/board/use-tray-height.ts:50-55, set off by components/mock-draft/room/undock-motion.ts:65-76.

- What is wrong: the toggle changes the room's width, so the ResizeObserver in useTrayHeight runs in
  the first frame of the motion. It reads the parent with getBoundingClientRect, which includes the
  translate of the motion. --md-bleed-l and --md-bleed-r are saved from that moved box. A transform
  is not a size change, so nothing measures again when the motion ends.
- Seen: a ResizeObserver with the same sums, on the box that holds the tray, in the finished test
  room, 1350 px window, docked room forced to 900 px wide to copy a large screen.
  - Maximize: observer read left 202, right 0. True after the motion: 24 and 24.
  - Restore: observer read left 40, right 395. True after the motion: 218 and 218.
- Failure: draft live, tray at the bottom, 1904 px window. Maximize, and the tray starts about 180 px
  off the left of the screen with its padding wrong. Restore, and it runs about 180 px past the
  right edge, which gives the page a sideways scrollbar. It stays so until the window or the tray
  is resized. At about 1350 px the same error is 16 px, still enough for a scrollbar on Restore.
- Not seen: the tray itself, as a finished room does not draw one. The wrong inputs were measured,
  the result on the tray was read. Check it in a live room after the fix.
- Fix: measure without transforms. In measure(), add up offsetLeft along the offsetParent chain and
  use offsetWidth for the parent. Or measure once more when the motion ends and when it is cut
  short. The first is smaller and needs no link between the two files. Add a test that gives the
  parent a moved rect.

## Medium

### M1. The policy change notice is hidden while maximized. MUST FIX

app/globals.css:2120, components/policy-notice-slot.tsx, lib/legal/policy-notice.ts. See question a.

### M2. Restore scrolls out of reach. MUST FIX (for what the owner asked, not for WCAG)

components/mock-draft/room/room-header.tsx:132, maximize-button.tsx. See question b.

### M3. The Shift and R hint is lost to a screen reader under 1536 px. MUST FIX

components/mock-draft/read-the-room.tsx:52. See question c.

### M4. A watcher's bottom tray has no width limit. Should fix

components/mock-draft/board/draft-tray.tsx:675.

- The 1596 px and 380 px columns apply only with queueBeside and a team. A watcher gets no grid, so
  at 3440 px the player table is about 3392 px wide, with names far from their figures. The spec
  (11.3) says at most 2000 px.
- Fix: room-max:max-w-[2000px] on that div for the case with no team.

## Low

### L1. Maximize and Restore are not in the same place

components/mock-draft/room/maximize-button.tsx:17-26. "or press Escape" is drawn to the right of the
button, so Restore is not at the corner. Seen at 1350 px: Maximize ends at x 1295, Restore at 1191.
A second click in the same spot misses. Fix: put the words before the button. Goes away with M2.

### L2. Escape is ignored on a checkbox or radio

components/mock-draft/room/use-room-maximized.ts:41-42. Every INPUT counts as a text field.
read-the-room.tsx:8 already has the right list (NO_TYPING). Share it.

### L3. A held Escape does two things

components/mock-draft/room/use-room-maximized.ts:116. There is no event.repeat check. Hold Escape a
moment too long to close a dialog, and the repeat restores the room as well.
Fix: return if event.repeat.

### L4. Focus is lost when the window drops under 1024 px with focus on the button

components/mock-draft/room/maximize-button.tsx:14. Zoom a 1350 px window to 150 percent with focus
on Restore: the button is removed and focus falls to the page body, with nothing said. The room
itself falls back correctly. Fix: when the button goes with focus on it, focus the room's h1.

### L5. The view links stretch on very wide screens

components/mock-draft/room/view-links.tsx:73-80. Four links share the full width, about 850 px each
at 3440. Not broken. The fix for M2 takes some of that width.

## Questions from the lead

### a. Policy notice and suspended strip

- It is a notice and not a consent: nothing is accepted, and no feature waits for it. But
  lib/legal/policy-notice.ts calls it the on-site notice that the Privacy Policy and the Terms
  promise for 30 days. This one is dated 2026-12-30, so it is running now.
- A person can use the room without seeing it. The maximized choice is kept, so a direct room link
  or a reload shows the notice only on the loading page.
- Recommendation: agree with your lean. Keep it in view above the maximized room until it is
  dismissed. Give its section a marker attribute and leave that out of the first hide rule in
  app/globals.css. It is a direct child of the data-width element, is one 44 px line, and Dismiss
  already sends focus to #main.
- Suspended strip: moot, leave it hidden. app/mock-draft/[code]/page.tsx:44 shows a suspended reader
  the notice page in place of the room, each mock draft route checks suspension, and the
  "suspended" phase in room-client.tsx:161 removes RoomFrame, which brings the site back.

### b. Restore out of reach

- WCAG: passes. The button is always in the page and the tab order, and Escape is an extra.
- The owner's words: falls short. Once scrolled, a mouse user sees no way back, and in the chat or
  search field Escape does nothing.
- Recommendation: in a live, paused or finished room, move the one toggle to the right end of the
  sticky view links row, in both states. That row stays under the clock band from 1024 px. It is
  still one element, so focus holds and there is no second button. The owner also described the
  room as "including the tabs". The lobby has no view links, so it keeps the button in its header.
- This frees header width, so the Shift and R words may fit again (M3). On a screen under 480 px
  tall the row is not sticky, and neither is the clock band. That is fine.

### c. The Shift and R hint

- Yes, information is lost. The hint gets display: none, the button has no aria-keyshortcuts, and
  its name is only "Read the room". The shortcut still works and is listed in Settings.
- Fix: aria-keyshortcuts="Shift+R" on the button while the shortcut is on, and sr-only in place of
  hidden for the hint in the maximized room. If M2 makes room for the words, drop the hide rule.

### d. 2560 px and 3440 px

Board and Teams were seen at a layout width of about 3340 px by setting the page zoom to 0.4. Width
media queries do not change that way, so the rules from 1800 px are read, not seen.

- Board: good. The table fills the width and the 12 columns grow evenly, about 270 px each at 3340
  with no side tray. With the side tray at 3440, about 230 px each.
- Board with few teams: 8 teams at 3440 are about 350 px each with the side tray. Roomy, not broken.
- Side tray: stays 400, 500 or at most 760 px. Good.
- Teams: 8 columns at 3340. Good.
- Bottom tray with a team: list and queue stop at 2000 px and sit at the left, with about 1,400 px
  empty to the right at 3440. Plain but not broken. Without a team see M4.
- Draft: 2000 px, centered, under a header and band that run edge to edge. Acceptable.
- Chat and lobby: 1464 px, centered. Acceptable. The lobby header is inside that width, so Restore
  there is not at the corner of the screen.
- Clock band: words at the far left, the time at the far right. Acceptable.
- Results: never maximized.

## Checked, no finding

- Seen: the saved choice comes back on reload. With the room maximized, the only focusable element
  outside #main is the skip link, and following it set the address to #main. One h1, then h2. Focus
  stayed on the button both ways and no animation was left running. The results page opened with
  the site header back and no attribute, and its console had no errors.
- Read: no server markup to disagree with, as the room is drawn only after it is fetched. The
  attribute is removed when RoomFrame goes, which covers a closed or deleted room, sign-out, failure
  and route changes. Dialogs, tooltips, menus and the pick panel use Escape up before the window
  listener. Ctrl and K does not open site search while the masthead is hidden. Blocked storage and
  several tabs behave as the spec says. Reduced motion skips the script motion, and there is no CSS
  motion. Accent on ground is well over 3 to 1 in both editions. No hardcoded color, radius,
  gradient or shadow. Other routes get only unused class names and an optional ref.

## Commands

- npx vitest run components/mock-draft/room components/mock-draft/board components/app-shell guard
  naming: 41 files, 525 tests passed.
- npm run typecheck and npm run lint: exit code 0.

## Not done

- A live room with a tray: none exists, and no room was to be created.
- A window wider than 1350 px inside, the browser zoomed by hand, the day edition by eye, browser
  back and forward, a real screen reader.
- The build, as told.
