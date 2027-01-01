MD-T041 and MD-T042 build report: the room service and advanceRoom

Built for the function contract as it will be after 0471 and 0472. No database access of
any kind was made. No 0473 file was needed.

Files created, all in lib/mock-draft/server/
- results.ts, limits.ts, access.ts, names.ts, rows.ts, room-pool.ts, lease.ts (shared)
- room-input.ts, create-room.ts, start-room.ts, read-room.ts, member-view.ts, seats.ts,
  picks.ts, room-controls.ts, leave-rooms.ts (the service)
- choose-pick.ts, advance.ts (moving a room forward)
- pending-types.ts (REMOVE WHEN TYPES ARE REGENERATED)
- test-client.ts (fixture), results.test.ts, room-service.test.ts, picks.test.ts,
  advance.test.ts

File changed outside the folder, as the lead allowed
- lib/mock-draft/types.ts: lastPickNo on the pick_removed and state events, and the wider
  settings on state. lastPickNo is optional, because it is missing until the migrations
  are applied, and the contract says to read a missing one as "read state".

## API for the routes and the worker

Rules for every route
- Check the session and suspension first. Then call getMockDraftSettings() once and pass
  caller = { userId, settings }. Nothing in the service reads a user id from the request.
- `code` and every `input` may be passed in unchecked. They are typed unknown.
- Every function returns RoomResult<T>: { ok: true, data } or { ok: false, code, message,
  room, errors?, openRooms? }. message is safe to show. "failed" is a broken read or
  write, never an empty answer. room holds the room's figures after a refusal by the
  database, so the browser can catch up at once.
- A wrong code and a closed room give the same answer, code room_closed. Give both the
  same HTTP status.
- The service claims the rate limits. A route adds none.

Figures: RoomFigures is version, status, currentPickNo, deadlineAt, pausedRemainingMs.
RoomChange adds pickNo, seq, pickedAt, seat, memberKey, each null where it does not apply.

create-room.ts
- createRoom(caller, input) -> { code }. invalid_input carries errors per setting,
  too_many_rooms carries openRooms (code and name of each).
- editLobby(caller, code, input) -> RoomChange. input may hold only what changed. Needs 0472.
- newShareCode() -> string

start-room.ts
- startRoom(caller, code) -> RoomChange. Builds a pool, so give the route a long time limit.

read-room.ts
- readRoom(caller, code) -> RoomSnapshot: serverNow, room (figures, code, settings,
  format, rookieClassYear, rookiePickValues, lastPickNo, startedAt, completedAt,
  ownerName, ownerSeat), seats (Seat[]), picks (RoomPick[]), chat (last 100 lines, each
  with own true or false), me (seat, isOwner, canManage, channel, view).
  me.channel is the live channel name. It is null for someone with no team in a room for
  drafters only: they poll this call.
- readRoomPool(caller, code) -> PoolSnapshot. Live or paused only.

member-view.ts (the caller's own row only)
- setQueue(caller, code, queue) -> { queue }
- setOrder(caller, code, selection) -> MemberView. boards_members_only is the Beacon Plus
  refusal.
- setViewSettings(caller, code, patch) -> MemberView. patch is any of picks, clock, chat,
  shortcut, confirmDraft, trayStop.
- heartbeat(caller, code) -> RoomChange. The version check of L11.

seats.ts, each -> RoomChange
- takeSeat(caller, code, { seat, displayName?, teamName? }). name_needed means ask for a name.
- leaveSeat(caller, code)
- openSeat(caller, code, { seat, displayName }). displayName is what the screen showed.
- renameSeat(caller, code, { teamName?, displayName? })
- setSeatPlan(caller, code, { seat, plan })
- orderSeats(caller, code, from)
- setAutopick(caller, code, { seat, autopick })

picks.ts, each -> RoomChange
- makePick(caller, code, { pickNo, entryId })
- pickForTeam(caller, code, { pickNo, entryId })
- letComputerPick(caller, code, { pickNo })
- changePick(caller, code, { pickNo, entryId })
- removePick(caller, code, pickNo), rollBackTo(caller, code, pickNo)
- undoLastPick(caller, code, pickNo). pickNo is the lastPickNo on the owner's screen.
pickNo is always the number the browser showed, passed on as sent. For any other number
the answer is pick_moved, "That pick was already made. Check the draft and try again."

room-controls.ts, each -> RoomChange
- pauseRoom, resumeRoom, closeRoom (caller, code): owner, or mock_draft.manage_rooms
- changeLiveSettings(caller, code, input), resetClock(caller, code)
- handOverRoom(caller, code, { seat, displayName })
- pauseUnattended(roomId, idleSeconds = 1800): worker only
- closeUnattended(roomId, idleSeconds): cleanup only. retention.pausedRoomHours or
  limits.lobbyIdleHours, times 3600.
- postSystemLine(admin, roomId, text): a system line in the chat

advance.ts
- tickRoom(caller, code, { maxPicks?, budgetMs?, waitForDue? }) -> RoomResult<AdvanceResult>.
  For the tick route, and in after() following an ok start, resume, seat change or pick.
- advanceRoom(roomId, { maxPicks?, budgetMs?, waitForDue?, finishUnattended? }) ->
  AdvanceResult. For the worker. It never throws.
- AdvanceResult: outcome, picksMade, dueAt. Outcomes: not_live, busy, waiting, more (call
  again), complete, stuck (paused), failed.
- Defaults: 60 picks and 20 seconds a call. budgetMs must stay under the route's time
  limit, and at most 285 seconds.

leave-rooms.ts
- leaveAllRooms(admin, userId): throws on a failure. See "Changes needed in other files".

For whoever writes the chat, card and board routes: openRoom, openOwnRoom and
openManagedRoom in access.ts, hasBlockedWord in names.ts, and callRoom in results.ts.
Removing a chat line, muting and the card reads are not wrapped here. Add
"mock_draft_remove_message" to RoomFunction in results.ts when that route is built.

## Decisions where the plan was silent

- Null choice: the contract does not say what to do, so the room pauses with a chat line
  that names the team by number. A resume without a pick pauses again. It cannot spin.
- An automatic pick for a person: queue, then their ranking (ADP, another format, or a
  copied board), then the computer drafter. The ranking skips a position the team has
  enough of, and kickers, defenses and rookie picks. It gives way to the computer drafter
  once the picks left are needed for the lineup. A to Z is not used as a ranking.
- A ranking that cannot be read is logged and the computer drafter picks. A queue that
  cannot be read stops the call as failed, because guessing would lose the person's choice.
- finishUnattended checks again before each pick that nobody was seen for two minutes.
- Drafters only: anyone signed in with the link can open the lobby. After the start only
  drafters, the owner and staff can. A visitor can still take a computer team.
- One new room every 5 seconds and 20 an hour per member. The first also stops two
  requests at once from both passing the open rooms count.
- A lobby edit works out the rookie class year again.
- A staff board's copied label ends in "by" and the publisher's name.
- The seat's role name column gets the public badge label, because the role name itself is
  not public.
- The pool is kept in memory for the 12 rooms used last, about 2 MB each.
- 40P01 is sent again once, in callRoom, for every function.

## The low findings

- L2: the server part is done (leaveAllRooms and the retry). The deletion does not call it
  yet.
- L7: done. 3 a member a room in 10 minutes, counted only after the start, since the lobby
  has no clock.
- L10: done.
- L11: the heartbeat returns the version. The browser rules belong to MD-T052.
- L6: NOT DONE. It is in components/mock-draft/room/clock-band.tsx. The snapshot has all
  four facts it needs.
- "Open this seat": done, the name is compared just before the call.
- L9, my recommendation: accept it. It needs someone to run our code to guess a mock
  draft, and it gives them no account data. A secret seed would need a column and a change
  to the computer drafter's input. If the owner wants it closed, do it before launch,
  because it changes the picks of a room in progress.

## Changes needed in other files

- lib/account-deletion/delete-account.ts, just before the "sign-in account" step:
  await step("mock draft rooms", () => leaveAllRooms(admin, userId));
- components/mock-draft/room/clock-band.tsx: L6.
- Injuries: withInjuries is in start-room.ts and now keeps an entry whose only fact is
  limitedHistory. No other file needs it.

The card data shapes for the routes are final in MD-T066-068-fix.md, under "For MD-T065"
and "For MD-T067".

## Checks

- npx tsc --noEmit -p . : no errors
- npx eslint lib/mock-draft/server lib/mock-draft/types.ts --max-warnings 0 : clean
- npx vitest run lib/mock-draft : 23 files, 537 tests passed, 126 of them new
- The 11 guard and naming tests that scan lib, plus suspension-coverage, site and
  fetch-all: passed. Run on the final code.

## Unverified

- Everything ran against an in-memory stand-in, never a real database or a real room.
  The fake commit_pick is a small copy of the SQL rules, not the SQL.
- Column lists are checked by the compiler against the generated types only.
- The time to start a room, and the size of a pool with injuries.
- Waiting on real clocks (waitForDue) ran on fake timers only.

## Waiting for the morning

- Migrations 0471 and 0472 are not applied. Neither is mine. Until then editLobby answers
  failed, undo ignores the pick number, and poolFor, displayName and idleSeconds are
  ignored, so an automatic pause or close is not checked again under the lock. Do not turn
  on the worker or the cleanup job before 0472.
- After the types are regenerated, delete lib/mock-draft/server/pending-types.ts and use
  Functions alone in results.ts. It types one function, mock_draft_edit_lobby. No replaced
  function changed its arguments.
- Writes not run: none were attempted.
- Not checked: one real room from create to finish.
