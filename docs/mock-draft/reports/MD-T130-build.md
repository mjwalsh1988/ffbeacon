# MD-T130 build: one save for a new room, and grade, place and "Your turn" in the list

## Task 1: a room and its teams are one save

### Applied to the database

Migration `supabase/migrations/0485_mock_draft_create_room.sql`, recorded as mock_draft_create_room.
It adds one function, `mock_draft_create_room(p_owner_id, p_share_code, p_settings, p_cpu_plans,
p_max_open)`. Nothing was dropped, altered or replaced. `lib/database.types.ts` was regenerated;
the only difference from the file before it is this function.

It answers ok, too_many_rooms or code_taken. Any error undoes the whole call. The server makes the
code, sends it, and passes it on after ok, so the create answer and the loading page are unchanged.

Checked with read-only queries: the body in the database is the same as the file (same hash),
security definer, search_path empty, execute for service_role only (anon and authenticated: no).

Tested in one rolled back transaction, as service_role:
- Success: ok, 10 teams with the modes in order, in the lobby, owner and creator set.
- A team with a mode the table refuses: raised 23514, and no room was left.
- 9 modes for 10 teams: raised, nothing saved.
- The same code again: code_taken. A new code then worked.
- At the limit: too_many_rooms.
- As anon and as authenticated: 42501, not allowed.
Afterward there were still 26 rooms, none of them from the test.

Through the live API it was called once with a limit of 0, which can only answer too_many_rooms.

Teamless rooms today: none. Every one of the 26 rooms has as many teams as it should.

### Where each rule is enforced

- Mock drafts switched off, the action limit, every settings check, the blocked words, the 5 second
  limit and the 20 an hour limit: `createRoom` in create-room.ts, in the same order as before.
- The open rooms limit: now in the function. It counts under a lock on the member, then writes, so
  two requests cannot both take the last place. The number still comes from the admin setting. The
  sentence and the list of open rooms are the same. The count made by the server before the save is
  gone, because the function makes it.
- One mode for each team: the function. The outer ranges: the table checks, as before.
- A taken code: up to 3 codes, as before.

## Task 2: the list

- `myTurn`: true only when the draft is live and the seat for the current pick is the member's.
  Same rule as the room page. Paused and lobby rooms are never "Your turn".
- `grade`: letter and place of the member's own team. It goes through the same two steps as the
  results page (`currentGrades` in finish-room.ts, now used by both), so the letter is on today's
  scale and ties share a place. Nobody else's grade, and no score, is sent.
- Reads: the member's team comes with the room read that was already there. One more read gets the
  grades of all listed finished rooms (10 at most, ordered by id). None per room.
- The list says "No grade to show." for a finished draft the member had a team in with no stored
  grade. This is new copy. It says nothing when grades are off, when the switch or the grades could
  not be read, and when the member had no team. A failed grade read is logged and the list still shows.

Note on the grading guard: its list of files that read `.letter` does not include finish-room.ts.
The new reader picks the letter out by name in a way that check does not see. The guard was not
edited. The letter has just been through `withCurrentLetter` in the same function, and the guard does
list finish-room.ts as a reader of stored results.

## Files

New: supabase/migrations/0485_mock_draft_create_room.sql,
lib/mock-draft/server/create-room-migration.test.ts.

Changed: lib/database.types.ts. In lib/mock-draft/server: create-room.ts, finish-room.ts, my-rooms.ts,
room-service.test.ts, my-rooms.test.ts, test-client.ts. In app/tools/mock-draft: room-row.tsx,
my-drafts.tsx, my-drafts.test.tsx. app/api/mock-draft/snapshot-privacy.test.ts (one line, so its
stand-in database knows the new function).

The create route file needed no change.

## Checks

- New tests before the change: 12 failed. The tests that read only the migration file passed then,
  since the file was already written.
- vitest on the named folders, and every guard, naming and migration test: 51 files, 1218 passed,
  8 skipped. In an earlier run, while the type check ran beside it, 5 tests in 4 guard files that read
  the whole project timed out at 5 seconds. They passed in the last run with no change to them.
- npm run typecheck: no errors in the project. eslint on the touched files: clean.
- The new grades read was sent to the live API for two finished rooms and answered as expected.

## Not verified

No browser or screen reader pass, and no real room was made through the site. Two create requests at
the same moment were not run against the live database; the lock is read from the code.

## Browser steps

1. Create a room with default choices. The loading page goes through its stages and the lobby opens
   with every team there.
2. Use Run it again on a finished draft that had computer modes. The new lobby has the same modes.
3. With the most open rooms allowed, create one more. The form says so and lists the open rooms.
4. On /tools/mock-draft, a finished draft shows the grade square and "Nth of 12 teams.", the same
   letter and place as its results page.
5. Start a draft and leave the room while your team is on the clock. The list has it first, with
   "Your turn" in the link's name. Pause it: "Your turn" is gone.
6. Turn grades off in the On The Clock settings. The list shows no grades and no sentence about them.
