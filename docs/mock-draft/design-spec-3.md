# Mock draft design spec 3: screen faults, premium visuals, new drafter features

Written 2026-12-31 by the design reviewer (MD-T130). Test room: `qawv0a6c3k`
(MDT130 design review, 12 teams, 20 rounds, Dynasty PPR SF TEP, rookie picks on).

Contents
- Part 0: one data problem to settle before any steal visual is built
- Part 1: faults by screen
- Part 2, APPROVED: visuals, in builder detail, by screen, with the ranked top ten
- Part 3A, APPROVED: gone before your next pick, thin positions, targets
- Part 3B, NOT APPROVED: comparing with past mocks, research for the owner
- Part 3, NOT APPROVED: other new ideas, ranked
- Build order, and what was not checked

How it was looked at. Chrome at 1512 wide and at 500 wide, night edition. The
results page was also squeezed to 375. Day edition was looked at on the results
page only. Paths are from the project root. "MD/" means `components/mock-draft/`.

---

# Part 0. "Steal" has no meaning today

This comes first because six approved visuals lean on the word.

A steal today is a pick whose player value is 350 or more above the "usual price"
of the slot (`MARKET_REFERENCE`, `lib/mock-draft/draft-results.ts`, price from
`buildMarketCurve` in `lib/on-the-clock/surplus.ts`).

Measured on the first 130 player picks of room `qawv0a6c3k`, with its frozen pool:

| Gap above the usual price | Picks | Share |
| --- | --- | --- |
| 350 or more (the rule) | 125 of 130 | 96% |
| 1,000 or more | 112 of 130 | 86% |
| 2,000 or more | 43 of 130 | 33% |

The median pick "beats" the usual price by 1,646. In the six older finished rooms
all 210 stored steals are above 1,000, and every team holds its full three.

Why. The curve takes values in ADP order and then only lets them fall. One low
value early drags every later price down, so the price is a floor, not an average.

What a person sees: every team on every share card has three yellow "Steal"
strips, and the winner "picked up 30,791 points of value". It reads as false
praise. It also cannot drive an animation: it would fire on almost every pick.

Grades are not at risk in the same way. They compare teams in one room, and every
team gets the same lift. Do not change the curve: On The Clock grades and awards
read it too.

## The rule every visual in this document uses

New pure file `lib/mock-draft/pick-value.ts`, browser safe, with tests.

- `place` = players drafted before this pick + 1. Rookie picks are not counted,
  because player ranks do not count them either.
- `rankGap` = place - overallRank.
- `adpGap` = place - the player's place in the pool sorted by ADP. Null with no ADP.
- `gap` = the smaller of the two for a steal, the larger for a reach. With no ADP,
  use rankGap alone.
- `bar` = max(5, 15% of place), rounded up.
- Steal: gap >= bar. Big steal: gap >= 2 x bar. Reach: gap <= -bar.

Both measures have to agree, so a player who is only an oddity of one list is not
called a steal.

Measured with a near version of the rule (pick number in place of `place`): 15 of
152 player picks are steals, 10%, about two for each team in 20 rounds. That is
rare enough to celebrate. Examples it found: Lamar Jackson at 32 (ranked 24, ADP
place 9), De'Von Achane at 121 (ranked 44, ADP place 20).

The rule can be run on saved picks with rank only (ADP is deleted with the pool).
On the six older rooms that gives 9% to 19% steals and 11% to 18% reaches, so old
results pages can use it with no new data.

Needs the lead's call, as it changes stored results: make `stealsOf` use this rule
and store `gap` beside `surplus`, and raise RESULTS_VERSION to 3. Version 2 rooms
have only the old list, so their cards should show "Best values" in place of
"Steal" and "over the usual price". I recommend doing both. Nothing is public yet
(there are no shared cards in the table), so the cost is lowest now.

Tests to write: a pool where ADP and rank disagree, no ADP, rookie picks drafted
before, round one, and a simulated 12 team room where 5% to 20% of picks are steals.

---

# Part 1. Faults by screen

Severity: H breaks or hides something, M looks wrong, L is polish.

## Live room, Board view

F1. H. On your turn the draft tray opens over the whole board. At 1512 by 809 and on
a phone only the heading can be seen. `MD/board/draft-tray.tsx` (`HALF` is 45dvh plus
the header, up to 320 px plus the header). Fix: on a desktop dock the tray as a
right column of 400 px beside the board from 1280 up, with its own scroll. Under
1280 the default stop is collapsed, and half is at most 40% of the height with the
header counted in.

F2. H. Closed tray on a phone: with the clock band, the autopick notice and the
tray header there is no board row on screen at all, only the team names (seen in
rounds 6, 12 and 20). Fix: a closed tray is one 56 px row: title, "Open" button,
nothing else. Order, reason line and "Back to the board" go inside the open tray.
On a phone the autopick notice becomes one line with the button at its right.

F3. M. The open tray has two scrollbars, one inside the other. `draft-tray.tsx`.
Fix: the tray body is the only scroller.

F4. M. Stats in tray rows are not in columns, so figures start at a different place
on each row. Fix: a grid with set columns for finish, PPG and beat rate.

F5. M. Column widths differ from team to team (an injury flag makes a column wider).
`MD/board/board-table.tsx`, `board-cell.tsx`. Fix: `table-layout: fixed`, 136 px each,
and put the injury flag on the team line, not beside the name.

F6. M. The scrolled column is cut by the sticky Round column with no edge. Fix: a
1 px `border-line` on the right of the sticky cells and a solid ground.

F7. L. Columns beyond the right edge are cut with nothing to say there is more.
Fix: "Teams 1 to 8 of 12" beside the layout switch, and a next and previous button.

F8. L. The caption wraps at half the width. Fix: let it use the full line.

## Live room, Draft view

F9. H. After you draft there is no sign that it worked. The page moves to the next
team. Fix: P1 and P2 in part 2.

F10. M. Best available: the small labels touch the big figures (WR10, 16.3, 34%).
`MD/draft/spotlight-card.tsx`. Fix: 6 px between them.

F11. M. Its right half is empty on a desktop. Fix: the value ladder and the beat
line of part 2 (P3, P7) fill it.

F12. M. "Draft  CeeDee Lamb" has a double gap. `MD/player-parts.tsx` `DraftButton`:
`ss-btn` has a flex gap and the name starts with a space. Fix: put both words in one
text node when the name shows.

F13. M. FF Beacon value and ADP show nowhere in the list or the spotlight, only in
the card. They are the two numbers a draft pick is judged on. Fix: P3.

F14. M. "ORDER" and "PLAYER" headings run into each other. `MD/draft/available-table.tsx`.
Fix: widen the first column from 32 to 56 px.

F15. M. The Actions column leaves a wide dead strip at the right. Fix: shrink it to
its buttons and give the room to the new columns.

F16. L. The first row repeats the spotlight player. Fix: keep the row, and mark it
"Shown above" only if the row is removed. I suggest keeping it as it is the one that
stays in sort order.

F17. M. The injury diamond floats about 25 px from the position tag. In the lineup
rail it drops to its own line and makes the row taller. `MD/injury-flag.tsx`,
`MD/draft/roster-panel.tsx`. Fix: keep the 44 px target with a negative margin so
the picture of it sits 8 px from the tag.

F18. M. "No timer" is set in the lamp color and mono at clock size, and stays there
when the draft is paused. `MD/room/clock-band.tsx`. Fix: with no timer, show nothing
on the right while live, and never show it while paused.

F19. M. Three stacked lines sit between the view links and the first player: Read the
room, the autopick notice, and the reason line. About 200 px. Fix: put Read the room
in the header button row, and the reason line inside the list heading row.

F20. L. The view links slide half under the sticky band. Fix: make them sticky with
it (`top: var(--md-band-h)`).

F21. M. Phone: "or press Shift and R" shows on a device with no keyboard. Fix: show
it from `sm` up, as the shortcut is also in Settings.

F22. M. Phone list rows are 150 px tall. The beat rate, the age and the "Rookie
picks" filter each wrap alone to a new line. Fix: two fixed lines: name, tag, team,
age; then three equal columns of figures. Draft and Queue sit at the right of line 2.

F23. L. Phone: BEATS PROJECTION wraps, so its figure sits lower than the other two.
Fix: say "Beat rate" at that width, and align the figures to the bottom.

F24. L. The queue says "Your queue" with rows of four buttons, about 120 px each.
`MD/draft/queue-panel.tsx`. Fix: Move up and Move down become 44 px icon buttons with
the same accessible names, and Draft stays at the right of line 1.

F25. L. Phone sheets have two titles: LINEUP then YOUR LINEUP, QUEUE then YOUR QUEUE.
`MD/draft/phone-sheets.tsx`. Fix: one title.

F26. M. Phone: the sheet's close box and its first line leave a 60 px empty strip on
top, and the desktop drawer the same. Fix: put the title in that strip.

## Live room, Teams, Chat, player card, controls

F27. M. Teams: the seat number is tiny beside the name. The heading bar of your own
team starts at a different place to the others, and its rows sit 7 px lower
(also on results). `MD/teams/teams-view.tsx`. Fix: the same box and padding on all
headings, violet or not.

F28. L. Teams: an unfilled team is a list of the word Open. Fix: P5.

F29. L. Draft log: text starts at a different place on each row, as "1.09 (9)" and
"1.10 (10)" differ in width. `MD/chat/log-panel.tsx`. Fix:
fixed columns.

F30. L. Player card: the loading state is one bare line, and the card jumps when the
data comes. `MD/player-card.tsx`. Fix: keep the height with the three rows drawn as
`bg-wash` blocks.

F31. M. Player card on a phone: the sticky Draft and Queue bar floats above the
bottom and rows show under it. Fix: `bottom: 0` with a solid ground and the safe
area inside the bar.

F32. L. Room controls list all 12 teams even when 11 have nothing to control.
Fix: list people only, then "11 computer teams".

F33. L. "Close the room" is a solid flare button in the controls and in the lobby.
Fix: `ss-btn-outline` with flare text. It still asks first.

F34. L. Settings and controls: heading rules start touching the heading's last
letter. Fix: 12 px before the rule.

## Setup, `/mock-draft/new`

F35. M. A chosen tile looks 2 px smaller than the rest. `MD/setup/choice-tiles.tsx`:
`border-on-lamp` is dark on the night ground. Fix: `border-lamp`.

F36. M. Tile titles sit at different heights in one row. Fix: align to the top.

F37. M. "Advanced order" and "Starting lineup" look like plain labels: `flex` on
`<summary>` takes the marker away. `choice-tiles.tsx`, `setup-form.tsx`. Fix: the plus
and minus marker of `lineup-chart.tsx`.

F38. L. Two-choice rows fill half the width on a desktop. Fix: two columns when there
are two choices.

F39. M. Phone: it says every choice is already filled in, but "Create the room" is
only on step 5. Fix: a "Create the room now" button on step 1.

F40. L. The lineup editor is large buttons and a tiny count. Fix: P16.

## Lobby

F41. H. The sticky start bar covers part of the Invite panel at first view, between
the room link and Copy link, and on a phone covers headings. `MD/lobby/lobby.tsx`.
Fix: make it a normal block under the heading on a desktop, and on a phone give the
page bottom padding equal to the bar.

F42. M. The h1 touches the line above it, on a desktop and a phone, and the focus box
covers that line. `lobby.tsx`, `MD/room/room-header.tsx`. Fix: 8 px.

F43. M. Your avatar tile is violet on your violet row, so it vanishes. Fix: lamp fill
with `text-on-lamp` on that row.

F44. M. Save is 44 px beside a 48 px field, and the row 1 lamp button pushes its
select 2 px out of line. Fix: one height, and a 1 px border on every button kind.

F45. M. Phone: each open team is about 170 px tall, so 12 teams are over 2,000 px.
Fix: two lines per team, mode select beside the name. Desktop: two columns of teams.

F46. L. Two lamp buttons compete: Take this team and Start the draft. Fix: only
Start the draft is lamp.

F47. L. While starting, the bar still says "Ready when you are." Fix: "Setting up
the draft", and P15.

F48. Not proven. My first press on "Start" in the confirm box closed it with no start
and no message. The second try worked, after about 7 seconds. Dev server, one time.
Ask a tester to try it ten times.

## Results

F49. H. Awards and steals are worked out and stored, and the public card shows them,
but the results page never does. `MD/results/results-view.tsx` has no such props,
though `lib/mock-draft/server/read-results.ts` returns both. Fix: P9.

F50. M. The same grade shows two scores: "95 out of 100" in the row, "96 out of 100"
when opened. `MD/results/grade-list.tsx` uses `shownScore(grade.score)` in one place
and `Math.round(part.score)` in the other. Fix: `shownScore` in both.

F51. M. The page is 12,485 px tall on a desktop and 10,871 on a phone, and the first
screen shows one letter and one sentence. Fix: the order in part 2, section B.

F52. M. "Your draft" is a 1,400 px wide band with the letter in its left 10%. Fix: P8.

F53. M. Desktop: the board on results cuts at team 10 with no hint. See F7.

F54. L. Copy results and Go to chat have different borders and heights. Fix: one
button class.

F55. L. With no projections, "Best starting lineups" is a heading over one sentence.
Fix: leave the section out and say it once, in the grade text.

F56. L. Your own row in the grade list has no mark. Fix: `ss-row-mine`.

## Landing, `/tools/mock-draft`

F57. M. "Join room" wraps to two lines on a desktop. `app/tools/mock-draft/join-form.tsx`.
Fix: `whitespace-nowrap shrink-0`.

F58. M. There is no picture of the product on its own page. Fix: P18.

F59. M. "How the computer picks" is 15 ruled sentences, and the three modes are mashed
together. `MD/computer-explainer.tsx`. Fix: three panels, one for each mode.

F60. M. My drafts: live, paused, waiting and finished all look the same, and there is
no grade. `app/tools/mock-draft/my-drafts.tsx`. Fix: P19.

F61. L. "Loading your mock drafts." makes the page jump. Fix: hold three rows.

F62. L. "16 most teams in a room" is a weak lead figure. Fix: drop it.

## Share card

F63. H. The steal strips, see part 0.

F64. L. Tall picture: the award, steal and footer text is small for a phone story,
while there is free space in the header panel. `MD/share/draft-card-image.tsx`. Fix:
header 220 px to 180 px, and 2 px more on those lines.

F65. L. One award leaves the left strip half empty on the wide picture. Fix: with one
award, show its metric under it.

F66. L. Value tiles under a player with no steal strip are centered lower than the
ones beside it. Fix: anchor pick and value to the top of that box.

## Admin and entry bars

No fault in `/admin/mock-draft` or `/admin/mock-draft/reports` beyond a long page.

F67. L. Custom rankings, phone: about 100 px of empty space follows the bar before the
next rule. On My Signal it is about 180 px. Fix: the bar's bottom padding or the
next block's top margin, not both.

F68. L. Every bar is the same text and button. Fix: P20.

Totals: 68 entries. 6 H, 34 M, 27 L and 1 not proven (F48).

---

# Part 2. Approved visuals

Rules for all of them.

- Tokens only, zero radius, no gradient, three fonts. Figures are `ss-fig`.
- The heat meters of Game Plan use a gradient (`HeatMeter`). Do not use that one
  here. `GradeRing` uses one solid heat color and is fine.
- Nothing may delay a pick. Visuals start after the pick event is in the store, and
  none is awaited. No visual takes focus.
- Motion only inside `motion-safe:` or a `prefers-reduced-motion` block. With reduced
  motion the end state shows at once, and all of the content is still there.
- Speech goes only through `useRoomAnnouncer` (`MD/room-announcer.tsx`). One event is
  one line. Never add a live region.
- A chart is `role="img"` with a one-sentence summary and a real table in `<details>`.
  A small repeat of something already written on the row is `aria-hidden`.
- Position is always written. Fill is only the second sign.
- Heavy sums run once per `picks` change in `useMemo`. Pass results to memo rows as
  plain strings and numbers, so rows that did not change do not draw again.

Sizes: S is under half a day, M is about a day, L is two to three days, for one
developer, tests included. These are my estimates from reading the code.

## Top ten, most effect for the least work

| Rank | Idea | Size |
| --- | --- | --- |
| 1 | P2 Nice pick moment | M |
| 2 | P9 Awards and steals on the results page | S |
| 3 | P1 Pick landed stamp | S |
| 4 | P8 Your draft, as a real headline panel | M |
| 5 | P6 Steal and reach marks on the board | S |
| 6 | P4 Draft path: whose turn, and how far away you are | M |
| 7 | P7 The line beside the beat rate | M |
| 8 | P5 Lineup that fills up, with a stamp when complete | S |
| 9 | P10 Value by pick | M |
| 10 | P3 Value step and drop-off marks in the list | M |

All of part 2 is before launch, by the owner's decision. If time runs short, P13,
P16 and P20 are the ones a drafter would miss least.

## Section A. Live room

### P1. Pick landed stamp. S

Sees: you press Draft. Under the clock band a strip wipes in from the left: the
player's photo at 56 px, "You drafted" as a kicker, the name in display type, then
"Your WR1. Pick 1.10." A lamp stamp "Drafted" lands at the right. It leaves after 4
seconds.

Where: new `MD/room/pick-moment.tsx`, drawn by `room-shell.tsx` directly after
`ClockBand`, `absolute` at the band's bottom edge, `z-20`, full page width on a phone
and 560 px at the right on a desktop. It lies over the page and moves nothing.

Data: the newest pick in `RoomState` (`latestPick`), its pool entry from `byId`, and
the count of your picks at his position. All loaded.

Shows only for `pick.seat === me.seat`. Also for autopick and a run-out clock, with
the kicker "Autopick drafted" or "Time ran out, drafted for you" from `madeBy`.

States: a changed pick shows nothing. On the first load of a room, show nothing for
picks already made (compare with the first snapshot's seq). Two picks in a row at the
turn of a snake: the second takes the place of the first.

Motion: new keyframe `md-pick-in`, a 260 ms `clip-path: inset()` wipe, and
`md-stamp-in`, 220 ms, scale 1.25 to 1 with the turn of `ss-stamp-r`. Reduced motion:
none.

Access: the strip is `aria-hidden`, as the room already says "You drafted ...".
Reuse: `EntryPhoto`, `EntryTag`, `ss-stamp`, `ss-kicker`.

### P2. Nice pick moment. M

Sees: when your pick is a steal by the part 0 rule, the strip of P1 grows into a
panel. Lamp fill, "NICE PICK" at 64 px display type (40 on a phone), or "ROBBERY" for
a big steal. Photo at 96 px, name, then up to three facts. Six short lamp bars sweep
out from the photo, like a beacon, once. It leaves after 7 seconds.

Facts, in this order, first three that exist:

| Fact | Words | Source | There today |
| --- | --- | --- | --- |
| Places past his rank | "Ranked 44th. You got him 121st." | `overallRank`, place | Yes |
| Places past his ADP | "Usually goes about 20th." | `adp` sorted in the pool | Yes, if he has an ADP |
| Rank at his position | "RB14, and the 31st back taken." | `positionRank`, picks | Yes |
| Last season | "Finished RB6 in 2026, 17.2 a game." | `stats` | Yes |
| Value against the pick | none | see part 0 | Do not show. The figure is not honest yet |
| Nobody left like him | "The last good tight end." | 3A feature 2 | Once that is built |

Where: the same component as P1. One `kind` prop: `plain`, `steal`, `big`.

Who sees it: you, for your own pick. For another person's steal: P1's strip with their
team name and "Steal", no large panel. For a computer's steal: no strip, only the board
mark (P6), since Instant rooms make several picks a second.

Controls: it has a Close button, since it holds longer. Pointer over it or focus in it
stops the timer, as `ToastItem` does in `components/toast.tsx`. Reuse that hold logic.
If you are on the clock again, it closes at once, so it never covers your next turn.
It never covers the clock band.

Settings: a switch "Show pick celebrations" in `MD/announce-settings-dialog.tsx`, on by
default. Keep it in `localStorage` (`md-celebrate`), so no table change.

Speech: add one sentence to the existing line for your pick, not a second line: "You
drafted De'Von Achane. Nice pick. Ranked 44th, taken 121st." Done in
`lib/mock-draft/announce-lines.ts` where the line for your own pick is made. The panel
text is real text, in a `role="group"` labelled "Nice pick". It is not live.

Motion: the P1 wipe, then `md-beam`, 6 bars, `transform: scaleX` 0 to 1 and out, 700 ms,
once. Transform and clip only. Reduced motion: still panel, no bars.

Night and day: lamp with `text-on-lamp` works in both.

Tests: fires once per seq, not on reload, not for a changed pick, closes on your turn,
focus stays on the list, no `aria-live` in it.

### P3. Value step and drop-off marks in the list. M

The pool's `tier` cannot be used for this. Tier 1 holds 27 quarterbacks, 33 backs, 42
receivers and 12 tight ends, so nobody would see a line in the first ten rounds.

Sees: two things. (a) A 96 px bar on each row, as long as his value beside the best
player left at any position, with the value written over it. (b) With a position filter
on, a lamp rule between two rows where value falls sharply: "Big drop after this. 3 left
above it."

Where: `MD/draft/available-table.tsx`, a new Value column between Player and the stats
(desktop), and at the right of line 1 on a phone. Also the spotlight's right half: value,
ADP, and "Next best back: 1,240 less".

Drop rule, in `lib/mock-draft/value-steps.ts`: for one position, sort the whole pool by
value and take the players up to teams x spots x 1.5. A step is a drop of at least 8% of
the higher value that is also one of the six largest in that stretch, with two or more
players in each group. Worked out once per room, as it uses the whole pool and not who is
left. Check it on a real pool before launch: 3 to 6 groups at each position is right.

Data: `value`, `position`. Loaded. Null value: "No market value", no bar.

Access: the figure is the real text; the bar is `aria-hidden`. The drop is a full table
row with a `th scope="colgroup"` style single cell, as the tier rows of an imported board
are now. When the reader's own board has tier lines, show those and not these.

Order other than FF Beacon or ADP: no drop rules.

### P4. Draft path: whose turn, and how far away you are. M

Sees: in the clock band, a row of 12 small squares, the next 12 picks. The first is lamp
(on the clock). Yours are violet with "You". Each holds a seat number. A person has a
solid border, a computer a dashed one. As a pick is made the row slides one place left.

Where: `MD/room/clock-band.tsx`, under the message, 28 px squares from `sm` up. On a
phone: 8 squares, 24 px. They are not buttons, so target size does not apply.

Data: `seatForRoomPick` in `lib/mock-draft/order.ts` for the next 12 picks. Loaded.

Also in the band: the clock bar turns flare in the last 10 seconds, and the digits
step to flare with it (`ss-down` ink). Your turn gets a full lamp band for 600 ms, then
the normal look. Use `ls-flash`.

Access: the row is `aria-hidden`. "You pick in 8 picks" is already there as text.
Motion: 200 ms `translateX`. With Instant computers, skip the slide when two events come
within 250 ms.

### P5. Lineup that fills up. S

Sees: above Your lineup, one row of cells, one for each starting spot, in lineup order.
Open cells are dashed with the spot's letters. A filled one takes the position's fill and
drops in. When the last is filled, a lamp stamp: "Lineup set".

Where: `MD/draft/roster-panel.tsx`, and a 16 px version on each team heading in
`MD/teams/teams-view.tsx`, so the 12 teams can be compared at a glance. The phone's
Lineup button gets the same row under its label.

Data: `buildTeamRoster`. Loaded. Reuse: `ss-track`, `ss-track-cell`, `POSITION_BADGE`.

Access: `aria-hidden`; "4 of 10 starters filled" is the text and stays.
Speech: once, when full: add "Your starting lineup is full." to your pick's line.

### P6. Steal and reach marks on the board. S

Sees: a steal has a 4 px lamp bar on the left of its cell and the tag "Steal +77". A reach
has a dashed left bar and the tag "Reach -14". A switch over the board, "Show steals and
reaches", on by default. Under it: "5 steals, 3 reaches so far."

Where: `MD/board/board-cell.tsx`, on the line with the NFL team. In List layout the same
tag at the row's end. In the log too.

Data: part 0 rule. In the live room with ADP, on results with rank only.

Your column is violet: lamp on violet is fine, and the tag keeps its own fill.
Access: the words are in the cell, so nothing is by color. Number means places.
Performance: work out one `Map<pickNo, {kind, gap}>` in `board-view.tsx`, pass `kind` and
`gap` as props, and add both to the memo test at the foot of `board-cell.tsx`.

### P7. The line beside the beat rate. M

Sees: a 64 by 20 px line, no labels. A flat rule is his projection. The line is each game
last season, above or below it. Ends with a dot: lamp if the last game beat it.

Where: right of the beat rate in the spotlight (120 by 32), the list, and the player card.
In the card it is a full chart, 100% by 96 px, with weeks under it.

Data: NOT in the pool today. The pool has only the rate. What to add:
- `DrafterStats.weekly?: (number | null)[]`, one item for each week of the stats season:
  points above or below projection, one decimal. Null for a bye, no projection, or a week
  that is not graded. A missed game he was projected for counts as a miss in the rate, so
  store it as `"out"`, drawn as a gap with a tick on the rule.
- Source: `player_weekly_projections` for the pool's one projection source, and
  `player_stats` for the same scoring key. Use the same rules as `accumulate` in
  `lib/calculate-projection-accuracy.ts`, including the settled weeks rule. Put the week
  rule in one shared function. Do not write it twice.
- Cost, measured on one 600 player pool: 9,814 projection rows and 7,420 game rows for
  2026. `loadGames` in `lib/mock-draft/pool-loader.ts` already reads those game rows, so add
  `week` and the points column to it. Projections are 12 more reads (50 players each, under
  the row cap), eight at a time, when the draft starts. Keep the line for the first 300
  players by rank only. That is about 25 KB in a pool row that is now 108 KB.
- A failed weekly read leaves `weekly` out and logs it. It must not stop a draft.

Honesty: the rate covers up to 49 graded weeks over several seasons, and recent games
count more. The line is one season. So the card's chart says: "2026: beat his projection in
9 of 17 games." The rate above it keeps "48 graded weeks". Never put the two together as
if one came from the other.

Access: in the list and spotlight the line is `aria-hidden`, because the card has all of
it. In the card: `role="img"` with that sentence, and a table of week and points over or
under. Reuse `makeScale`, `linePath` and `DataTable` from `components/chart-kit.tsx`.

No `weekly`: no line and no gap. Rookies: no line.

### P11. Position runs. S

Sees: a strip over the list: the last 12 picks as position tags, newest at the right.
When five of the last eight are one position, a violet tag: "Run on receivers: 5 of the
last 8."

Where: `draft-view.tsx`, in the list heading row, and over the board.
Reuse: `detectRun` in `lib/on-the-clock/draft-alerts.ts`, which is pure. It takes
`ShapedPick`, so map `{pickNo, position}`. Rookie picks count in the window as "Pick".

Speech: once when a run starts, only if it is not your turn, as kind `news`. Not again
until that position falls under three of the last eight. Strip is `aria-hidden`, the run
line is text.

### P12. Confirm step with a face. S

Sees: photo at 96 px, name, the three figures, and your lineup row (P5) with his cell
blinking in: "Fills your WR2 spot."
Where: `MD/draft/draft-confirm.tsx`. Data: loaded. No extra press, no delay.

### P13. Player card season bars. M

Sees: past seasons as three columns of points a game, finish written on top. Games missed
as 17 cells for each season, missed ones dashed.
Where: `MD/player-card.tsx`, `MD/injury-section.tsx`. Data: `pastSeasons` from the card
route and `injury.missedBySeason`. Loaded.
Access: `role="img"`, and the tables of today go under a disclosure.

### P14. Draft progress line. S

Sees: a 4 px line under the view links, a mark at each round, filled to the current pick.
Access: `aria-hidden`. "Round 3, pick 2" is in the band.

### P15. Start of the draft. S

Sees: on start, the band says "Round 1" at 96 px for 900 ms, with the 12 teams of P4
dropping into place, then the normal band. Lay it over the page, never hold the clock for
it, and skip it if the reader has the first pick, comes in late or uses reduced motion.
Speech: nothing new.

### P16. Lineup editor as a lineup. M

Sees: in setup, the lineup as the row of cells of P5, filling as counts change, with
compact minus and plus buttons under each kind.
Where: `MD/setup/lineup-stepper.tsx`. Keep its names and its spoken count.

### P17. Finish of the draft. S

Sees: when the last pick is in, the band turns violet: "That is the draft", your lineup
row in full, and "See your grade" as the one lamp button.
Where: `clock-band.tsx`, complete state. Do not show the grade here: it is stored after
the last pick and may not be ready. Focus goes as it does today.

## Section B. Results page

New order: headline (P8), awards and steals (P9), value by pick (P10), strengths (P21),
all grades, lineups when there are projections, board, teams, share, chat. Your own team
is first everywhere.

### P8. Your draft, as a headline panel. M

Sees: a violet panel the full width. Left: the grade at 200 px (128 on a phone). Middle:
place as 12 blocks, yours lamp: "5th of 12". Right: your best three picks as photo tiles,
each with its steal mark. Under it, the grade's one-paragraph review, which today is
hidden in the closed list.

The reveal: the letter stamps in with `md-stamp-in` on first view, once, by
`sessionStorage`. The letter is in the page from the server, so nothing waits for it.

Data: `grades[]` (`letter`, `rank`, `score`, `review`), `picks`. Loaded.
Reuse: `GradeLetter`, `GradeReview`, `EntryPhoto`.
States: a watcher gets the winner's panel, titled "Best draft". Grades off or failed:
the three picks and no letter, with today's words.
Access: h2 "Your draft", then "Grade B minus, 5th of 12 teams." as text. Blocks are
`aria-hidden`.

### P9. Awards and steals. S

Sees: a row of award plates. Yours are lamp, others outlined: the title in display type,
the category, the team, the metric. Then "Steals of the draft": the best five of the room,
each with photo, pick, rank, team.

Where: new `MD/results/awards-panel.tsx`, after P8. Add `awards` and `steals` to
`FinishedResults` and pass them from the results page. `read-results.ts` has them.
Plates come in one by one, 60 ms apart, when first seen. Reduced motion: all there.

Data: stored. Steals by the part 0 rule from saved picks (rank only), so version 1 and 2
rooms work. Metrics say "pick 27": run them through the short pick rule of
`draft-card.ts`.
States: null awards: "Awards were not worked out for this draft." No steals: "Nobody fell
far enough to be called a steal."
Access: a list, h3 for each award. No picture carries a fact alone.

### P10. Value by pick. M

Sees: your 20 picks as 20 columns on a center line. Up is players who fell to you, down
is players you took early, height in places. Lamp up, dashed down. The best is named on
the chart. A select shows any other team.

Where: new `MD/results/value-chart.tsx`.
Data: `place` and `overallRank` from saved picks. Loaded, all rooms.
Say under it: "Places between when each player was taken and his FF Beacon rank when the
draft started."
Rookie picks: a dotted stub with no height, as their place is not saved.
Phone: 20 columns fit 335 px at 14 px each. No sideways scroll.
Access: `role="img"`: "Your best pick by rank was ... 23 places after his rank. Your
earliest was ... 9 places before." Table under "Show as a table".
Lead decision, 2027-01-01: the chart marks steals. Lamp is for steals alone, here and on the tall picture; other picks above the line are wash with an ink edge.

### P21. Strengths by position against the room. M

Sees: four rows, QB, RB, WR, TE. On each, 12 ticks for the 12 teams from weakest to
strongest, yours a lamp block, and your place in words: "2nd of 12 at receiver".

Data: sum the saved `value` of each team's players at a position, counting only the best
ones up to the starting need plus two, so a pile of bench players does not win. Loaded.
Call it "by FF Beacon value", not by points. Null value: left out, and say how many.
Where: new `MD/results/strengths.tsx`. Reuse the thought of
`components/league-blueprint/standing-panel.tsx`.
Access: `role="img"` for each row and a full table of 12 teams under a disclosure.

### P22. Grade list with score bars. S

Sees: each row has a bar of its score behind the place line, all on one scale, with a rule
at the 50 to 60 average. Your row is violet.
Where: `grade-list.tsx`. Data: `score`, drawn with `shownScore`. Bars `aria-hidden`.

### P23. Team picture in the Teams list. S

The lineup row of P5 on each team heading, the grade letter at its right, and age as
"Average starter age 25.4". Age is NOT saved with a pick. Show it in the live room only,
where the pool has it.

## Section C. Share card and landing

### P24. Card that shows one thing big. M

Wide picture: the grade panel grows from 332 to 400 px with the 12 blocks of P8. In place
of steal strips on every tile, one lamp tile, "Steal of my draft", with the facts of P2.
The other three stay plain. Tall picture: the value columns of P10 above the lineup.
Where: `MD/share/draft-card-image.tsx`, `lib/mock-draft/draft-card.ts` (new fields `gap`
and `place`, from saved picks). Satori draws flex boxes only, so the columns are divs.
Access: `draftCardDescription` adds "Steal: ... ranked 44th, taken 121st." The public page
has all of it as text.

### P25. Public card page. S

Same P8 panel at the top in place of the three figures, then the picture. Today the
grade is written in the figures, then again in the picture right below.
Where: `MD/share/draft-card-page.tsx`.

### P18. Landing picture. M

Sees: beside the h1, a small live board, 6 teams by 3 rounds, drawn with the real board
cell, filling one pick at a time, then a grade stamp.
Data: a fixed sample in code. Label it "Sample draft". Use position tags and "WR1" style
names, not real players, as a made-up draft must not look like a real one.
Motion: 400 ms a pick, runs once, with a Pause button. Reduced motion: the full board.
Access: `aria-hidden`, with one sentence of text beside it.

### P19. My drafts with a grade. S

Sees: each finished row has the letter at 48 px at the left and your place. A live room has
a lamp "Live" tag with a pulsing square, paused is dashed, waiting is outlined. First in
the list: the room where it is your turn.
Data: `my-rooms.ts` needs `current_pick_no`'s seat and, for finished rooms, the one grade of
the member's seat from `results`. Read it with a JSON path for the listed 10 rooms, never the
whole `results` for all. Letters through `withCurrentLetter`. Follow the grades switch.

### P20. Entry bars with a hint of the product. S

A 120 by 64 px strip of board cells (tags only) left of the words, from `sm` up. `aria-hidden`.
Where: `MD/mock-draft-bar.tsx`, both forms.

---

# Part 3A. Approved new features

All three are worked out in the browser from what the room holds. No server call, no new
table, no wait before a pick. Put them in one hook, `MD/draft/use-draft-read.ts`, which
returns `{ gone, supply, targets }` from `picks`, `rows`, `entries`, `settings` and `me.seat`.

Speed. Each pick means one pass over at most 600 players and one sort that `orderPool`
already does. Use `useMemo` on `picks`, wrapped in `useDeferredValue`, so with Instant
computers React drops stale passes and the Draft button answers first. Limit: 4 ms on a
mid phone, to be measured with the Performance panel, not guessed. Draw labels only for
rows on screen.

They must not read or use the computer teams' modes or weights. It would feel like
cheating, and it would be wrong in a room of people.

## 3A.1 Likely gone before your next pick. M

What a person sees
- On each list row, a small four-cell meter and words: "Likely gone", "Could go either
  way", "Should be there". No percent.
- On your turn, over the list: "You pick again in 14 picks." and a filter "Likely gone",
  which shows only those players.
- On the spotlight: "If you wait, he is likely gone."

How it is worked out, `lib/mock-draft/gone-before.ts`, pure
1. `n` = picks by other teams between now and your next turn. On your turn that is the
   turn after this one. Otherwise it is your coming turn. Use `picksUntilSeat`.
2. Line up the players left by FF Beacon rank, whatever order the reader is using.
   Include the next rookie picks at their place (`approxPlace`) if the room has them, since
   they use up picks.
3. Need: for each player, count the teams that pick in between and could still start him
   (`starterNeed`, held by seat). If none could, move him back by half of n places. Nothing
   else. Keep it simple enough to explain.
4. `ratio` = his place / n.

| Ratio | Words | How often such players were gone, test room |
| --- | --- | --- |
| up to 0.5 | Likely gone | 67% to 72% |
| 0.5 to 1 | Could go either way | 44% to 59% |
| 1 to 2 | Should be there | 11% to 25% |
| over 2 | nothing shown | 0% to 4% |

That test: room `qawv0a6c3k`, every pick made by then, steps 1, 2 (without rookie picks) and
4. The need step was not tested. I also tried ADP alone: its top group was gone only 41% to
45% of the time. So use rank, not `simulateRemainingDraft` from On The Clock, which goes by
ADP. Limits: one room, one format, all computer picks (they draft largely by our rank).
People may follow ADP more. Before launch, run it over the simulated rooms of
`lib/mock-draft/simulation.test.ts` in each format, and make the test fail if "Likely gone"
is right less than 60% of the time. After launch, check it on finished rooms with people.

Say it honestly, once, in the explainer under the list: "Our estimate from FF Beacon rank
and what teams between you and your next pick still need. Players do go early."

States
- n under 3: no labels. "You pick again in 2 picks" is enough.
- No picks left, watching, finished, or paused: hidden. Paused keeps the last labels.
- Autopick on: labels stay.
- Kickers and defenses: no label.

Placement: desktop, a column after Value called "Next pick". Phone, at the end of line 2 as
text, with the meter. Player card: one line. Results: nothing.

Access: the words are the real text, the meter is `aria-hidden`. The row's Draft button
keeps its short name. Changing labels are not spoken. "Read the room" adds: "Likely gone
before your next pick: A, B and C." (three at most).

Reuse: `ss-track`, `picksUntilSeat`, `starterNeed`.

## 3A.2 A position is running thin. M

What a person sees
- A strip over the list, one block for each position in the lineup: "TE", a bar of good
  players left against starting spots still open, "4 good left, 7 spots open".
- A block turns lamp when thin and flare when the last one is there. Words change too:
  "Plenty", "Running thin", "Last one", "None left".
- Pressing a block sets the position filter.

How it is worked out. `runningOutOf` in `lib/mock-draft/starter-need.ts` already has it
inside: `good` (players left worth at least 85% of the last needed starter) and `owed` (spots
teams still have to fill). Move that part to an exported pure function in the same file,
`positionSupply({pool, board, picks, teams, need, lineup})`, returning for each position
`{ good, owed, started }`, and have `runningOutOf` call it, so the computers and the warning
always agree. Its tests must stay green with no change.

- Count all spots at each position (`requiredStarters`), not the next spot only.
- Thin: `good < owed`, and good is no more than half of teams x spots. Last one: good is 1.
  None left: good is 0 and owed is over 0. Everything else is plenty. When owed is 0, say
  "All teams set".
- Flex spots are not counted. Say so in the explainer: "Counts spots only that position can
  fill. Superflex counts as a quarterback spot."
- These limits are my proposal. Run them on simulated rooms. Right is one change to thin for
  each position in a draft, and none in round 1.

Alerts. One spoken line, only when the block changes for a position where YOU have an open
starting spot: "Tight ends are running thin. 3 good ones left and 6 spots to fill. You still
need one." Positions you have filled change on screen only. At most one line for each
position and level in a draft, kept in a ref. An undone pick does not speak it again. Two at
once are one line.

A toast for the same news: no. The strip is there, and toasts would cover the list.

Placement: `draft-view.tsx` under the heading, and the top of the open tray. Phone: a 2 by 2
grid, 44 px tall, above the filters. To save height it takes the place of the position filter
chips there, as it does the same job; All, Rookies and Rookie picks stay as chips.
Results: a line in P21, "The room ran out of good tight ends at pick 84", can be worked out
from saved picks only for players drafted, since the pool is gone. Skip it.

Access: each block is a button, named "Tight ends, running thin, 3 good left, 6 spots open.
Show only tight ends", with `aria-pressed`.

## 3A.3 Targets, with a warning when one is at risk. M

Use the queue. Do not add a second list. The queue is saved for each room, already drives
autopick, and a person who queues a player already means "I want him". A second list would
leave them asking which one autopick follows.

What a person sees
- Queue heading: "Your queue" becomes "Your targets", with the line "If your time runs out,
  the top one is drafted for you." The Queue button becomes "Target". If the owner would
  rather keep the word Queue, nothing else here changes.
- Each target has the words and meter of 3A.1. "Likely gone" has a lamp left bar.
- On the list and the board tray, a targeted player has a small lamp corner and "Target".
- On your turn with a target at risk, a line over the list: "2 of your targets may not last
  to pick 39: Malik Nabers, Drake London." with Draft buttons by each name.
- When someone else takes a target: he stays in the list for the rest of that round, struck
  through, "Taken by Team 4 at 2.07", with the next best at that position and a Target button
  for him. Then he goes.

Alerts, through the announcer
1. Taken: added to the pick's own line: "Team 4 drafted Malik Nabers, one of your targets."
   If "Read picks aloud" is Only when my turn is near or Off, this one still speaks, unless
   it is Off.
2. At risk: added to your turn line, where you can act on it: "You are on the clock. Malik
   Nabers may not last to your next pick." Two names at most, then "and 2 more".
Nothing is spoken about risk between your turns, since you can do nothing then. This is the
main guard against noise.

On screen, alert 1 also shows a toast for 6 seconds, with `useToast` (`components/toast.tsx`,
already mounted in `room-client.tsx`). Its region is named "New messages" and its Dismiss
button says "message from": both need a prop for this use. At most one toast at a time for
targets: a second takes the place of the first under one id. In an Instant room, where seven
picks may land together, join them: "3 targets were taken."

Data: `me` queue, picks, 3A.1. Loaded. The struck rows are kept in the browser only. The saved
queue drops drafted players as it does today. The next rookie pick can be a target and has no
risk words.

Access: focus never moves. If a struck row had focus, `useRowFocusKeeper` must treat it as
still there, and only act when it leaves. Struck text has "Taken" in words.

Size: M, mostly the kept rows, the focus tests and the toast words.

Order to build: 3A.1, then 3A.3, which needs it. 3A.2 stands alone.

Risk to the room's speed: low for all three. The one thing that can hurt is drawing 60 rows
again for each Instant pick, so labels must be plain props and rows must be memo.

---

# Part 3B. Past mocks comparison: research for the owner's decision

Not approved. No builder spec.

## What is kept today

| Kept | Where | How long |
| --- | --- | --- |
| Room settings: format, teams, rounds, lineup, dates | `mock_draft_rooms` | No end date once a pick was made |
| Every pick: number, team, player, position, NFL team, who made it, and his rank and value that day | `mock_draft_picks` | No end date. The cleanup never deletes a pick |
| Grade score, place, parts, review, best pick | `mock_draft_rooms.results`, about 5 KB a room | No end date |
| Awards, top three steals for each team, lineup points | the same, version 2 | No end date |
| Which member had which team | `mock_draft_seats.member_id`, with an index for finding them | Until the account is deleted |

## What is deleted, and when

- The player pool, as soon as grades are stored. So ADP, tiers, age and last season's figures
  are gone. Value and FF Beacon rank stay with each pick.
- A room with no picks, 24 hours after its last use.
- A paused room nobody comes back to is closed after 72 hours. Picks stay, but it has no
  grade, so it cannot be compared.
- Chat, 30 days after the end.
- If the account is deleted, the link from the person to the team is cleared. Picks and the
  grade stay with no name. History is gone for that person, as it should be.

## What can be compared today, with no new table

For each finished room you had a team in:
- Grade, place and score, as a line over time.
- When you took your first QB, RB, WR and TE, and how many of each you drafted.
- Players you keep drafting: "Nico Collins, 4 of your last 6".
- Players who fell to you or that you took early, by rank.
- This mock against your average at each position, by value.
- Which picks were yours and which autopick made (`made_by`), so a draft the computer made can
  be left out.

## What cannot

- Anything by ADP, age or tier, in any room already finished.
- Lineup points in the off-season. There were no projections, so it is empty in all seven
  finished rooms there are now.
- Fair comparison across formats. A superflex draft and a one quarterback draft have to be
  kept apart.

## A warning about the grade

A grade compares you with the other teams in that one room. A B in a room of 11 computers and
a B against friends are not the same. So "you went from C to A" is honest only as "how you did
in each room", not as "you got better". Players you keep drafting, and when you take each
position, are honest today, and I think they are more useful.

## What a useful version shows

One panel on the results page, "You, over your last mocks", same format only:
1. This draft against your usual: first QB at round 2, usually round 5.
2. Your five most drafted players.
3. Grades as a row of letters.
4. One sentence: "You take your first tight end three rounds later than the room does."
It shows from the third finished draft in a format. Before that: "Finish 2 more drafts in this
format to see your habits."

## Two sizes

Works today. M, about two days. One new read when the results page opens: your latest 10
finished rooms in that format, your picks in them, and your grade. All by the index that is
there. At most 300 pick rows, so no row cap trouble. Loaded after the page, so results do not
get slower. No migration. Nothing in the live room. The privacy page already says picks and
grades are kept with no end date. I would add one sentence: "We show you your own past drafts
side by side."

Full. L, about a week. Adds:
- A new table, one row for each member and finished draft, written when grades are stored:
  format, teams, rounds, grade, place, value by position, first round at each position, average
  age, share made by autopick, number of people in the room. Own rows only, deleted with the
  account. A backfill can fill all but age for old rooms.
- ADP place and age saved with each pick at draft time (two columns on `mock_draft_picks`, and
  the function that commits a pick).
- A history page in My Beacon, with filters and "leave this one out".
- A delete my history control, and a privacy page section for it.
- No change to how long things are kept.

## Recommendation

Approve "works today", after launch. All the data is being kept already, so waiting loses only
one thing: ADP and age, which are deleted at the end of each draft. If you think you will want
the full version, have the two columns added to picks before launch. It is S, it slows nothing,
and it cannot be done later for drafts that are over. Decide on the full version when people
have five or more drafts each.

Questions for the owner
1. Build the small version after launch? My pick: yes.
2. Start saving ADP place and age with each pick now? My pick: yes.

---

# Part 3. More new ideas, not approved

Ranked by worth to a drafter. None exists in the mock room today. Checked against the
tables. Schedules and bye weeks for 2027 are left out, as there is no such data yet.

1. Mock my real league. M. Pick one of your synced Sleeper leagues, and setup fills with its
   teams, lineup, scoring and manager names. Data: `leagues.roster_positions`,
   `scoring_settings`, `total_rosters`, and league users, all stored. Risk: lineups the mock
   room does not have (defenders, two flex kinds) must be said in words, and the format goes
   through `resolveLeagueContext`. Access: a labelled select, and a summary of what was filled.
2. Compare two or three players. S to M. Tick two rows, see them side by side: value, ADP,
   finish, points, beat rate, age, injuries, and what each does for your lineup. Data: pool.
   Risk: one more control on a crowded row. Put it in the player card. Access: a real table,
   players across.
3. Where real drafts take him. M. "In 113 real startup drafts he went from pick 18 to 41."
   Data: `draft_market_adp` (earliest, latest, spread). Players with 10 or more samples:
   516 in superflex TE premium, 320 in superflex, 287 in one quarterback, 0 in one quarterback
   TE premium. So it has to be left out there. Frozen in the pool at start. Access: range bar
   with the sentence as text.
4. Rising and falling. S. An arrow with his 30 day change in value. Data:
   `player_value_trends`, filled for 5,837 FF Beacon rows. Frozen at start. Access: "Up 340 in
   30 days" in words.
5. Win now or later meter. S. A needle from "Win now" to "Build" that moves with each pick, by
   the value-weighted age of your team, beside the room's average. Data: age and value, in the
   pool. Risk: needs cut points tested on simulated rooms. Access: words and a figure.
6. Try him in my lineup. S. In the card, before you draft: your starters with him in, and what
   is still open. Data: pool and `buildTeamRoster`. Access: a list, "New" in words.
7. Draft again from this pick. L. From results, open a new room with every pick up to, say,
   4.10 already made, and take the other player. The best way to learn from a mock. Data: saved
   picks. Risk: values have moved since, and the pool is gone, so a new pool is needed, and the
   picks before have to be copied in by the server. Access: one button on each pick.
8. Stacks. S. "Pairs with your quarterback" on his receivers and tight ends. Data: `nflTeam`
   in the pool. Risk: teams change in the off-season; the pool has today's. Access: a word tag.
9. Backup for your back. S. Marks the next best back on the same NFL team as one of yours.
   Data: `nflTeam` and `positionRank`. Risk: our rank is not a depth chart. Say "next ranked".
10. Injury risk of your team. S. Games your starters missed in the last three seasons against
    the room. Data: `injury.missedBySeason`. Risk: reads as a forecast. Say it is the past.
11. A plan you can follow. M. Before the draft, set rounds for each position ("QB by round 3").
    The room tells you when you are off it. Data: your own entries. Risk: needs a place to be
    saved.
12. Notes on players. M. Your own notes, seen in the card in every room. Needs a new table with
    own-row access.
13. Three things for next time. M. After the draft, three plain lines from stored facts: your
    earliest reach, your weakest position, a steal you passed on. Data: saved picks. No AI.
14. Trades during the draft. Very large. Changes whose turn it is, everywhere. Not for now.

If I had to choose two for launch: 2 and 4. Small, loaded from data we have, and used on each
pick.

---

# Build order

1. F1, F2, F41, F49, F50, and the small spacing faults. They are cheap and the board ones
   decide how the rest fits.
2. `pick-value.ts` and the decision on stored steals (part 0).
3. P1 with P2, then P6.
4. P8, P9, P10, P21, P22.
5. 3A.1, 3A.3, 3A.2.
6. P5, P4, P3, P7. P7 alone needs more loading when a draft starts.
7. P18, P19, P24, P25, then the rest.

Ids for the builder: P1 to P25, where section A has P1 to P7 and P11 to P17, section B has P8 to
P10 and P21 to P23, and section C has P18 to P20, P24 and P25.

# What was not checked

- The public card page on screen. It needs public sharing turned on, which writes a row, and no
  room has it on. Read from code only. Both pictures were seen by the member route.
- The home page bar for a signed-out reader (the thin violet one), and the bars on `/rankings`
  (it sends a signed-in reader on), Manager Pulse, Trade Calculator, Draft Tracker and three
  guides. They are in the page code or its HTML and use the same part as the three seen: My
  Signal, On The Clock and superflex guide on a desktop, and Custom Rankings on a phone.
- The live room in the day edition, and at 375 px wide. The narrowest live look was 500 px.
- A room with a running clock, a room with two people, and a lineup chart with projections.
- The order panel, a long chat, and reports with something in them.
- Nothing was tried with a screen reader. Access notes are from code and from looking.
- The dev error badge on one results page was a dev server rebuild message, not a page fault.
