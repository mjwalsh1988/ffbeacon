MD-T043 fix report: the room routes

13 of 14 findings are resolved. L3 is not made, because it needs advance.ts. No migration, no database access.

FINDINGS
- M1 fixed. handOverRoom claims one slot, then refuses too_many_rooms when the receiver is at the open rooms limit. The answer has no codes, names or count. The owner changes only in the database function, so the giver's count is freed only by a hand-over that worked. Two hand-overs at the same instant can still pass (closing that needs a migration).
- M2 fixed. New heartbeat limit, 30 a minute per member, claimed after the room checks.
- M3 fixed. A suspended member's bio is null and their picture is neither linked nor served. See Decisions.
- L1 fixed. New lib/mock-draft/server/board-access.ts, used by member-view.ts and board-choices.ts. No behavior change.
- L2 fixed, in seats.ts: a finished room is opened again without the take a seat allowance, so a stranger to a drafters-only room gets the 404.
- L3 NOT made. See Left for the lead.
- L4 fixed. createRoom, editLobby and setOrder claim before the costly reads. A refused create form now counts against the 60 a minute action limit, not the create limits.
- L5 fixed. Player list limit of 20 a minute.
- L6 fixed. Board picker limit of 20 a minute.
- L7 fixed. In a live or paused room, a queue with an id outside the pool is refused entry_not_in_room. The lobby is unchanged.
- L8 fixed. The pool now keeps gradedWeeks beside beatRate, and the card shows that. The card no longer reads accuracy. Rooms started before this show no count, which the card already words.
- L9 fixed. A removed picture file is "no picture". The size cap is 524,288 bytes.
- L10 fixed. snapshot-privacy.test.ts now runs the real services behind all 34 routes and searches each answer for ids, email, picture file name and another member's queue and key.
- L11 is a rule for the room shell, below.

FOR THE ROOM SHELL (MD-T052)
- The room page must not call readRoom during server render, or a link prefetch would join the member to the room. The page renders the shell only, and the browser sends GET /api/mock-draft/CODE with the x-requested-with header.
- Heartbeat, player list and board picker can now answer 429.

LEFT FOR THE LEAD
1. L3, leaving a team in a drafters-only room. The draft waits for another browser or the worker until this is in.
In lib/mock-draft/server/advance.ts, tickRoom: change the options parameter and the openRoom call.

    { ownChange = false, ...options }: Omit<AdvanceOptions, "finishUnattended"> & { ownChange?: boolean } = {},

    // The caller's own change may have cost them their place, as leaving a team does.
    const access = await openRoom(caller, code, { toTakeSeat: ownChange });

In app/api/mock-draft/route-kit.ts, the after() in handleWrite:

    const ticked = await tickRoom(caller, tick, { waitForDue: true, ownChange: true });
    if (!ticked.ok && ticked.code === "failed") console.error("[mock draft] draft not moved on");

The /tick route must not pass ownChange. In app/api/mock-draft/routes.test.ts the "moves the draft on" expectation becomes { waitForDue: true, ownChange: true }. Add to advance.test.ts: with watch "seated", after a member's seat goes to the computer, tickRoom for that member refuses drafters_only without the flag and picks with it.

2. When the chat routes land, both route lists need a look: routes.test.ts "lists every route file" will fail until the chat routes are in its table, and the walker in snapshot-privacy.test.ts skips [code]/chat/ and should then cover them.

3. tsc had one error, in lib/mock-draft/server/chat.ts line 385 (another agent's file, in progress).

DECISIONS
- M3: the brief asked for the same answer as a member with no bio and no picture, so the join month, name and badge stay. The review also dropped those, which would show that the person is suspended. A watcher's typed name is still checked against blocked words only.
- Outside the listed files, small edits needed by the findings: read-room.ts (one limit name, L5), lib/mock-draft/types.ts, pool-build.ts and pool-build.test.ts (L8). gradedWeeks is optional, so older fixtures and frozen pools still fit.
- One old test expected no slot for a refused create form. L4 changes that, so it now expects the action slot.

FILES
- New: lib/mock-draft/server/board-access.ts
- Changed in lib/mock-draft/server: board-choices.ts, create-room.ts, limits.ts, member-card.ts, member-view.ts, player-card.ts, read-room.ts, room-controls.ts, seats.ts, cards.test.ts, room-service.test.ts
- Also: lib/mock-draft/types.ts, pool-build.ts, pool-build.test.ts, app/api/mock-draft/snapshot-privacy.test.ts

CHECKS
- vitest on lib/mock-draft, datetime, every guard.test.ts and naming.test.ts and the suspension coverage test: 44 files, 775 passed. lib/mock-draft/server and app/api/mock-draft: 10 files, 597 passed, 7 skipped.
- eslint on app/api/mock-draft and lib/mock-draft: clean.
- tsc: the chat.ts error above only.

NOT VERIFIED
- The new tests were not run against the old code, so "failing before the fix" rests on reading them. L1 has no new test: it changes no behavior and the existing board tests cover it.
- Nothing ran against the real database, storage or a browser. The "file removed" storage error shape (L9) is taken from the review.
- The full test suite, full lint and build were not run.
