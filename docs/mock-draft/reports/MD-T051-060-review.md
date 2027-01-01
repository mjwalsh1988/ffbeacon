# MD-T051 lobby and MD-T060 phone layout: review findings

Paths are under components/mock-draft/ unless they start with another folder.
1 high, 11 medium, 12 low. Nothing was run in a browser or with a screen reader.

## High

### H1. Focus is lost when someone's action removes any control other than Take, Leave or Move

- Where: lobby/lobby.tsx 179-191 and 336-341, lobby/seat-row.tsx 111-193.
- Wrong: focus is only remembered for controls that carry `data-control`. The
  plan select, the member name button, the team name input and its Save button
  have none. Focusing one of them sets `focused.current` to null, so the
  recovery effect does nothing.
- Cases:
  - The owner is on "Plan for team 4". Someone takes team 4. The select goes
    and focus falls to the page body. This is the owner's normal use of a lobby
    while people join.
  - A reader is on the name button "Jo". Jo leaves. Same result.
  - A member is typing a team name. The owner moves that team by hand. Rows are
    keyed by seat number, so the input unmounts. Focus and the typed text are
    both lost.
- Fix:
  - Put `data-seat` and `data-control` on all four ("plan", "name",
    "team-name", "save-name"). `PlanSelect` and `MemberNameButton` do not take
    these, so either add pass-through props or wrap each in a span that carries
    them and read them with `element.closest("[data-control]")`.
  - In the recovery effect: for "team-name", "save-name" and "leave", when
    `mySeat` is not null, focus the same control in row `mySeat`. For "plan",
    focus the next plan select, else the h2 "Teams". For "name", focus the h2.
  - Keep the unsaved team name in `Lobby`, not in `SeatRow`, so a move keeps it.
  - Tests: one for each of the three cases above.

## Medium

### M1. "Take this team" is offered to someone who already has a team, and always fails

- Where: lobby/seat-row.tsx 147-160.
- Wrong: with a team, a reader still gets the button on every open row.
  `mock_draft_claim_seat` (migration 0468) answers `already_seated` in the lobby
  too, so every press gives "You already have a team in this room."
- Fix: pass `canTake={mySeat === null}` and draw the button only then. Above the
  list, when `mySeat` is not null and a team is open, add the help line "To
  switch teams, leave yours first." Spec 4 asks for an outline button here and
  needs the same correction.

### M2. A name made only of hidden characters is refused with no reason

- Where: lobby/name-dialog.tsx 43 and lobby/lobby.tsx 252.
- Wrong: the server cleans a name with `cleanPublicName`. The dialog only trims.
  A name of hidden or blank filler characters passes the dialog, the server
  answers `name_needed`, and `claim` sets `error: null`. The dialog stays open
  with no words and nothing is spoken.
- Fix: in the dialog use `const typed = cleanPublicName(name)` from
  `lib/public-name.ts` (it has no server-only import). In `claim`, for
  "name_needed" use `error: displayName === undefined ? null : NAME_MISSING`.
  The blocked word check can only run on the server, and its refusal is shown.
  Test both.

### M3. A refused team name is not shown at its field

- Where: lobby/lobby.tsx 302-307 and 401, lobby/seat-row.tsx 173-193.
- Wrong: "That name cannot be used. Try another." is printed above the whole
  team list. The input gets no `aria-invalid` and no `aria-describedby`, and the
  text does not say which name.
- Fix: keep a separate `nameProblem`, pass it to the reader's row, draw it under
  the input with an id, and set `aria-invalid` and `aria-describedby`. Focus the
  input. Clear it on change. Still speak it once.

### M4. A failed start is shown far from the start button

- Where: lobby/lobby.tsx 309-314, 401 and 449-464.
- Wrong: `run(props.onStart)` puts the refusal above the team list. The button is
  in a bar stuck to the bottom of the screen, so a sighted or zoomed owner
  usually sees the button go back to "Start the draft" with no reason.
- Fix: keep `startProblem` apart from `problem` and draw it inside the start bar.
  Speak it once, as now.

### M5. The owner cannot open a team, hand over the room or close it from the lobby

- Where: lobby/lobby.tsx (missing). `OwnerControls` belongs to the room header,
  which the lobby does not draw.
- Wrong: the server allows all three in the lobby (`openSeat`, `handOverRoom`,
  `closeRoom`). With no control:
  - `too_many_people` tells the owner to "Open a team first", which they cannot
    do.
  - The open rooms limit says "Close one to start another", and a lobby has no
    way to close.
  - A stranger who takes a team can only be waited out.
- Fix: owner only, each behind a `ConfirmDialog` with `focusCancel` and an
  `AnnouncerOutlet`:
  - In every taken row except their own: "Open this seat" and "Make room owner"
    (sr-only ", {name}"), outline small, calling
    `onOpenSeat(seat, displayName)` and `onHandOver(seat, displayName)`.
  - Under Room settings: "Close the room" (flare), calling `onCloseRoom()`.
  - Reuse the words and confirm text already in owner/owner-controls.tsx.
  - After opening a seat, focus that row's Plan select. After handing over, focus
    the h2 "Teams".
  Spec 4 is silent here, so the lead should add it.

### M6. Hand-order moves can be announced as people joining and leaving

- Where: lobby/lobby.tsx 105-127 and 170-176, and the shell (MD-T052).
- Wrong: `mock_draft_order_seats` sends one "edit" seat event per changed seat. A
  swap is two events. Applied one at a time, there is a moment when Sam is in
  teams 1 and 2 and Jo is in none. `seatChangeLines` then says "Sam took team 1.
  Jo left team 1.", and after the second event "Jo took team 2. Sam left team
  2." All four are false.
- Fix, in the shell: while the room is in the lobby, a seat event with action
  "edit" must not be applied. Read the state again once, after a short wait that
  joins events that arrive together. The event has no key that says which seat
  is the reader's, so `mySeat` needs that read anyway. Add a shell test with the
  two events of one swap.

### M7. A member whose team number changes is not told

- Where: lobby/lobby.tsx 105-127.
- Wrong: with hand order a changed number is silent, for others and for the
  reader. When the owner lowers the team count, `mock_draft_edit_lobby` moves
  people to open teams. With random order that is read as "Jo took team 3",
  which Jo did not do.
- Fix: a person found in both lists under a new number is always "{Jo} is now
  team 3.", in both order modes. When `mySeat` goes from one number to another
  and the reader did not press Move, say "You are now team 3." Do not repeat the
  line to the owner who pressed Move.

### M8. A claim can stay pending, which turns off focus recovery

- Where: lobby/lobby.tsx 159-167 and 181.
- Wrong: a claim counts as done only when `mySeat === want.seat`. If the owner
  moves the team before the reader's state read, `mySeat` is another number.
  `pending` never clears: "You have team" is never said, recovery is off for the
  rest of the lobby, and a later move back to that number pulls focus to Leave.
- Fix: a take is done when `mySeat !== null`. Use `mySeat` for both the focus
  target and the spoken number.

### M9. White text on a light fill in the reader's own row, day edition

- Where: lobby/seat-row.tsx 47-48, used in the `ss-row-mine` row.
- Wrong: `.ss-btn-outline:hover` fills with `--c-wash`. `.ss-row-mine` sets the
  ink to white but leaves the wash alone, which is #E0E1DC by day. "Leave team",
  "Save" and the Move buttons become white on near white, about 1.3 to 1. On a
  phone the hover look stays after a tap.
- Fix: in the reader's own row add `hover:!bg-transparent hover:underline` to
  these buttons. Setting `--c-wash` on `.ss-row-mine` would fix every page, but
  it changes shared CSS and needs its own check.

### M10. The tab bar swap is not made, so two bars stack

- Where: components/app-shell/sidebar-state.tsx and components/mobile-tab-bar.tsx.
- Fix: see "Tab bar swap" below. Do not release the shell before it is in.

### M11. The lobby has no working "Change settings"

- Where: setup/setup-form.tsx.
- Wrong: `renderSettings` has nothing to draw, so the button is never shown,
  though spec 4 requires it and the server call and route exist.
- Fix: see "SetupForm edit mode" below.

## Low

- L1. room-announcer use in lobby/lobby.tsx 309-314: starting builds the player
  pool and can take several seconds, with only a changed button label. Say
  polite "Starting the draft." when the request goes out, as setup says
  "Creating the room."
- L2. lobby/lobby.tsx 471: if the last open team is taken while the start
  confirm is open, it reads "0 teams are open. The computer will draft them."
  When `openSeats.length === 0`, use the description "Every team is taken."
- L3. lobby/lobby.tsx 495 and 252-259: closing the name dialog while the claim
  is being sent lets a refusal open it again and pull focus in. When
  `displayName` was given, set the error only if the dialog is still open, else
  `fail(...)`.
- L4. lobby/name-dialog.tsx 31: `missing` survives a close, so the dialog can
  open again already showing "Enter a name." Set it to false in an effect on
  `seat`.
- L5. lobby/lobby.tsx 159-167: after a claim or leave, focus moves even if the
  reader has gone to another control while waiting. Move it only when focus is
  on the page body or on the pressed button, as `move` already does.
- L6. lobby/lobby.tsx 40: `rookieClassYear: number`, but the server value is null
  when rookie picks are off (`classYearFor`). Type it `number | null`.
- L7. lobby/lobby.tsx 63-89: the settings list leaves out the starting lineup,
  the team order and the computer speed, so a person who opened the link cannot
  learn the lineup before the draft. Add "Lineup" (`lineupText` from
  setup/setup-form.tsx), "Team order" ("Random" or "By hand") and, with autopick
  on, "Computer speed". Spec 3.4 has the same gap.
- L8. draft/phone-sheets.tsx 50 and 65: `open` is kept while the component
  returns null. A member who loses their team with the queue sheet open and then
  takes another gets the sheet opened by itself. Reset `open` in an effect when
  there is no team, or the reader is watching or finished.
- L9. room/room-tab-bar.tsx: when the draft starts while focus is on the site
  bar, the swap removes that control and focus falls to the page body. The shell
  should include this in its 13.5 rule: after the swap, if focus is on the body,
  focus the h2 of the Draft view.
- L10. room/room-tab-bar.test.tsx: nothing tests `--tab-bar-h` being set and
  cleared, or a view added to `ROOM_VIEWS` without a label. Add the first.
- L11. draft/phone-sheets.test.tsx: Escape is tested with one layer only. Add:
  sheet open, confirm open over it, Escape closes the confirm and leaves the
  sheet.
- L12. lobby/lobby.test.tsx: no test that another person joining leaves focus
  alone while the focused control is still there. Add it.

## Views on a phone

Every desktop view has a link in the bar: Draft, Board, Teams, and Chat (the
desktop "Chat and log", "Log" with chat off). None is unreachable. The desktop
side column is reached by the Queue and Lineup buttons and the Chat view. Home,
Rankings, Tools and Leagues leave the bar inside a room and are in the Menu
drawer.

## Tab bar swap: the exact change

components/app-shell/sidebar-state.tsx

- Add to `MobileNavState`:
  `tabsReplaced: boolean;` and `setTabsReplaced: (next: boolean) => void;`
- In the provider: `const [tabsReplaced, setTabsReplaced] = useState(false);`
  Add both to the memo value and `tabsReplaced` to its dependency list.

components/mobile-tab-bar.tsx

- Rename the present `MobileTabBar` function to `SiteTabBar`, not exported, with
  no other change. Move its props type to `type MobileTabBarProps`.
- Add:

```tsx
/** The site bar, except in a mock draft room that draws its own. */
export function MobileTabBar(props: MobileTabBarProps) {
  const { tabsReplaced } = useMobileNav();
  const inRoom = (usePathname() ?? "/").startsWith("/mock-draft/");
  return tabsReplaced && inRoom ? null : <SiteTabBar {...props} />;
}
```

Why it cannot affect another page: the default is false, only the room shell
sets it, and the path test holds even if a cleanup is missed. The hook must be
in the wrapper, so the inner bar unmounts and its effect clears `--tab-bar-h`.
The Suspense fallback in app/layout.tsx uses the same wrapper, so it is covered.
Three existing test files mock `useMobileNav` without the new field, which reads
as undefined, so they pass unchanged.

In the shell (MD-T052), where `inRoom` is status live, paused or complete:

```tsx
useEffect(() => {
  setTabsReplaced(inRoom);
  return () => setTabsReplaced(false);
}, [inRoom, setTabsReplaced]);
// drawn as: {inRoom && tabsReplaced && <RoomTabBar ... />}
```

Tests to add in components/mobile-tab-bar.test.tsx, with `tabsReplaced` added to
the mocked state and reset in a top-level `beforeEach`:

- Replaced on "/mock-draft/ABC": the markup is "".
- Replaced on "/", "/rankings", "/leagues/123" and "/tools/mock-draft": the same
  markup as with it off.
- Not replaced on "/mock-draft/ABC": the four site tabs and Menu.

And one shell test with the real provider: exactly one of "Main tabs" and "Room
views" is on the page before the start, during the draft and after unmount.

## SetupForm edit mode: what it needs

The server side is done: `editLobby` and POST /api/mock-draft/[code]/settings.
It works only after migration 0472 is applied.

Props, as a union on `mode`. "create" keeps today's props. "edit" takes:

- `kindSlug`, `cpuProfile`, `formats`, `memberName`, `rookieClassYear`, as today.
- `current: RoomSettings`.
- `peopleCount: number`, the teams a person has.
- `onSave(changes: Partial<Omit<RoomSettings, "draftKind">>)`, resolving to
  `{ ok: true }` or `{ ok: false, message, errors? }`. A `RoomRefusal` fits.
- `onSaved()`, which the lobby uses to close the dialog.

Starting values: everything from `current`, with `nameEdited` true. Set `edited`
to `current.lineup` only when it differs from the kind's default lineup for the
current format, so a change from 1QB to superflex still gives a superflex spot.

What locks once a team is taken: nothing, except how low Teams can go.

- Draft type is fixed at all times. The server ignores a change and the form
  shows no control for it.
- Teams cannot go below `peopleCount` (`too_many_people`). Check it in the form
  and put the error on the Teams field: "{11} people have a team. Keep at least
  that many teams, or open a seat first." The last part needs M5.
- When Teams goes down and people are seated, help: "People in the teams you
  remove move to an open team."
- Everything else can change until the draft starts, then the server answers
  `room_live`.

Hide in edit mode: "Your list order" (a member's own setting, not the room's),
the league prefill line, and "You get a link to share on the next screen."

Copy:

- Button "Save settings", busy "Saving". Help under it: "Everyone in the room
  sees the change."
- Sending, polite: "Saving the settings." Saved, polite: "Room settings saved."
- Error heading: "Fix {n} thing(s) before you save".
- No message: "The settings did not change. Try again."
- No answer: "We could not tell if the settings were saved. Check the room
  settings and try again."
- Nothing changed: send nothing, polite "Nothing has changed." Treat a server
  `unchanged` the same way.

Layout: the dialog panel is at most 576 px wide, but the form uses `lg:` classes
that read the screen width. In edit mode drop the two-column grid, show one step
at a time at every width, keep Back and Next at every width, and draw "Save
settings" on every step in place of `RoomSummary`, so changing the clock does
not mean walking five steps. Step headings become h3 under the dialog's h2.

Do not call `router.push` in edit mode.

## Moving a team between seats

The server has it. Keep the control. `orderSeats(caller, code, from)` in
lib/mock-draft/server/seats.ts, through POST /api/mock-draft/[code]/seat/order
with body `{ from }`, does it in the lobby for the owner. Team i becomes the one
that was in seat `from[i]`, counting from 1, and names, badges and plans move
with it.

The shape differs from `onMoveSeat(seat, to)`, so the shell needs one small pure
helper with a test:

```ts
const from = Array.from({ length: teams }, (_, i) => i + 1);
from[seat - 1] = to;
from[to - 1] = seat;
```

With 3 teams, moving team 1 to 2 gives [2, 1, 3]. Each press is one of the 60
actions a member has per minute, which is enough. Read M6 before wiring it.

## Helper edits

board/round-arrow.tsx and owner/fix-pick-dialog.tsx: no finding. The helpers give
the words and pick numbers their tests expect. These folders are untracked in
git, so there was no earlier version to compare line by line.

## Checks

- npx tsc --noEmit -p . : no errors.
- npx eslint --max-warnings 0 on the listed files: clean.
- npx vitest run on lobby, room-tab-bar, phone-sheets, board and owner: 12
  files, 129 tests passed.
- Unverified: browser, screen reader, 360 px, zoom, safe area. M6 was worked out
  from the SQL and the code, since the shell does not exist yet.
