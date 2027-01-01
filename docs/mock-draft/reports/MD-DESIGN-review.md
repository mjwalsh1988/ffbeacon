# MD-DESIGN: review of the design specification

Reviewed `docs/mock-draft/design-spec.md` (section numbers below are the
spec's, "plan" numbers are the plan's). Component claims were checked by
reading the code. Nothing was rendered and no screen reader was run, so
findings marked (test) also need the MD-T092 pass.

Each finding: severity, section, what goes wrong, then the rule or text to use.

## A. High

A1. High. 12.2, 6.1. With "Wait" chosen, the owner picks for every empty team.
As written that is Room controls, Pick for, choose, confirm, for every pick:
11 of every 12 picks in a solo room. It defeats the owner's D1 answer.
Add to 12.2: "When out of time is Wait and an empty team is on the clock, the
owner is put in acting mode for that team at once. No dialog, and focus does
not move. The banner shows in the Draft view and the tray, and Draft buttons
work. It ends when the pick is made. Assertive: '{Team 4} is on the clock. You
pick for them. Pick 18.'" The reason line then reads "Picking for {Team 4}.
Choose anyone on this list." Cancel is not shown in this case.

A2. High. 13.3, 11.5. Chat default is wrong for a screen reader user, and the
report's claim that plan 12.5 names no default is wrong: its Default column says
chat is polite, "Jo: nice pick". From `lg` the chat rail counts as on screen, so
under "Only when chat is closed" the Draft view gives no speech and no toast. A
blind member never learns that a message came.
Replace: default "All messages". Define the middle choice: "Closed means the
Chat view is not the open view. Chat in the side column counts as closed for
speech." Delete the sentence beginning "Plan 12.5 lists All first".

A3. High. 13.1, 13.2. "An assertive message clears waiting pick messages"
removes the pick made just before the member's turn, the one they most need.
Replace the "Your turn" string: "You are on the clock. Pick 19. 1 minute. Last
pick: {Ashton Jeanty}, {running back}, to {Team 7}." Leave the last sentence out
when nothing has been picked, or when "Read picks aloud" is off.

A4. High. 7.1, 7.3. The tray is the last child after a table that can hold over
200 player buttons plus injury flags. A keyboard user tabs through all of them
to draft from the board, which is the purpose of the tray.
Add, as the first control in the Board heading row at every width:
"`button.ss-btn ss-btn-outline ss-btn-sm` 'Go to the draft tray'. It opens the
tray to half if it is closed and focuses its h3 (`tabIndex={-1}`)." In the tray
header add "Back to the board", which focuses the board's scroll box. In the
Draft view add "Go to your queue" beside the h3 "Available players" from `lg`.

A5. High. 4, 5, 0.7, 13.2. Screens that change because of someone else are not
covered, so focus falls to the page body with no speech. Add section 13.5:
- Someone takes the seat whose "Take this team" button has focus: focus the next
  "Take this team", else the h2 "Teams". Polite: "{Jo} took team 8."
- The draft starts: if focus was in the lobby, focus the h2 of the Draft view.
  Assertive: "The draft has started. You are team 6. Pick 1, {Team 1}." This
  event is missing from 13.2.
- The draft finishes: if the focused control is removed, focus the "See
  results" link in the band.
- The room is closed: focus the notice h1. Assertive: "{Michael} closed the
  room."
- The member's team is opened: assertive "The room owner opened your team. You
  are watching now." Focus as in the finish case, to the h2 of the view.
- An open dialog that no longer applies closes first, then the rules above run.
Change 0.7's "one exception" to "the exceptions in 0.8 and 13.5".

A6. High. 0.7, 6.4, 10.1, 12, 17. Dialogs stack (card, then Draft confirm; Room
controls, then a confirm). `components/slide-up-dialog.tsx` has no top-layer
check, so one Escape closes both dialogs. `components/bottom-sheet.tsx` already
has the check (its `onKey` walks up from the focused element for another
`aria-modal`).
Rule: "MD-T052 copies the top-layer check from bottom-sheet.tsx into
slide-up-dialog.tsx, with a test: Escape in a confirm over a dialog closes the
confirm only." Also: `ConfirmDialog` sets body overflow to an empty string on
close, which unlocks the page behind a dialog that is still open. It must save
and restore the earlier value as the other two do.

## B. Medium: accessibility

B1. 0.8. Two problems with the focus keeper text. Moving focus already makes the
screen reader say the new button ("Draft Joe Burrow"), so "You are now on Joe
Burrow" is read twice. It also drops who made the pick.
Replace: "Then speak the normal pick line. If pick announcements are off, speak
'{Name} was just drafted.' Do not name the row that took focus."

B2. 0.8, 6.4, 6.6. The keeper also fires when the member drafts or removes the
row, saying the wrong thing and fighting the focus rule in 6.4. Add: "The keeper
ignores a row the member removed by their own press. Own draft: focus the h3
'Available players'. Own Remove in the queue: focus the Remove button now at
that place, else the h3, polite '{Name} removed from your queue.'"
Add: "Focus that follows a dialog closing runs in `useEffect`, not
`useLayoutEffect`: the dialog's own cleanup gives focus back to the opener
first." Add: "A keeper inside a `hidden` view does nothing."

B3. 13.2. One pick can produce several lines. Add: "One line per pick, first
match wins: time ran out on you; you drafted; the owner's action line; the
normal pick line. 'You pick next.' is joined to the pick line, and is spoken
alone when 'Read picks aloud' is off or the pick is not near."

B4. 13.4. Shift and R is a single-letter shortcut, which WCAG 2.1.4 (level A)
requires a way to turn off. On The Clock has no such setting either.
Add to 13.3: radio group "Shift and R shortcut": "On" (default), "Off". Help:
"Reads the room aloud. The Read the room button always works." Hide "or press
Shift and R" when off.

B5. 12.1. "Never `disabled`" cannot be met by a native select or radio: with
`aria-disabled` they still change. While live, "Time per pick", "When time runs
out" and "Computer speed" would be such controls.
Replace: "While the draft is live these three are plain text rows ('Time per
pick: 1 minute') with the line 'Pause the draft to change these.' While paused
they are the select, tiles and select."

B6. 9. The bubble closes on scroll. Focusing a flag near the edge scrolls the
page, so the bubble closes as it opens (WCAG 1.4.13).
Replace "closed on scroll" with "moved with the flag on scroll and resize, and
closed only when the flag has left the screen or its scroll box".
Also, `useTooltipDismiss` treats a press outside `triggerRef` as a dismissal, and
a portal bubble is outside it. Add: "MD-T101 gives `useTooltipDismiss` an
optional second ref for a bubble in a portal." While the flag has focus, the
pointer leaving does not close the bubble.

B7. 3.3. "0:30" plus sr-only "30 seconds" is one figure in two text nodes, which
CLAUDE.md bans. Tiles: "No timer" "No rush", "30 seconds", "1 minute", "90
seconds", "2 minutes", "5 minutes". No sr-only words. Use the same words in the
Your room panel, 12.1 and 12.4.

B8. 6.4. A tier line is `th scope="colgroup"`, which claims to head columns.
Replace: "Each tier is its own `tbody`, whose first row is one `th
scope="rowgroup"` spanning the columns." Same for "Not on your board".

B9. 6.4 (test). The `th scope="row"` holds the photo, name, chip, team, age,
stats and a flag whose name is several sentences. Screen readers repeat a row
header when moving across cells, so each move could read all of it.
Add: "`abbr` on the th is the player's name. Below `xl` the stats line is in the
th. MD-T092 checks what NVDA and VoiceOver repeat. If the whole cell is
repeated, the th keeps only the photo and name button, and the chip, flag, team,
age and stats move to a second cell headed 'Details'."

B10. 6.4. "Queue" becomes "Queued" and also has `aria-pressed`, so it reads as
"Queued, pressed". Replace: "The word is always 'Queue'. Pressed adds
`bg-wash`, a check icon (aria-hidden) and `aria-pressed="true"`."

B11. 7.1. Sideways scrolling can put a focused button under the sticky Round
column (WCAG 2.4.11). Add `scroll-pl-20` to the board's scroll box. Also give the
"Round" head cell `th scope="col" sticky left-0 z-10 bg-ground`.

B12. 5.2, 7.3, 17. At 400 percent zoom the view is about 320 by 256 CSS px. The
band, bar and tray together can cover it. Add: "When the view is under 480 px
high (`@media (max-height: 479px)`) the band and the tray are not sticky,
`--md-band-h` and `--md-tray-h` are 0, and the tray starts collapsed." Add 400
percent to the checks in 17.

B13. 13.1. Outlet rules a builder needs, or messages are lost:
- "The outlet is chosen when a message is spoken, not when it is queued."
- "A new outlet gets its first text at least 150 ms after it mounts. A live
  region that appears already holding text is often silent."
- "When an outlet unmounts, unspoken messages go to the next outlet. A spoken
  message is never sent again."
- `aria-atomic` belongs on each of the two alternating nodes, four nodes in all.

B14. 13.1. 700 ms between messages is shorter than speech. Computer picks every
3 s take about 4 s each to say, so the batch rule never starts and speech falls
further behind. Replace: "Wait 700 ms plus 60 ms per character of the message
just spoken." Batch when more than two pick lines wait.

B15. 6.4, 13.1. The confirm dialog's outlet is put in `description`, which is
the dialog's `aria-describedby` target, so status text becomes part of the
description. Replace: "MD-T057 adds an optional `announcer` prop to
`ConfirmDialog`, drawn beside the description, not inside it." The refusal line
is spoken after the dialog has gone, through the next outlet.

B16. 3.5. Below `lg` only one step is drawn, so an error link can point to a
hidden field, and lineup errors sit in a closed `details`. Add: "A link opens
the field's step and any `details` around it, then focuses the field. For a
radio group, focus the checked radio, else the first."

B17. 8. "Summary: h3 content" can be read as putting the member name button in a
`summary`, which nests one control in another. Replace: "The summary holds the
seat number and team name only. The member name button, plan tag and pick count
are the first line of the body."

B18. 7.2. h3 round breaks cannot be children of `ol`. Replace: "Each round is an
h3 followed by its own `ol role="list"`."

B19. 6.5. My rankings and Staff rankings open a list, so for a member with
access `aria-pressed` misdescribes them. Replace: "These two rows are plain
buttons with sr-only ', choose a board'. The one in use shows `ss-tag` 'In use'
and the board's name." In `setup` mode the headings "Choose a board" and the
offer are h3, not h4 (they follow a step h2).

B20. 11.2. "More" needs `aria-expanded` and `aria-controls`. Escape closes the
panel and returns focus to it. After Report closes, focus returns to the item.
Drop `tabIndex={0}` from the chat `tabpanel`: the log inside is already a stop.

B21. 5.2. The pulsing square blinks for the whole draft. Reduced motion helps
only people who set it (WCAG 2.2.2). Replace: "Pulses for 4 seconds when the pick
changes, then stays still."

## C. Medium: fidelity to the plan

C1. 9, 21 item 7. "Listed this week" is dropped because no date is stored. That
is out of date: `InjuryInfo.startedOn` exists in `lib/mock-draft/types.ts`.
Replace: "When `startedOn` is within the last 7 days, the current status part
ends 'Listed this week.'" Example: "Hurt now. No pattern of missed games. Listed
as questionable, ankle. Listed this week."

C2. 9. The level 1 example breaks the order the section sets (level, reason,
status). Use the C1 example. Pass `injuryWords(status, 0, false)`: it takes three
arguments. It also has words for a suspension and for "Not on the active roster",
which are not injuries (plan 12.15). Add: "SUS, NA, DNR and COV never set a level
or read as 'Hurt now'. In the card they appear as the status only."

C3. 6.5. Plan 10.3 and 10.4 show the format, and the scope of an own board, on
every board. The spec names them only on a mismatch. Board line: "{Superflex}.
{All positions}. {240} players. Updated {December 28}.", with "By {MemberName}."
first for a staff board. Keep the mismatch tag as well.

C4. 7.3. The tray shows "TE1" with no year. Plan 12.13 asks for "QB3 in 2026"
there. Use "**TE1** in 2026".

C5. 13.2, 7, plan 12.14. "{Team 12} picks again" is wrong, and so is the plan's
claim that the highlight stays in the same column. Round 2 ends with team 1 and
round 3 starts with team 12. Team 12 picks twice in a row between rounds 1 and 2.
Text: "Round 3, third round reversal: {Team 12} picks first." The lead should
note the correction in plan 12.14.

C6. 3.3. 3RR help "so early picks are fairer" is unclear. Text: "Third round
reversal. Round 3 runs the same way as round 2, which helps teams that picked
late in round 1."

C7. Missing states. Add:
- Plan 8.4, a room that paused itself: band line "Paused because nobody was
  here."
- Plan 8.4, a team on autopick: `ss-tag ss-tag-dashed` "Autopick" on its board
  head and team heading.
- 12.3, after a fix: "The draft is still paused. Press Resume when you are
  ready."
- 6.5, plan 12.19, membership ended mid-draft: the board stays in use, and
  "Refresh from my board" opens the offer.
- 17, chat off: the bar's fourth cell reads "Log".

C8. 12.1. Plan 12.6 says "Pick for any team". The spec covers only the team on
the clock. That is the workable reading. Say so: "Only the team on the clock can
be picked for."

### Rulings on the departures

- One sticky clock, none in the rail: accept, with B12. A second clock would
  draw the same figure twice.
- Live regions inside each dialog, newest one speaks: accept, with B13 and B15.
  Without it, some screen readers go silent while a dialog is open. (test)
- Chat read only when closed, by default: reject. See A2.
- "Listed this week" left out: reject. See C1.
- Sticky tray in place of bottom padding: accept, with A4 and B12.
- Room bar replaces the site bar on a phone: accept. Two bars would not fit.
- Three flag shapes: accept.
- "Mock draft" as a button beside the league view links: accept. It leaves the
  page, so it is not one of the views.
- No end date for results: correct under plan 21.2. No "90 days" copy found.

## D. Medium: Signal Sheet and code facts

D1. 0.2. `MASTHEAD_TITLE_SIZE` is exported by
`components/app-shell/masthead-card.tsx`. Only `HERO_FIGURE` and
`SECONDARY_FIGURE` are in `components/league-blueprint/bits.tsx`.

D2. 16. "A `rules` list" names a class that is not in `app/globals.css`. Use
`ul role="list"` with `ss-row` items. It was the only missing class or token
found. Every `ss-`, `band`, `beacon-` and `otc-` class and color token the spec
names was looked up.

D3. 7.1. The reader's column head is `bg-violet text-on-violet`, but
`MemberName` sets `text-ink`, which is near black by day: about 3 to 1 on
violet. Use `ss-row-mine` on that `th`. It resets the ink, rule and focus tokens.

D4. 3.3. `hover:bg-wash` on every tile beats `bg-lamp`, so hovering the chosen
tile at night puts near black text on a dark fill. Put `hover:bg-wash` on tiles
that are not chosen only. Focus classes to use: `has-[:focus-visible]:outline
has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2
has-[:focus-visible]:outline-focus`.

D5. 6.5. In the pressed row (`bg-ink text-ground`) the help text must be
`text-ground` too. `text-ink-muted` fails there.

D6. 4. `ss-tag-violet` "You" on a violet `ss-row-mine` row has no visible edge.
Use `ss-tag-ink`.

D7. 7.1, 19. `otc-onclock-cell` is a lamp outline, faint on day paper, and
breaks the section 19 check. Add: "Exception: `otc-onclock-cell`. The words 'On
the clock' in the cell carry the meaning."

D8. 14. Required props are missing. `CopyTextButton` needs `ariaLabel`: "Copy the
draft results as text". `ShareStrip` needs `id`, `imageHref`, `imageAriaLabel`,
`imageLinkAriaLabel`, `pageHref`, `pageNoun` and `pageAriaLabel` checked against
`components/share-strip.tsx`, with copy for each.

D9. 16. A tool is registered in more places than listed.
`lib/site-layout/parse.test.ts` compares `TOOLS_NAV` with
`DEFAULT_SITE_LAYOUT.menu.toolOrder` and `TOOL_CATALOG`, and `TOOL_ICONS` in
`app/tools/page.tsx` is typed by tool address. MD-T062 must also update the
site layout default, `lib/tools-catalog.ts` and `app/tools/page.tsx`.

## E. Copy

E1. Medium. 0.5, 6.4. The row pattern joins null words to its suffix: "Did not
play in 2026 in 2026", "Not enough games yet beat rate". Add: "Null words replace
the whole phrase, suffix included. Beat rate in a row: 'Beat rate: not enough
games yet'."

E2. Low. 7.2, 11.4. "2.06 (18)" is never explained. Add help above both lists:
"2.06 is round 2, pick 6. The number in brackets counts from the first pick."

E3. Low. 6.6. Use "Move up" and "Move down" (plan 10.2), not "Up" and "Down".

E4. Low. 14. The share image carries "no other member's name", but the default
room name is "{name}'s mock draft". Draw "Mock draft" when the reader is not the
owner and the room name is still the default.

No non-ASCII characters and no zero shown for a missing value were found.

## F. Buildability

F1. High. 5.3 against 6.6. Draft and Chat stay mounted so a half-typed message
is kept, yet the chat panel is "mounted only here or in the Chat view, never
both". Both cannot hold. Replace: "Room state holds the unsent message, the
scroll place and the unread count. The Draft view stays mounted. The chat panel
is drawn in the rail when the Draft view is open from `lg`, and in the Chat view
when that is open."

F2. Medium. 6.1, 7.3. The Draft view stays mounted, so `md-draft-reason` exists
twice while the Board is open. Replace the fixed id with `useId`: one reason
line in each of the Draft view, tray, queue sheet and player card, and each
Draft button points to the one beside it.

F3. Medium. 3, 4, 0.6. Setup and lobby announce through `useRoomAnnouncer`, but
the provider belongs to the room shell. Add: "`setup-form.tsx` and `lobby.tsx`
each sit inside a `RoomAnnouncerProvider`. `/mock-draft/new` mounts its own."

F4. Medium. 20. Two tasks would create the same file:
- `room-announcer.tsx`: the table says MD-T057, the note says MD-T052. MD-T052
  owns the provider, outlets and queue. MD-T057 owns settings, wiring and Read
  the room.
- `draft/roster-panel.tsx` (MD-T056) is needed by MD-T054. Give it to MD-T054.
- `member-name-button.tsx` (MD-T068) and the card opener behind
  `PlayerNameButton` (MD-T066) are needed from MD-T051 on. MD-T052 creates a
  `room/card-host.tsx` with `openPlayer(entryId)` and `openMember(key)`. The two
  card tasks fill it in.
- `draft/order-control.tsx` is touched by MD-T054, T076, T081 and T083. Run them
  one after another.

F5. Medium. 20. Parts with no file or owner. Add:

| File | Task |
| --- | --- |
| `draft/use-available-list.ts` (list, filters, search; shared with the tray) | MD-T054 |
| `draft/draft-confirm.tsx` | MD-T054 |
| `draft/reason-line.tsx` (reason and refusal text) | MD-T054 |
| `draft/phone-sheets.tsx` (queue and lineup) | MD-T060 |
| `room/autopick-notice.tsx` | MD-T058 |
| `room/connection-line.tsx` | MD-T052 |
| `chat/use-chat-toasts.ts` (toasts and unread count) | MD-T072 |
| `app/mock-draft/new/page.tsx` | MD-T050 |
| `app/mock-draft/[code]/page.tsx` | MD-T052 |
| `app/mock-draft/[code]/results/page.tsx` | MD-T059 |

F6. Medium. 18.1, 18.2, 20. The roles screens already exist in the working tree:
`app/admin/system/roles/roles-list.tsx`, `role-form.tsx`, and
`app/admin/system/accounts/member-roles.tsx`. The spec's
`member-roles-form.tsx` would be a second copy. Correct the path and mark both
rows as built.

F7. Medium. 21, 1. The data gap list is out of date against
`lib/mock-draft/types.ts`. Closed: item 1 (`Seat.badge` is `MemberBadge`), item 3
(`changed`), item 6 (`adpAsOf`), item 7 (`startedOn`), and names saved with
picks (`SavedPlayer`). Still open: a watcher key (item 2, also missing from the
`chat` event), the count of projected weeks (item 4), and the player slug (item
5; look it up from `playerId` when results load). `MemberName` should import
`MemberBadge` and `BadgeStyle` from `lib/permissions/badge-styles.ts`, not
declare them again.

F8. Low. 3.3. The "Advanced order" `details` must sit inside the Draft order
`fieldset` and be open whenever Linear is chosen.

F9. Low. 2. `onOpen` is in the toast's API but no control uses it. Remove it, or
add an "Open chat" button before Dismiss.

F10. Low. 10.1. The sticky action row can cover a focused control, because the
page's scroll padding does not reach a dialog's own scroll box. Add
`scroll-mb-24` to the controls above it.
