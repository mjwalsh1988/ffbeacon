# MD-T053 and MD-T058 build report

## Files created (all under components/mock-draft/)

- room/use-countdown.ts (also clockDigits)
- room/room-header.tsx (also ROOM_CONTROLS_BUTTON_ID)
- room/clock-band.tsx
- room/view-links.tsx (also RoomView, parseRoomViewParam, roomViewLabel, roomViewHref)
- room/take-team-dialog.tsx
- room/autopick-notice.tsx
- owner/owner-controls.tsx
- owner/fix-pick-dialog.tsx (also shortPickNumber, FIXED_PICK_LINE)
- owner/acting-banner.tsx
- One test file beside each, and room/md-t053-test-dom.ts (test support only).

No existing file was changed. No database access.

## Checks

- npx vitest run components/mock-draft/room components/mock-draft/owner: 10 files, 58 tests pass.
- npx tsc --noEmit -p . : clean.
- npx eslint components/mock-draft/room components/mock-draft/owner: clean.
- No non-ASCII characters in either folder.

## Decisions where the spec was silent

- ViewLinks does the pushState and says "Showing Board." itself. It is hidden below lg (spec 5.3); MD-T060 provides the phone bar. Phones have no view switch until then.
- Confirm buttons read "Remove pick", "Rewind", "Open seat", "Make owner", "Close the room", with "Cancel". The Remove confirm body is "{name} goes back to the list."; Open seat body is "The computer takes over {name}'s team."
- Controls that cannot run announce: "The draft is paused. Press Resume first.", "This room has no timer.", "No picks have been made yet."
- Computer teams have a row in Teams with no controls. The owner's own team has the Autopick switch only.
- "This pick" help line sits above its two buttons.
- The "When time runs out" tiles are written inside owner-controls because setup/choice-tiles.tsx (MD-T050) does not exist yet. MD-T050 could share them later.
- AdminSwitch from components/admin/admin-controls.tsx is reused.
- Newest first in Fix a pick means highest pick number first, so it matches what Rewind removes.
- Clock band "{name} is out of time" also uses the reader's own name on the reader's turn, as the table is written.

## For the room shell (MD-T052)

- Everything must sit inside RoomAnnouncerProvider. Each dialog already draws its own AnnouncerOutlet.
- useCountdown({ deadlineAt, pausedRemainingMs, serverOffsetMs }) returns ms left or null. Pass pausedRemainingMs only while paused. ClockBand calls it itself; the shell may call it too for Read the room and warnings.
- RoomHeader: myTeam { seat, teamName } or null; formatName is the display name; canTakeTeam only when a computer team is open and the reader has none; pauseBusy. Pause/Resume shows for the owner only.
- ClockBand: onClock { teamName, memberName, kind: "member" | "computer" | "empty", isMe }. Use "empty" for a computer seat when cpuAutopick is false. mine = { picksUntil: picksUntilSeat(...) } or null for a watcher. It sets --md-band-h and html scroll-padding-top; the shell must give no ancestor overflow-hidden.
- ViewLinks: view = parseRoomViewParam(searchParams.get("view")), pathname, search, chatOn, unreadChat, onSelectView.
- TakeTeamDialog: teams { seat, teamName, players }[] (computer teams only), busySeat, problem.
- AutopickNotice: onTakeBack, busy, and announce={false} when the reader was already on autopick at first read. It speaks its line itself, once, through the announcer (linesForEvent says nothing for seat action "auto").
- OwnerControls: props as OwnerControlsProps. busy is "pause" (also for resume), "restart", "computer_pick", "undo", "close", "settings", "autopick:{seat}", "open:{seat}" or "owner:{seat}". For onPickForTeam and onChooseFix, close this dialog and then show ActingBanner or FixPickDialog. Pass isOwner false for a manage_rooms member.
- problem props (owner controls, fix dialog, take team) only show text. The shell speaks it.
- FixPickDialog: picks = RoomPick[], teams, teamNames Map(seat to name), initialPickNo from an "Edit" button, onChangePlayer, onRemove, onRewind, busy "remove" | "rewind". After a fix, close it, show and politely say FIXED_PICK_LINE.
- ActingBanner: teamName, pickNo (overall), changingLabel = shortPickNumber(...) when changing, automatic. It focuses its h3 when not automatic. On Cancel, focus document.getElementById(ROOM_CONTROLS_BUTTON_ID).
- "Edit pick" buttons on the board belong to MD-T055 (onEditPick).

## Unverified

- Nothing was viewed in a browser: sticky band, --md-band-h, the under 480 px rule, both editions and screen reader output. Tests run on the repo's fake DOM, which has no layout.
