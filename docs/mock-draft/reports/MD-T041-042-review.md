# MD-T041 and MD-T042 review: room service and advanceRoom

Findings only. No code was edited and no database query was sent. Migrations
0471 and 0472 are not applied, so everything about the database is read from
the SQL and the contract, not run. Paths are under `lib/mock-draft/server/`
unless given in full.

Count: 1 high, 3 medium, 11 low.

## High

### H1. A waiting run holds the lease and sleeps through a person's pick
`advance.ts` 186, the `if (due > now)` branch of `run`.

With `waitForDue`, one sleep lasts until the deadline that was read before it.
Case: Jo has 60 seconds, and the worker holds the lease, waiting. Jo picks after
5 seconds. The route's tick and every browser tick answer "busy". The next
computer teams (3 seconds each) do not pick for up to 55 seconds. A pause and
resume, or a seat change, during the wait does the same.

Fix: sleep at most 1 second at a time and look at the room's version.

```ts
const LOOK_AGAIN_MS = 1000;
...
await new Promise((resolve) => setTimeout(resolve, Math.min(due - now + CLOCK_SPARE_MS, LOOK_AGAIN_MS)));
// Someone may have picked, paused or sat down. One small read tells.
const same = !finishUnattended && Date.now() < due && (await readVersion(admin, roomId)) === room.version;
turn = same ? current : null;
continue;
```

`readVersion` selects only `version` by room id and throws on an error.
`afterPick` (123) must also put `version: change.version` on the room, or every
look after a computer pick reads as a change. Add a test: a person picks 1
second into a 15 second wait, and the next computer pick lands within about 1
second of its due time. The worker (MD-T043) should also keep long waits
outside the lease.

## Medium

### M1. A visitor with no team is sent the chat of a drafters-only lobby
`read-room.ts` 106 and 112.

The live channel and post_message both refuse this person, but the snapshot
hands over the last 100 chat lines. Case: a room is set to drafters only, and
anyone with the link opens the lobby and reads the chat in the network answer.

Fix: work out `mayListen` and `canManage` before the `Promise.all`, and use
`room.chat && (mayListen || canManage) ? readChat(...) : []`. Add a test.

### M2. A rename lets a member take any name
`seats.ts` 133 to 136.

takeSeat ignores a typed name when the account has one (plan 12.2). renameSeat
accepts any name that passes the word check. Case: Max sits down as "Max", then
renames to "Olive", the room owner's name, and chats as Olive.

Fix: after the access check, replace the `checkName` call with
`const name = await seatName(admin, caller.userId, input.displayName, caller.settings); if (!name.ok) return name; changes.displayName = name.data;`.
Add a test with an account that has a name.

### M3. The chat line after a null computer choice cannot be followed
`advance.ts` 151, pauseStuck.

It says "The room owner can resume and pick for them". The stored time left is
0, so on resume the pick is due at once, the route ticks, and the room pauses
again before the owner can pick. A pick needs a live room.

Fix the text:
`Paused because the computer has nobody it may pick for Team ${seat}. The room owner can set "When time runs out" to Wait, resume, and pick for them.`
With Wait, an empty team has no clock, so those steps work. With chat off this
line is not in the snapshot, so the room only shows that it is paused.

## Low

- L-a. Clock difference between app and database, `advance.ts`. App ahead: three
  `not_due` answers in a few milliseconds, then "busy". App behind, Instant
  speed, no `waitForDue`: the chain stops after each pick. `not_due` from
  expire_clock answers "waiting" with a null dueAt. Fix: on `not_due` sleep
  CLOCK_SPARE_MS before reading again (expire_clock too), and wait for a
  deadline at most 1 second ahead even without `waitForDue`.
- L-b. `limits.ts` 70. The key `user:{id}:room:{room}` is not matched by account
  deletion, which deletes `user:{id}` exactly. The privacy page says limits
  counted against an account go with it. The nightly prune removes the row
  after about a day, so the gap is short. Fix:
  `claim({ ...LIVE_SEAT_LIMIT, bucket: \`${LIVE_SEAT_LIMIT.bucket}:${roomId}\` }, \`user:${userId}\`)`,
  and change the sharedKey expected in `room-service.test.ts` 370.
- L-c. `seats.ts` 53. A refused claim uses up a live seat slot, so three lost
  races block a member for 10 minutes. Fix: before claimLiveSeatSlot, refuse
  `already_seated` when `mine` is set, and `seat_taken` when the seat row has a
  member_id.
- L-d. `member-view.ts` 330. setViewSettings does not call markBack, although
  the contract ends "auto" on any action by a seated member. Fix:
  `const saved = await saveView(access.data, changes); if (saved.ok) await markBack(access.data); return saved;`
  after the refusal check. The chat route must call markBack too.
- L-e. heartbeat skips the drafters-only rule. Someone who only visited the
  lobby keeps getting version, pick number and deadline after the start, and
  counts as present, which holds off the unattended finish, pause and close.
  Fix: when `room.watch === "seated"`, the room is past the lobby and the caller
  is not the owner, go through openRoom first.
- L-f. `names.ts` 40. resolveUserIdentities never throws, so a failed read looks
  like "no name": takeSeat then accepts a typed name, and staffLabel drops the
  publisher. Fix: check the auth and preferences reads for an error and throw,
  so the answer is "failed".
- L-g. `names.ts` 39. A "First L." name can pass 80 characters, and the table
  check then fails every time as "failed". Fix: cut memberName's result to 80.
- L-h. `member-view.ts` 256. Tier labels are copied unchecked from
  `user_ranking_boards.tier_labels`, which a member can write in any size or
  shape. Fix: keep keys 1 to 30 with string values, cut to a set length.
- L-i. `start-room.ts` 106. A room closed while its pool is being built keeps an
  orphan pool of about 2 MB. Fix: when start answers `room_closed`, call
  deletePool. The cleanup job should also delete pools of complete and closed
  rooms, because a failed deletePool is only logged.
- L-j. `advance.ts` 158 and 241. budgetMs has no ceiling, and the lease is capped
  at 300 seconds. Fix: `Math.min(options.budgetMs ?? DEFAULT_BUDGET_MS, 285_000)`
  for both the lease and `run`.
- L-k. A tick can answer "busy" just as the holder decides to stop, and a killed
  function leaves its lease for up to 35 seconds (120 for a start). Rule for
  MD-T052: while a deadline is past, tick again every 2 to 3 seconds on busy,
  more or failed.

## Open items

### delete-account.ts: the exact edit
In `lib/account-deletion/delete-account.ts`:

1. `import { leaveAllRooms } from "@/lib/mock-draft/server/leave-rooms";`
2. Directly after `await clearUnlinked(admin, target);` in deleteAccount (766)
   and before the step "orders changed during the deletion" (768):
   `await step("mock draft rooms", () => leaveAllRooms(admin, userId));`
3. One line for it under WHAT THIS CLEARS (14).

This differs from the builder, who put it just before "sign-in account". The
orders check must stay the last thing before the account goes. Do not put the
call inside clearUnlinked: its last pass (620) runs after the account is gone.

In `delete-account.test.ts` add
`vi.mock("@/lib/mock-draft/server/leave-rooms", () => ({ leaveAllRooms: vi.fn() }));`
with two tests: it is called once, before the account is deleted; and a throw
gives the partial error, failed step "mock draft rooms", with the account kept.
The edit needs 0471 and 0472 live before it ships, or every deletion stops there.

`app/privacy/page.tsx` says nothing about mock drafts. It needs copy before
launch: picks are kept, the name is removed, chat is kept 30 days.

### L6, clock-band.tsx
Already done. `ranOut` (114) covers a cleared deadline with Wait on, and it has
tests. The builder's "NOT DONE" is out of date.

Still open in that file, low: for an empty team the paused line says "{Team 4}
picks when it resumes" (59), and the time says "No timer" (185) in a room that
has a timer. Edits: in the paused branch of `words`, for
`onClock.kind === "empty"` use
`${isOwner ? "You pick" : "The room owner picks"} for ${onClock.teamName} when it resumes.`;
and replace the last "No timer" with
`onClock?.kind === "empty" && pickTimerSeconds !== null ? "No time limit" : "No timer"`.

### Rulings
- Pause with a chat line on a null computer choice: accept, with the M3 text. It
  cannot loop, and it is very rare because position limits give way.
- L9: accept. It affects a mock draft only and exposes no account data. Closing
  it needs a stored seed column.
- Suspension: the service does not check it, so every route must (plan 14), and
  the suspension coverage test must cover the routes.
- setOrder does not refuse a board of another format. That is right: plan 10.3
  wants the mismatch shown in words.
- Worker off: rooms still move by the route chain and browser ticks. With nobody
  watching, a draft stands still and continues on the next visit. Unattended
  finish, the 30 minute pause and the lobby and 72 hour closes do not happen, so
  abandoned rooms keep counting toward a member's 3 open rooms.

## Checks for the morning, which a stand-in database cannot prove

1. Apply 0471 and 0472, regenerate types, delete `pending-types.ts`, run tsc.
2. One real room from create to finish through the service functions: editLobby
   from 12 teams to 10 and back, startRoom timed with the pool size logged, 200
   or more picks, and no pool row left at the end.
3. The shape of an rpc answer: a composite return is one object, version is a
   number, and a refused lease is null.
4. The poolFor filter matches the row: start does not answer settings_moved, with
   rookie picks on and off.
5. Two advanceRoom calls at once: one "busy", no duplicate. Again with the lease
   expired: both choose the same player and one gets pick_moved.
6. `select clock_timestamp()` against `Date.now()`, then Instant speed: the
   computer picks chain without stopping (L-a).
7. A person picks while a waitForDue run holds the lease, and the next computer
   pick is on time (H1).
8. Undo after a change of pick: lastPickNo from readRoom equals the event's.
9. Wait mode: time runs out, reload, pause, resume, and the owner picks for an
   empty team.
10. The snapshot as sent over the network: no member id, email, or anyone else's
    queue or board. A lobby visitor with no team in a drafters-only room gets no
    chat and no channel (M1).
11. leaveAllRooms on a test account that owns one room with another person in it
    and one alone, then the deletion. Check seat, owner, room name and
    rate_limit_hits rows.
12. A real board and a staff board copied in against the table checks, and the
    automatic pause and close with idleSeconds.
13. Keep the worker and cleanup job off until 0472 is applied. Afterwards, with
    the owner present, delete the test rows, picks first and then rooms.

## Checks run

- `npx tsc --noEmit -p .`: clean.
- eslint on `lib/mock-draft/server` and `lib/mock-draft/types.ts`: 0 warnings.
- vitest on `lib/mock-draft/server`: 4 files, 126 tests passed.
- 12 guard, naming and suspension coverage files: 76 tests passed.
- Every rpc call compared by hand with the contract and the SQL: names,
  arguments and all 27 refusal codes. No mismatch.
