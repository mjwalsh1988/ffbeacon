MD-T043 build report: the room routes

FILES CREATED
- app/api/mock-draft/route-kit.ts: the shared checks and answers
- app/api/mock-draft/schemas.ts: what each body may hold
- app/api/mock-draft/**/route.ts: 34 routes, listed below, the avatar route included
- app/api/mock-draft/routes.test.ts, app/api/mock-draft/snapshot-privacy.test.ts
- lib/mock-draft/server/board-choices.ts, player-card.ts, member-card.ts, and cards.test.ts for all three. These are new composed reads: no service function gave the board picker rows, the player card or the member card.

FILES CHANGED
- lib/datetime.ts and lib/datetime.test.ts: formatEasternMonthYear only

No migration and no database access. Nothing is waiting for the morning from this task.

ROUTES FOR THE ROOM SHELL (MD-T052)

Every request, GET included, needs the header x-requested-with: ff-beacon. The one exception is the avatar address, which goes in an img tag. Bodies are JSON, 32 KB at most, and a field not listed is refused. A route with no body listed takes an empty one.

Answers:
- Worked: 200 { ok: true, data }
- Refused: { ok: false, error, code, room?, errors?, openRooms? }. error is a sentence to show as it is. room has version, status, currentPickNo, deadlineAt and pausedRemainingMs, and is there when the service sent it. errors is a list of { field, message }. openRooms is a list of { code, name } (too_many_rooms).
- 400 invalid_input, name_needed, name_not_allowed, bad_order
- 401 signed_out
- 403 not_owner, not_your_seat, boards_members_only, bad_origin. A suspended account is also 403, with the site's usual body { error, code: "suspended" } and no ok field.
- 404 room_closed: wrong code, closed room, room for drafters only, or feature off. All the same bytes.
- 409 every other refusal: the room moved on (pick_moved, player_taken, room_paused, seat_taken and so on)
- 429 rate_limited
- 503 failed, session_unchecked: try again

"RoomChange" below is version, status, currentPickNo, deadlineAt, pausedRemainingMs, pickNo, seq, pickedAt, seat, memberKey. "MemberView" and "RoomSnapshot" are the service's types of those names.

Before a room
- POST /api/mock-draft. Body: any of roomName, draftKind, formatSlug, teams, rounds, lineup, draftOrder, seatOrder, rookiePicks, rookieRounds, watch, chat, pickTimerSeconds (null for no timer), cpuAutopick, cpuPickSpeedSeconds. lineup must hold every slot. data: { code }
- GET /api/mock-draft/boards. data: { boardOffer, myBoards, staffBoards, boardsProblem }, the setup form's own props (design spec 3.6), so they pass straight in. It takes no format.
  - boardOffer is member, buy, membership, none or unknown. Both lists are null unless it is member.
  - With unknown, boardsProblem has the words to show. If the board lists themselves cannot be read, the answer is 503 failed.
  - Each row carries formatSlug (null for a board with no format), and mismatch is the note about positions only.
  - In a room, the shell has to add "Built for (format)" itself when formatSlug is not the room's format. The setup form does this in its private noted function; the board picker does not. Without it the picker still shows the board's format name in its details line.
  - For onUse, call POST /order. A refusal's error goes in as { problem: error }. The order answer has no count of skipped players. lib/mock-draft/orderings.ts already works it out from the answer and the pool, as skippedBoardPlayers.

Reading a room. All below start with /api/mock-draft/CODE
- GET (no more path). data: RoomSnapshot. The first read is how a member joins, so there is no join route.
- GET /pool. data: the frozen player list. Only while live or paused.
- POST /heartbeat. data: RoomChange. A version above the browser's own means read the room again.
- POST /tick, when a countdown reaches zero. data: { outcome, picksMade, dueAt }
- GET /player/PLAYER_ID, the bare id with no "p:". data: PlayerCardData. Only while live or paused.
- GET /member/SEAT_OR_KEY, a seat number from 1 to 16 or a member key. data: MemberCardData. A computer team answers 409 seat_empty.
- GET /member/SEAT_OR_KEY/avatar. The picture itself. Use the avatarUrl from the card.

Room owner. data is RoomChange for all. Staff who manage rooms may also pause, resume and close.
- POST /start, /pause, /resume, /close, /reset-clock
- POST /settings, lobby only. Body: any of the create fields.
- POST /live-settings, while paused. Body: any of pickTimerSeconds, cpuAutopick, cpuPickSpeedSeconds
- POST /hand-over. Body: { seat, displayName }. displayName is the name on the owner's screen.

Teams. data is RoomChange for all.
- POST /seat/take. Body: { seat, displayName?, teamName? }. On name_needed, ask for a name and send it again.
- POST /seat/leave
- POST /seat/rename. Body: { teamName?, displayName? }
- POST /seat/autopick. Body: { seat, autopick }. A member may only switch their own off.
- POST /seat/open, owner. Body: { seat, displayName }
- POST /seat/plan, owner, lobby. Body: { seat, plan }
- POST /seat/order, owner, lobby. Body: { from: [old seat numbers in the new order] }

Picks. data is RoomChange for all. pickNo is always the number on the screen, passed on unchanged.
- POST /pick. Body: { pickNo, entryId }
- POST /pick/for-team, owner. Body: { pickNo, entryId }. Also fills an empty team.
- POST /pick/computer, owner. Body: { pickNo }
- POST /pick/change, owner. Body: { pickNo, entryId }
- POST /pick/remove, owner. Body: { pickNo }
- POST /pick/undo, owner. Body: { pickNo }, the snapshot's lastPickNo
- POST /pick/roll-back, owner. Body: { pickNo }

The member's own view
- POST /queue. Body: { queue: [entry ids] }, the whole list, 500 at most. Add, remove and reorder all send it. data: { queue }
- POST /order. Body: { id: "values", formatSlug: slug or null }, { id: "adp" }, { id: "name" }, { id: "my_board", boardId } or { id: "staff_board", boardId }. data: MemberView
- POST /view. Body: any of picks, chat, clock, shortcut, confirmDraft, trayStop. data: MemberView

DECISIONS WHERE THE PLAN WAS SILENT
- The routes claim no rate limit slot. The service claims each one itself, after its own checks and before the heavy work. The heartbeat has no limit in the service, so it has none here.
- Room for drafters only gives the same 404 as no room, as the brief asks. The shell therefore cannot show the service's "drafters only" sentence.
- After an ok start, resume, pick or team change, the route answers first and then moves the draft on, so computer teams pick without waiting for the worker. Those routes may run 60 seconds, and start 120.
- The avatar route works out the file type from its bytes and serves only png, webp, jpeg and gif. It is no-store, so each view reads storage again. Opening a card with a picture uses two read slots.
- A bio, or a watcher's name, that holds a blocked word is not shown. The watcher gets the site's neutral name.
- The board access rule repeats refuseBoards in member-view.ts, which is private and was not mine to edit. Both must change together.

CHECKS
- npx tsc --noEmit -p . : clean
- npx eslint on app/api/mock-draft, lib/mock-draft/server and the two datetime files: clean
- vitest on app/api/mock-draft, lib/mock-draft/server, datetime, lib/membership, and the guard, naming and suspension tests: 1978 passed, 7 skipped, 1 failed. The other tests that scan app/api passed in an earlier run, before the board rows changed shape. The 7 are cases that do not apply to a route (a body check on a GET, a header check on the avatar).
- The failure is not from this task: lib/site.test.ts "one position noun map" names components/mock-draft/setup/lineup-stepper.tsx, which keeps its own map of position names. It should use the map in lib/site.ts.

NOT VERIFIED
- Nothing ran against the real database, real storage or a browser. The tests use fakes, so the player card's and board picker's queries have only been type checked against the real tables.
- The full test suite, the full lint and the build were not run.

OPEN FOR LATER TASKS
- The browser never learns a watcher's member key, because chat lines and events do not carry it. Until MD-T070 sends it, only people with a team can have their card opened.
- The profile page does not tell members that people in a draft room can see their bio and the month they joined.
