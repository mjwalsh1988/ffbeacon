# MD-T119 build: permanent removal, and a failed settings read is not "not found"

## Applied to the database

Migration 0481_mock_draft_removals (applied with apply_migration, project cilvpyivysjxpxbudkfa).
Additive.

- New table mock_draft_removals (room_id, member_id, removed_by, created_at). RLS on, one policy
  mock_draft_removals_service_role_all, no rights for anon or authenticated.
- mock_draft_vacate_seat writes the row in the same transaction when the owner opens another
  person's team. Leaving a team, or an owner opening their own, writes none.
- mock_draft_claim_seat, mock_draft_post_message and mock_draft_heartbeat answer removed_by_owner.
  mock_draft_topic_open answers false. New internal helper mock_draft_int_is_removed, which no API
  role may execute.

Checked with read-only queries: the policy, RLS, the table grants, the foreign keys, and the md5 of
all five replaced function bodies against the file. The four room functions are executable by
service_role only. mock_draft_topic_open stays executable by authenticated only, the exception that
0469 explains.

Checked in transactions that were rolled back, with real accounts:

- Lobby and live: seated, removed by the owner, then refused a team, a heartbeat, a chat line and the
  live channel. In the lobby case watching was open to anyone.
- Paused and finished: the removal row was put in by hand, then the same four refusals.
- Another member in the lobby still listened, wrote, left and came back. A system chat line still
  saved. A non-owner's attempt to open a team was refused and wrote no row.
- anon and authenticated were refused (42501) on select, insert and update of the table, and on the
  helper, heartbeat and vacate functions.

After the tests the live table has 0 rows. lib/database.types.ts was regenerated.

## Task 1, in the code

- openRoom refuses a removed person in every room state, so every room route does. A failed removal
  read is "failed", never a way in. The routes answer the same 404 bytes as for no such room, and a
  test walks every room route to prove it. The results page and "Run it again" do the same.
- The 10 minute block is gone. The lobby and live seat limits stay.
- On the removed person's screen a live event ends the room at once: the channel closes, the line
  "The room owner removed you from this room." is spoken once, and focus goes to the heading "You were
  removed from this room". Someone who missed the event gets the general notice, which now lists
  removal as a possible reason.
- The owner's confirmation, in the lobby and in the room controls: "This removes Sam from the room
  permanently. They cannot come back, even with the link." and then who drafts the team.
- Privacy page: two additions inside the mock draft block. The page date is unchanged.
- Account deletion and room cleanup needed no code: both foreign keys cascade. This was confirmed from
  the live constraints and a test on the migration file, not by running a delete.

## Task 2

New requireMockDraftSettings throws when the read fails. The room page and the results page go to the
error page. The results picture and the invite preview picture answer 503 with no-store. The tests
were run first and failed with 404 or not found, then passed.

Also changed, beyond the three named places: the room API routes. They answered 404 for the same
failure, which ended a live draft on screen. They now answer 503, and the browser tries again.

## Decisions where the plan was silent

- Staff with mock_draft.manage_rooms or mock_draft.moderate_chat can still open a room they were
  removed from, so an owner cannot lock moderation out. They get no team, no writing and no live
  channel; their page polls.
- The button still says "Open this seat". Only the dialog and the help text say it is permanent.

## Limits

- Supabase checks a live channel when it is joined and when the token is refreshed. Our page leaves at
  once, but a changed browser could keep receiving events on a channel it had already joined until
  then. That comes from how Realtime works and was not measured here.
- The server checks the name on the owner's screen just before the database call, not inside it. If
  the person left and someone else sat down in that moment, the wrong person would be removed. The
  window is very short, but the result is now permanent. Closing it takes a database function that is
  told which person to expect.
- /mock-draft/new and /tools/mock-draft still answer not found when the settings read fails. They were
  not in the brief.

## Undoing a removal by hand (not run)

    delete from public.mock_draft_removals
    where room_id = (select id from public.mock_draft_rooms where share_code = 'THE CODE')
      and member_id = 'THE ACCOUNT ID';

The person can then open the link and take an open team.

## Files

Created: supabase/migrations/0481_mock_draft_removals.sql, lib/mock-draft/server/removals.ts,
lib/mock-draft/server/removals.test.ts, this report.

Changed in lib/mock-draft/server: access.ts, chat.ts, cleanup.ts (comment), limits.ts, member-view.ts,
read-room.ts, results.ts, run-again.ts, seats.ts, test-client.ts, room-service.test.ts.

Changed in lib/mock-draft: announce-lines.ts, announce-lines.test.ts, room-session.ts, room-store.ts,
room-store.test.ts, settings-store.ts, settings-store.test.ts.

Changed elsewhere in lib: account-deletion/delete-account.ts (comment), database.types.ts.

Changed in app: api/mock-draft/route-kit.ts, api/mock-draft/routes.test.ts,
api/mock-draft/snapshot-privacy.test.ts, api/mock-draft/[code]/chat/routes.test.ts,
api/og/page/[key]/route.tsx and its test, mock-draft/[code]/page.tsx and its test,
mock-draft/[code]/results/page.tsx and its test, mock-draft/[code]/results/image/route.tsx and its
test, privacy/page.tsx and its test.

Changed in components/mock-draft: lobby/lobby.tsx, lobby/lobby.test.tsx, owner/owner-controls.tsx,
owner/owner-controls.test.tsx, room/room-client.tsx, room/room-client.test.tsx, room/room-notices.tsx.

## Checks

- npx tsc --noEmit: exit 0. npx eslint on the changed folders and files with --max-warnings 0: exit 0
  (lib/database.types.ts was not linted).
- vitest on the named folders, the guard, naming and migration tests, lib/security and
  lib/permissions: 181 files, 3499 passed, 8 skipped, 0 failed.
- The dev server answers 200 for a room address and for the invite picture.
- Not run: a browser pass, the build, the full test run.

## For the browser check, with two accounts

1. Lobby: the owner opens the other person's seat. Read the dialog. The other screen changes at once,
   says the sentence once, and focus is on the heading.
2. The removed person opens the invite link again: "You cannot open this room". The same after the
   draft starts, and on the results page.
3. The same in a live draft, from Room controls. Check the help text under the button at 360 px.
4. A third person can still take the opened team.
5. "Run it again" makes a new room that the removed person can join.
