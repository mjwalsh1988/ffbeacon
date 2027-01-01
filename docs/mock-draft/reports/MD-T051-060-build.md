# MD-T051 lobby and MD-T060 phone layout: build report

## Files

Created, under components/mock-draft/:

- lobby/lobby.tsx, lobby/seat-row.tsx, lobby/name-dialog.tsx
- room/room-tab-bar.tsx
- draft/phone-sheets.tsx
- a .test.tsx beside each of the five

Changed (the two allowed edits): board/round-arrow.tsx and
owner/fix-pick-dialog.tsx now use the helpers in board/board-helpers.ts.
fix-pick-dialog.tsx still re-exports shortPickNumber, because its test imports
it from there.

## Checks

- npx tsc --noEmit -p . : no errors.
- npx eslint on the files above: clean.
- npx vitest run on lobby, room-tab-bar, phone-sheets, board and owner:
  12 files, 129 tests passed.
- Unverified: nothing was run in a browser or with a screen reader. The sticky
  start bar, the scroll padding, safe area, 360 px and zoom need that pass.
  The tests use the fake DOM, which does not drop focus by itself.

## Not done: MD-T060 is not complete

Design spec 17 and 20.2 also give MD-T060 the tab bar swap in
components/app-shell/sidebar-state.tsx and components/mobile-tab-bar.tsx. The
brief allowed no other edits to existing files, so it was not made. Until it
is, drawing RoomTabBar stacks two bars. To do:

- sidebar-state.tsx: add tabsReplaced and setTabsReplaced.
- mobile-tab-bar.tsx: MobileTabBar becomes a wrapper that returns null while
  tabsReplaced is true (the inner bar unmounts, which clears --tab-bar-h).
- Test: tab bar swap (spec 19).

## For the room shell (MD-T052)

RoomTabBar (LobbyProps and notices keep the site bar):

- view, pathname, search, chatOn, unreadChat, onSelectView as ViewLinksProps.
- menuOpen, onOpenMenu, menuButtonRef: pass mobileOpen,
  () => setMobileOpen(true) and menuTriggerRef from useMobileNav().
- Set tabsReplaced on mount, clear it on unmount, and draw RoomTabBar only
  while it is true, so the old bar's cleanup of --tab-bar-h runs first.
- It portals to the end of document.body with its own spacer.

PhoneSheets goes in DraftView's phoneButtons slot. Props: entries, picks,
teams, lineup, rookiePicks, board?, formatRanks?, choice (the same as
order.choice), mySeat, turn, pickNo, draftingEntryId, refusal, askBeforeDraft,
pickWasRead, cpuAutopick, onDraft, queue, onQueueChange. It returns nothing
for a watcher, no team or a finished draft. CardHostProvider must be above it.

Lobby (types LobbyProps, SeatClaimResult, LobbyActionResult in lobby.tsx):

- Data: settings, seats (every team), mySeat, isOwner, ownerName, formatName,
  rookieClassYear, roomUrl (full address), needsName, orderFailed
  (?order=failed), headingRef (h1).
- onTakeSeat(seat, displayName?) resolves "ok", "taken" (seat_taken),
  "name_needed", "name_blocked" or { problem }.
- onLeaveSeat, onSaveTeamName(name), onMoveSeat(seat, to), onStart resolve
  true or nothing on success, false or { problem } on failure.
- onPlanChange is PlanSelect's onChange. PlanSelect speaks for itself.
- The lobby speaks: claim, leave, others taking or leaving a team, move, team
  name saved, taken and failures. Do not say these again.
- Update mySeat and seats from the same state read.
- Still the shell's (spec 13.5): the draft starts or the room closes while
  focus is in the lobby.

## Left for the page task

No route or page belongs to these two tasks. Open items:

- "Change settings": the lobby draws the button and dialog only when
  renderSettings(close) is given. SetupForm has no edit mode (its button reads
  "Create the room"), so a "Save settings" form still has to be built by
  whoever owns setup-form.tsx, with a server change for lobby settings.
- Hand order: the lobby asks onMoveSeat(seat, to) to move a team one place.
  lib/mock-draft/server/seats.ts and the routes need checking for a matching
  call.

## Decisions where the spec was silent

- Take button is named "Take this team, team 6".
- Leaving says "You left team 6." and focuses that row's Take button.
- Another person switching teams is spoken as "took team n" with random order;
  with hand order a changed number is silent.
- Errors: "That did not work. Try again." when an action gives no words.
- Busy labels: "Saving", and "Starting" for the start button.
- The start confirm puts first focus on "Wait".
- With one open team the confirm reads "1 team is open. The computer will
  draft it."

## Waiting for the morning

Nothing. No database access, no migrations.
