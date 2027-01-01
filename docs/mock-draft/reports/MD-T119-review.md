# MD-T119 review: permanent removal, and a failed settings read

No high findings. Three medium, seven low. Nothing was written to the database and no room was made.

## Medium

### R1. The wrong person can be removed, for good

Where: lib/mock-draft/server/seats.ts openSeat (lines 119 to 132), and mock_draft_vacate_seat in
0481. This is the builder's open risk. Ruling: fix it now. The function locks the seat but is never
told who the owner meant, so it removes whoever holds the seat at that moment.

Two cases:
- The seat changes hands between the seat read and the function call. Two more calls sit between them
  (the rate limit slot and the owner's name), so this is more than an instant.
- The seat is already empty when it is read. The check on line 123 is skipped for an empty seat, and
  the function is still called. Someone who sits down in between is removed, though the owner was
  never shown their name. The builder's report does not mention this case.

Fix, database (next migration number). Adding a parameter with create or replace makes a second
function and leaves the first one callable, so drop and create in one file:

    drop function public.mock_draft_vacate_seat(uuid, integer, text, uuid, text);
    create function public.mock_draft_vacate_seat(
      p_room_id uuid, p_seat integer, p_action text, p_actor_id uuid,
      p_actor_name text default null, p_expected_member_id uuid default null
    ) ...

Copy the 0481 body and change two things. After the check of p_action:

    if p_action = 'open' and p_expected_member_id is null then
      raise exception 'mock draft open needs the member the owner saw';
    end if;

In the refusal case, after the seat_empty line:

    when p_action = 'open' and v_member_id is distinct from p_expected_member_id then 'seat_moved'

Then revoke all from public, anon and authenticated, grant execute to service_role on the new
signature, and regenerate the types. The drop is destructive SQL under agent-rules.md, so the lead
applies it. "leave" passes no expected member, so leave-rooms.ts and leaveSeat do not change.

Fix, openSeat: replace lines 122 to 125 with

    const holder = seats.find((s) => s.seat === seat);
    if (!holder) return refuse("seat_not_found");
    if (holder.member_id === null) return refuse("seat_empty");
    if (holder.display_name !== displayName) return refuse("seat_moved", { message: MOVED });

Pass p_expected_member_id: holder.member_id, and { seat_moved: MOVED } as the messages of callRoom.
Without that the owner hears the hand-over sentence, "pick who gets the room". MOVED is the sentence
now on line 124.

Tests:
- room-service.test.ts "opens a seat only while the person the screen named has it": expect
  p_expected_member_id to be MEMBER. Add: an empty seat answers seat_empty with no database call. Add:
  the handler answers seat_moved, and the result has code seat_moved and the MOVED sentence.
- removals.test.ts: the last vacate body has the 'seat_moved' line, and it comes before the insert.
- Once, in begin and rollback with real accounts: open with another member's id. Expect seat_moved, no
  removal row, and the seat unchanged. Then with the right id: ok and one row.

What is left after this: two people with the same shown name who swap while the owner's screen is
behind. The browser holds no key for a seated person, so it cannot tell them apart. Acceptable.

### R2. /mock-draft/new and /tools/mock-draft still say "not found" on a failed read

Where: app/mock-draft/new/page.tsx line 34 and app/tools/mock-draft/page.tsx line 62. The tools page
is public and indexed, so a short database failure tells a search engine that the page is gone. "Run
it again" and "Create" land on a 404 too.

Fix, in both page functions:

    if (!(await requireMockDraftSettings()).feature.enabled) notFound();

- new/page.tsx: keep the returned settings, pass them to readRunAgainRoom in place of the second
  getMockDraftSettings call, and drop both old imports.
- tools page: generateMetadata may keep isMockDraftEnabled. It returns {} and the page then throws.
- There is no loading.tsx above either page. app/error.tsx catches the throw.
- Tests: add requireMockDraftSettings to the mocks in both page tests. Add one case each: the read
  rejects, so the page rejects with that error and not with the not found one.

### R3. Two sentences tell the owner to open a team, and do not say that this removes a person for good

Where: lib/mock-draft/server/results.ts line 44 (too_many_people): "More people have a team than that.
Open a team first, or keep more teams." Also the confirm button, "Open seat", in lobby.tsx line 748 and
owner-controls.tsx line 494, under the title "Open Sam's seat?".

Case: the owner makes the room smaller, follows the advice, and a friend is shut out of the room for
good. The dialog text does warn, but its title and button name a mild action.

Fix:
- too_many_people: "More people have a team than that. Ask someone to leave their team, or keep more
  teams."
- Dialog title: "Remove Sam from the room?" Confirm button: "Remove Sam".
- Row button: "Remove from room". The hidden text after it stays. Update the tests that find the
  buttons by name. The row label is the owner's choice. The dialog title and button should change
  either way.

## Low

### R4. The heartbeat tells a removed person that the room exists

Where: lib/mock-draft/server/member-view.ts lines 396 to 407. For an address with no room the answer
is always 404. For a real room the heartbeat slot is claimed before the database refuses, so after 30
beats in a minute the answer turns into 429. Every other route refuses a removed person first, or
claims its slot before it looks the room up.

Fix: move the claimSlot("heartbeat") call up, to right after the isRoomCode check and before
readRoomRow. Both cases then count the same. Test: with the limiter refusing, a code with no room and
a room the caller was removed from give the same answer.

### R5. A changed browser can listen on after removal, until its token expires

Measured by reading, not by a live test. Our page leaves the channel on the event, and a new join is
refused by mock_draft_topic_open. Supabase's Realtime Authorization guide says policies are cached for
the connection, are checked again only on a join or when a new token is sent, and that the client is
disconnected when its token expires. So the limit is the life of the access token the person holds:
one hour by default. This project's own setting was not read.

Ruling: acceptable. It is listening only, it needs a changed browser, it ends by itself, and the
person was in the room a moment before. Supabase gives no call to drop one listener. The full fix is a
random channel key on the room, used in the topic and changed at each removal. Every other browser
would then have to join again in the middle of a draft, which is a worse trade. Write the one hour
limit in the 0469 or 0481 header notes.

### R6. Staff who were removed: right to let them in, but it is not "moderate only" as the comment says

Where: access.ts lines 18 to 20 and 48. Ruling: keep the decision. An owner must not be able to shut
out moderation by removing a moderator.

Enforced: no team, no chat line, no live channel, no heartbeat mark. Not enforced: staff with
mock_draft.manage_rooms can still pause, resume and close the room, which is their job and should stay.
Any removed staff member can also still save a queue and a list order, which are drafting tools.

Fix: in setQueue and setOrder, after openRoom, add
if (access.data.removed) return refuse("not_in_room"). Leave setViewSettings alone, because the
announcement settings are how staff read the room. Change the comment to "look, moderate, and with
manage_rooms pause, resume and close".

### R7. The privacy page says a removal is stored, but not how long or what deletion does

Where: app/privacy/page.tsx lines 813 to 835. What was added is true and shows only while mock drafts
are on. Missing: how long it is kept, and what happens when the account is deleted.

Fix: in the kept list, "record of changes, who the room owner removed, and your choices and last
visit". In the deletion item add: "The record that a room owner removed you is deleted. If you removed
someone, that record stays without your account on it." Lines 271 to 273 also need wrapping again.

### R8. removed_by is stored and never read

Where: 0481 line 24. No code reads it, and mock_draft_room_events already records the owner who did it
("seat.open" with actor_id). It is one more account id kept with no end date.

Fix, with R1's migration while the table has 0 rows: drop the column and its index, take it out of the
insert, and remove the second sentence from R7 and the line in removals.test.ts. Keeping it to match
mutes.muted_by is also defensible. The lead decides.

### R9. A short failure of the switch reads as "order not available"

Where: app/mock-draft/actions.ts line 28. A failed read gives a plain refusal and nothing is cached, so
no draft ends. Use requireMockDraftSettings inside the existing try, so that the failure is also logged
by the catch. The member sees the same sentence.

### R10. The removal rule is tested as text only

Where: lib/mock-draft/server/removals.test.ts. The tests check that the migration files contain the
calls. The paused and finished states were checked in the database with a row put in by hand, not with
a real removal. Fix: in the begin and rollback run for R1, remove a person while the room is paused,
then finish the room in the same transaction and repeat the four refusals.

## Answers to the brief

1. Ways back in. Every room route goes through openRoom, or for the heartbeat through the database
   check, and is refused in every state. Hand-over needs a seated person, and a removed one cannot be
   seated: both functions hold the room lock. Account deletion hands a room only to a seated person.
   Run it again is refused for the old room and a new room is open to them. The share routes need a
   team in a finished room, which a removed person cannot have. Left over: R4 and R5.
   Live database, read only: RLS on; one policy, mock_draft_removals_service_role_all, for
   service_role; no table rights for anon or authenticated; the access matrix is in the file; all six
   function bodies match the file by md5; the four room functions are executable by service_role only;
   the helper by no API role; mock_draft_topic_open by authenticated only, as 0469 explains. The
   generated types match the table and the helper. The table has 0 rows.
2. The race: R1.
3. Staff: R6, keep.
4. Same answer as no such room: status, body and headers match on the routes, apart from the 429 in
   R4. The results page and the room page show the same general notice. The removed person's screen
   says one line and puts focus on the heading, by reading the code. No browser was used. The live
   event gives the name of the owner who acted, which was already on their screen, and no one else's.
   The dialog wording is in R3.
5. Data: room_id and member_id cascade and removed_by is set to null, all three confirmed live. No
   foreign key from a mock draft table to auth.users can block a deletion, and the "leave" step of
   account deletion writes no removal row. An owner's removal at the same instant fails on the foreign
   key and changes nothing. Rooms with picks are never deleted, so their removal rows stay until the
   account goes: R7. No delete was run.
6. Settings read: the room page and the results page throw, both pictures answer 503 with no-store, and
   the routes answer 503, which the browser tries again. It cannot advance a draft twice: a pick is
   made only when the expected pick number matches under the room lock, and the check fails before any
   change is made. It cannot stall one beyond the outage: the browser asks again every 2 to 3 seconds,
   every 10 after five failures, and the worker runs again the next minute. Left over: R2 and R9.

## Checks

- npx tsc --noEmit -p . : exit 0.
- npx eslint --max-warnings 0 on lib/mock-draft, app/mock-draft, app/api/mock-draft, app/privacy,
  app/api/og/page/[key], components/mock-draft and lib/account-deletion: exit 0.
- npx vitest run on the named folders and the guard, naming and migration tests: 102 files, 1882
  passed, 8 skipped, 0 failed.
- Not checked: a live Realtime listener after removal, the token lifetime setting, a screen reader or
  browser pass, and a real account deletion.
