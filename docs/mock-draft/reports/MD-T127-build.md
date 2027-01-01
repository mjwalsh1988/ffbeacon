# MD-T127 build: landing, setup, admin and entry bars

Nobody has looked at this in a browser. The landing page was fetched once, signed out, from the
running dev server and answered 200 with the new sections. The rest is checked by type check, lint
and tests. No database change, no change to lib/mock-draft, no CSS added, no guard or naming test
edited.

## Not finished: P19 needs two figures from lib/mock-draft

"My drafts" can show a grade, a place and "Your turn", and puts the room that waits for you first.
The server does not send those yet, so today no grade and no turn shows. `my-rooms.ts` and
`finish-room.ts` are in lib/mock-draft, which I was told not to edit. What the lead or the next
agent adds:

1. In `lib/mock-draft/server/my-rooms.ts`, add to `MyRoom`: `myTurn?: boolean` and
   `grade?: { letter: string; rank: number } | null`. The row already reads these names
   (`ListedRoom` in `app/tools/mock-draft/room-row.tsx`, which can then become `MyRoom`).
2. `myTurn`: read the member's seat for the listed open rooms, and `draft_order`. True when the
   status is live and `seatForRoomPick(current_pick_no, teams, draft_order)` is that seat.
3. `grade`: in `finish-room.ts`, the one file the grading guard lets read stored results, a reader for
   the listed finished rooms that selects `results->grades` only, passes each grade through
   `withCurrentLetter`, and gives back the letter and rank where `rosterId` is the member's seat.
   Null while `readOnTheClockSettings` is off or unread.

The letter is passed as a prop, as `headline-panel.tsx` does. The guard's list of files that read
`.letter` therefore does not name `room-row.tsx`, so it will not catch a letter sent here without
step 3's `withCurrentLetter`.

## Fault by fault

- F35. A chosen tile has a lamp border at night. By day it is ink, because lamp on the day ground
  has almost no edge. This differs from the spec, which named lamp for both.
- F36. Titles start at the top when any tile in the group has a help line. Groups of plain numbers
  are centered and 56 px tall.
- F37. "Advanced order" and "Starting lineup" have the plus and minus marker and an underline.
- F38. Two choices fill the row. Three and six make rows of three, four make a row of four.
- F39. "Create the room now" is on step 1 under the lg width. It is the form's own submit, so the
  creation steps and loading page are as they were. It is not in the lobby's settings dialog.
- F40 and P16. The lineup is a row of colored cells that fills as counts change, over two columns of
  steppers with 44 px minus and plus buttons and a large count. Names and spoken counts are the same.
- F57. "Join room" stays on one line.
- F58 and P18. A sample board sits beside the title. See below.
- F59. One panel for each mode, drawn from the mode list. The other sentences are in three groups
  and the example, all with their words unchanged.
- F60. Each state has its own square: lamp for live, dashed for paused, outlined for the lobby,
  filled for finished. The live mark blinks three times and stops, where the spec said it pulses:
  motion that never stops needs a pause button. The grade half waits on the section above.
- F61. Three rows are held while the list loads.
- F62. The "16" figure is gone. "Free" and "10 to 16 teams" are tags, the second read from the real
  choices.
- F67. The plain bar has no bottom padding. Checked in code: the blocks after it on the guides, the
  tools and My Signal all have their own top margin.
- F68 and P20. Both bar forms have a 120 by 64 px strip of board cells from sm up.
- Admin. The spec lists no fault but a long page. Settings has a row of links to its seven sections,
  and from xl each title sits beside its fields, as on Game Plan. Reports is unchanged.

P18 differs from the spec in one way. It does not use the real board cell, which has photos and
needs about 100 px, so six would not fit a phone. It draws its own small cells with the same position
colors. It runs once, 400 ms a pick, with one button: Pause, Play, then Play again. The button stays
at the end so focus is not lost. With reduced motion the full board is there and the button is not.

## New landing copy, in full

Tags under the description: Free. 10 to 16 teams.

Sample board: "Sample draft. Six teams make three rounds of picks, then your team gets a grade."
With grades off: "Six teams make three rounds of picks."

Step 4 with grades off, in place of the approved line: "See the results. Look back at every pick and
copy a picture to share."

What the room shows you. All of it is free with an account.

While you wait (On the player list)
- Likely gone. Players who will probably be drafted before your next pick are marked Likely gone. It
  is an estimate from each player's rank and ADP, and from the positions the teams in between still
  need.
- Thin positions. The room counts the good starters left at quarterback, running back, wide receiver
  and tight end. A position that is running thin gets a warning mark.
- Queue alerts. Queue the players you want. When one is drafted, the room tells you and shows the
  next best player at his position. On your turn it names queued players who may not last.

Before you pick (On each player's card)
- Compare players. Put two or three available players side by side in one table. It has their value,
  ADP, age and injuries.
- Try him in your lineup. See where he would start for you and which of your starting spots are still
  open.
- Where real drafts take him. See the range of picks where he went in real dynasty startup drafts. It
  shows once at least 10 of those drafts took him.
- 30 day value change. See how far his FF Beacon value has moved in the last 30 days.
- Stacks. The room tells you when a receiver or tight end plays on the same NFL team as your
  quarterback. It works the other way around for a quarterback too.

After you pick (In the room and on the results page)
- Nice Pick. Draft a player well after his rank and ADP, and the room calls it a Nice Pick. The
  biggest ones are called a Robbery. You can turn the celebrations off.
- Win now or later. A meter compares the age of your team with the rest of the room, so you can see
  which way you are leaning. It starts once you have five players.
- Grades (only while grades are on). Every team gets a grade when the draft ends, with the reasons
  behind it.
- Share card. Copy a picture of your draft, or turn on a public card that anyone with the link can
  open.

Small words in the pictures, hidden from a screen reader: TE thin, Next: RB5, Best, 30 days, B+, Nice,
Grade B+ (or Draft done).

Explainer: "Every computer team has a mode." is now the opening line. New headings: How it ranks
players, How it builds a team, If you run out of time. Setup: "Create the room now".

The title, description, sign in line, steps 1 to 4, terms and search description are unchanged.

## Files

New: app/tools/mock-draft/ room-features.tsx, room-row.tsx, sample-board.tsx, sample-board.test.tsx.
components/mock-draft/ board-strip.tsx, grades-on.ts. components/mock-draft/setup/
disclosure-mark.tsx, lineup-spots.tsx.

Changed: app/tools/mock-draft/ page.tsx, page.test.tsx, my-drafts.tsx, my-drafts.test.tsx,
join-form.tsx. components/mock-draft/ computer-explainer.tsx, computer-explainer.test.tsx,
mock-draft-bar.tsx, mock-draft-bar.test.tsx. components/mock-draft/setup/ choice-tiles.tsx,
choice-tiles.test.tsx, lineup-stepper.tsx, setup-form.tsx, setup-form.test.tsx. app/admin/mock-draft/
mock-draft-settings-manager.tsx, mock-draft-settings-manager.test.tsx, blocked-words-form.tsx.

No page that holds a bar was edited. The change is in the bar itself.

## Checks

- npm run typecheck, whole project: no errors.
- eslint on every file above: clean.
- vitest on the four folders, the bar, the explainer, the lobby, the pages that hold a bar and have
  tests, the mode tests, and the guard and naming tests: 62 files, 558 passed.
- Tests changed because the page changed: "Most teams in a room" is now expected to be gone, the
  explainer has four h3 headings where it had one, and its mode sentences are compared as plain text.

## What a browser check should look at

Both editions, at 360, 768 and 1440 px.

1. Landing: the sample board at 360 px (cell names, and the stamp against the caption), beside the
   title at 1024 px, Pause, Play and Play again by keyboard, and with reduced motion.
2. Landing: picture boxes in What the room shows you. "Likely gone" and the Nice stamp are the widest.
3. My drafts, signed in: the four squares, and no jump as the list arrives.
4. Setup at 360 px: tile titles on one line across a row, "Create the room now" beside "Next: Size" or wrapped
   over it, and that pressing it goes through the loading page as before.
5. Setup: the lineup editor at 360 px and in the lobby's Change settings dialog, where two columns
   start at sm by screen width and may be tight. "Superflex (QB, RB, WR or TE)" is the longest name.
6. Chosen tiles in the day edition, and the plus and minus markers in Safari.
7. Admin settings at 1280 px and up: titles beside fields, the jump links landing under the site
   header, and the blocked words box.
8. Bars: the strip in the violet home band and in a plain bar at 640 to 768 px, and the space under
   the bar on Custom rankings, My Signal and the draft guide.
