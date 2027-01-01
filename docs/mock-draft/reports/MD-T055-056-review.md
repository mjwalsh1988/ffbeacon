# MD-T055 and MD-T056 review

Paths are under components/mock-draft/ unless they say otherwise. Layout and
focus findings come from reading the code and the CSS. Nothing was viewed in a
browser or with a screen reader.

Checks: npx tsc --noEmit -p . clean. npx eslint on board/, teams/ and the
roster panel clean. npx vitest run on board/, teams/ and the roster panel test:
63 passed (this includes the tray and round arrow tests in the same folder).

## High

### H1. The board's scroll box is not positioned, which breaks two things

board/board-table.tsx line 98.

a. The page can scroll sideways. `sr-only` text is position absolute. With no
   positioned ancestor inside the scroll box, it is not clipped by the box and
   it widens the page. Affected: "Computer plan: " in each computer team's
   column head (plan-tag.tsx line 22), " pick 18" in each Edit button. Case: 12
   teams at 360 px, team 12 is a computer. Its hidden text sits about 1,700 px
   to the right, so the whole page scrolls sideways. Spec section 17 forbids
   that, and globals.css has no overflow clip to catch it.
b. The scroll to the column on the clock is off (line 81). `.otc-onclock-cell`
   is position relative, so that cell's offsetParent is not the table. It is the
   next positioned ancestor outside the box, or the body. offsetLeft then
   includes the distance from there to the box. The further the box is from the
   page's left edge, the further the column lands to the left of center, and it
   can end up under the sticky Round column.

Fix: add `relative` to the box's className. One word fixes both. Test: the
region's class contains "relative". Check a. in a browser at 360 px by comparing
document.documentElement.scrollWidth with clientWidth.

### H2. Focus is invisible on a cell or row that is on the clock

board/board-table.tsx, board-cell.tsx line 86, board-list.tsx line 80, with
app/globals.css line 1305.

`.otc-onclock-cell` sets `outline` outside any layer and after the base
`:focus-visible` rule, at the same specificity, so it always wins. Case: focus is
on the player at pick 18 and the owner removes pick 18. use-kept-focus moves
focus to that td, which is now the cell on the clock. It looks the same focused
or not (WCAG 2.4.7).

A second case on the same elements: `.ss-row-mine` turns the focus color lamp
yellow, but the outline is drawn 2 px outside the cell. On the day edition that
is yellow on paper, about 1.1 to 1, so focus on your own made cell or list row
cannot be seen either. The same applies to neighboring cells painting over it.

Fix: give the td and both kinds of li (board list and roster rows) these
classes, so the ring is drawn inside the element's own fill:
`focus-visible:outline focus-visible:outline-3 focus-visible:-outline-offset-4
focus-visible:outline-focus`. For the cell on the clock add this beside the
rule at line 1305:
`.otc-onclock-cell:focus-visible { outline: 7px solid rgb(var(--c-focus)); outline-offset: -7px; }`
The width has to change as well as the color, because at night the focus color
is lamp, the same as the resting outline. globals.css is outside this task's
files, so the lead has to give the fixer that file.

## Medium

### M1. Teams view: focus can be lost on a phone, or jump to another team

board/use-kept-focus.ts lines 46 to 57, teams/teams-view.tsx line 45.

The keeper looks for the nearest earlier pick number in the whole view. In the
Teams view the neighboring numbers belong to other teams. Case, below md, only
the reader's team open: focus is on their pick 18 and the owner removes it. The
keeper picks pick 17, which is inside a closed `details`. focus() does nothing
there, `held` was already cleared, and focus stays on the page body. On a wide
screen focus lands on a player in someone else's team with nothing said about
why.

Fix: keep the search inside one team and check that focus arrived.
- Put `data-keep-group={seat.seat}` on each team's section. On focusin, also
  store the closest group value.
- In the effect, search only inside `[data-keep-group="{value}"]` when a value
  is held.
- When that team has no earlier pick, focus the team's own heading or summary
  (mark it `data-keep-home`; the h3 needs tabIndex -1 when it is not in a
  summary), then fallbackRef.
- After target.focus(), if document.activeElement is not target, call
  fallbackRef.current?.focus().
Tests: two teams, a pick removed from one, focus stays in that team; and a
narrow layout with the other team closed.

### M2. The keeper can pull focus back after the reader has clicked away

board/use-kept-focus.ts lines 21 to 45.

`held` is cleared only by a focusin somewhere else. Clicking plain text or empty
page moves focus to the body and fires no focusin. Case: press a name on the
board, close the card, click on blank space lower down, scroll away. Another
person's change then redraws that cell. activeElement is the body, so the
keeper focuses the old cell and the page scrolls back to it. Spec 0.7 says focus
never moves because of another person's action, except to replace a control that
had focus.

Fix: in the same effect add a document `pointerdown` listener that sets
`held.current = null` when the target is outside containerRef and not inside an
`aria-modal` element, and remove it in the cleanup. A press inside the container
but not on a control should clear it as well when it is not in a `[data-keep]`
element. Test: focus a name, pointerdown outside, body active, change the pick,
focus stays on the body.

### M3. Up to 480 or more tab stops, and no arrow keys

board/board-cell.tsx lines 45, 46 and 66.

Every made cell has a name button, some have an injury flag, and the owner gets
an Edit button in each while paused. A 12 by 20 room ends with 240 names, a 16
by 30 room with 480, before flags and Edit. "Go to the draft tray" is a way past
the board, so this is not a WCAG 2.4.1 failure, but a keyboard user needs about
170 presses to reach round 15. The spec asks for a button per name and gives no
rule for this.

Fix: one roving stop, with the table left as a native table. Do not use
role="grid": it would take over the screen reader's own table keys.
- BoardTable keeps `activePick` (starts at latestPickNo, else the highest made
  pick). BoardCell gets `tabbable: boolean`, added to its memo comparison.
- Controls in the active cell have the normal tabIndex, all others -1.
  PlayerNameButton and InjuryFlag need an optional `tabIndex` prop
  (player-parts.tsx and injury-flag.tsx, additive).
- On focusin inside a `[data-keep]` cell, set activePick to it.
- On keydown from a control in a cell, arrow keys move to the first control of
  the next made cell in that row or column, Home and End to the first and last
  made cell of the row. preventDefault only when a target was found.
- If the active pick is removed, fall back to the nearest earlier made pick.
- Say it once: add "Arrow keys move between picks." to the caption when there
  is a card host or onEditPick.
Screen reader browse mode is not affected: buttons with tabIndex -1 can still be
read and pressed.

The list has the same count doubled, because every row also has a drafter
button. There, draw the drafter as plain `MemberName`; the member card is still
opened from the board's column head, the Teams view and the room. That halves
the stops and removes up to 20 buttons with the same name.

### M4. The reader's own team in the Teams view is marked by color alone on screen

teams/teams-view.tsx line 83. ", your team" is sr-only, so a sighted reader sees
only the violet fill. Forced colors removes the fill, and then nothing marks it.

Fix: replace the sr-only span with visible text, as the board does:
`{" "}<span className="text-sm font-bold">(You)</span>`. Update the two heading
expectations in teams-view.test.tsx.

### M5. The list leaves out facts the board shows

board/board-list.tsx lines 50 to 57 and 130 to 132. On the board a team shows
"Computer", its plan and "Autopick", and the reader sees "Your next pick". The
list has none of these. A computer team's row reads "Team 3", the same as a
person with no display name. Below lg the list is the layout that fits the
screen, so the facts should be there too.

Fix: for a computer team add "Computer" after the name, and add the Autopick tag
to the row that is on the clock. After "{n} picks to go." add "Your next pick is
{2.05} ({17})." from the same nextPickNoForSeat call the table uses (move that
call into board-helpers.ts and use it in both). The plan can stay out of the
list; the Teams view shows it at every width.

### M6. Nothing here can draw the player links the results page needs

board/board-table.tsx BoardProps, draft/roster-panel.tsx, teams/teams-view.tsx.
Spec section 14 says player names on results are links to /players/[slug] when
the slug is known, using the `href` prop of PlayerNameButton. None of these
components takes one, so on results every name on the board, in the list and in
the rosters is plain text.

Fix: add `playerHref?: (playerId: string) => string | null` to BoardProps,
RosterPanelProps and TeamsViewProps, and pass
`href={playerHref?.(pick.playerId) ?? undefined}`. In BoardCell pass the
finished string, not the function, and add it to the memo comparison. Photos on
results have the same gap: they need a sleeperId, which SavedPlayer lacks
(section 21, item 3). The results page can pass `entries` built from its own
lookup, so no prop is needed for those.

## Low

### L1. Second copies of shared words and numbers

The seat and direction math has no second copy: the table calls
pickNoForSeat with draftShapeFor, and the list calls seatForRoomPick and
roundDirection. These are copied:
- board-list.tsx line 77 works out "2.06" by hand. Use `pickLabel(pickNo,
  teams)` from lib/mock-draft/order.ts. owner/fix-pick-dialog.tsx already has
  `shortPickNumber` built on it; move that function to order.ts and call it from
  both.
- board-list.tsx lines 15 to 19 repeat the direction words of
  board/round-arrow.tsx lines 11 to 15. Export `roundDirectionWords(round,
  order)` from order.ts and use it in both.
- board-list.tsx line 63 repeats the 3RR sentence in boardHelp
  (board-table.tsx line 34). Export one constant.
- board-cell.tsx line 50 builds "2027 1.01" by hand. rookiePickLabel in
  lib/mock-draft/rookie-picks.ts does it.
- teams-view.tsx line 91 and roster-panel.tsx line 65 both count filled spots.
  Use `roster.starters.length - roster.openStarterCount`.

### L2. The owner's Edit button loses focus when a pick is changed

board-cell.tsx lines 35 and 65. The Edit button is inside the div keyed by
entryId, so a changed player redraws it. The dialog then cannot give focus back
to it and focus goes to the td. In the list the button is outside the keyed span
and survives. Fix: move the Edit button out of the keyed div, inside the td.

### L3. "Computer" is said twice in every column head

board-table.tsx lines 127 and 130. The head reads "Team 3 Computer Computer
plan: Rebuild". Many screen readers repeat the column head on each move across,
so it is heard often. teams-view.tsx lines 102 and 104 do the same. Fix: when a
plan is shown, leave out the word "Computer" for screen readers by giving PlanTag
an optional `prefix` prop and passing "plan: " here, so it reads "Computer plan:
Rebuild" once. Update the head expectation in board-view.test.tsx.

### L4. The caption scrolls out of view

board-table.tsx line 101. The caption is as wide as the table and inside the
scroll box, so once the box has scrolled to column 8 the help and the 3RR
sentence are off screen to the left. Fix: wrap the text in
`<span className="sticky left-0 inline-block max-w-[min(100%,20rem)]">`, or a
max width that fits the box.

### L5. A flex or superflex starter does not show a position

roster-panel.tsx line 104. "SF, Player 9, BUF" does not say whether that is a
quarterback or a receiver, and the bench does show it. Fix: add
`<EntryTag entry={pick} />` after the name when the slot is FLEX or SUPER_FLEX.

### L6. A long team name can widen the Teams heading

teams-view.tsx lines 74 and 82. The h3 is a flex child with no min-w-0, and the
name has no break rule, so a long name with no spaces overflows at 360 px. Fix:
`min-w-0` on the h3, `min-w-0 break-words` on the name.

### L7. Missing tests

- 3RR and linear pick numbers in the cells. The tests check only the row head
  words. Add a 12 team case that compares every cell's data-keep with
  seatForRoomPick for each of the three orders and rounds 1 to 5.
- Rookie numbers after a change: two rookie picks with seq out of pick order.
- A keyboard focus case for H2 and the cases named in M1 and M2.

## Rulings asked for

- h3 inside summary: keep it. HTML allows a heading in a summary, and the site
  already does this in components/faq-accordion.tsx for the same reason. Heading
  order is right: h2 "Teams", h3 team, h4 groups; h2 "Draft board", h3 rounds.
  Safari with VoiceOver may drop the heading from heading navigation. The name
  and the open or closed state are still read, so this does not block release.
  If the phone check shows it dropped, use h3 containing a button with
  aria-expanded and aria-controls in place of details.
- Reading order: the DOM keeps seats 1 to N in every round, so column heads stay
  right in a reversed round, and only the pick number runs backward. The
  direction is in the row head once per round.
- Injury flag at 28 px in rows follows spec section 9 and passes the 24 px
  minimum of WCAG 2.5.8. It is under the 44 px in CLAUDE.md. That is an existing
  design decision outside this task.

## The bug in player-parts.tsx: confirmed

player-parts.tsx line 91 tests `"round" in entry`. A saved RoomPick has `round`
(the draft round) and no `slot`. I ran that expression on a saved rookie pick:
the "round" test gives "2027 Rookie Pick 1.undefined" and the "slot" test gives
"2027 Rookie Pick 1.01". The number before the dot is the draft round, so a pick
taken in round 7 would read "7.undefined". Severity: medium. No screen shows it
today, because the board, the list and the roster panel avoid it. The next
caller will hit it.

Fix, line 91:

    const name =
      "slot" in entry ? rookiePickName(entry) : `${entry.classYear} Rookie Pick ${number ?? ""}`.trim();

Line 21 can be shortened to `"slot" in entry` too. `number` must be passed for
any saved pick.

Test for player-parts.test.tsx (import `taken` from ./draft/md-t054-fixtures):

    it("numbers a saved rookie pick from its caller, never from its draft round", async () => {
      await mount(<PlayerNameButton entry={taken(rookiePick(1), 31, 3)} number="1.04" />);
      expect(text()).toContain("2027 Rookie Pick 1.04");
      expect(text()).not.toContain("undefined");
    });

Callers of PlayerNameButton:
- Pass a pool entry, correct today: draft/available-table.tsx line 248,
  draft/queue-panel.tsx line 147, draft/spotlight-card.tsx line 98,
  board/draft-tray.tsx lines 472 and 549.
- Pass a saved pick, players only: board/board-cell.tsx line 45,
  board/board-list.tsx line 93, draft/roster-panel.tsx line 78.
- After the fix, board-list.tsx lines 92 to 99 and roster-panel.tsx lines 136 to
  139 should drop their own copy and use
  `<PlayerNameButton entry={pick} number={rookie} />`, along with the comments
  that explain the workaround. board-cell.tsx keeps its own two lines, because
  the spec words them differently.
- Not built yet, must pass `number` from numberRookiePicks: results (MD-T059)
  and the log (MD-T071).
- Not affected: owner/fix-pick-dialog.tsx and the spoken lines use pickedName in
  lib/mock-draft/announce-lines.ts. member-card.tsx and player-card.tsx do not
  use PlayerNameButton.
