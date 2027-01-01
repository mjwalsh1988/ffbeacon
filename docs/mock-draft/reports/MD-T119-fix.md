# MD-T119 fix: review findings R1 to R10

All ten are resolved. None was judged wrong.

## Applied to the database (project cilvpyivysjxpxbudkfa)

Two migrations, so that no call from the running code ever failed:

- 0482_mock_draft_open_expected_member. Drops mock_draft_vacate_seat and creates it with
  p_expected_member_id, in one migration. It still accepted a call without the member, because the
  running code sent none. Also drops the index mock_draft_removals_removed_by_idx and the column
  mock_draft_removals.removed_by (R8). The table had 0 rows.
- 0483_mock_draft_open_needs_expected_member. Applied after the new openSeat was saved. "open"
  without the member is now an error.

The first approval request for 0482 expired and was sent again.

Confirmed with read-only queries: one form of the function exists, its body matches file 0483 by md5,
service_role may execute it, anon and authenticated may not. RLS is on and the one policy is unchanged.
lib/database.types.ts was regenerated.

Tested in one transaction that was rolled back, on a copy of a paused room with real accounts:

- The owner saw B, but A has the team: seat_moved, 0 removal rows, seat unchanged.
- Nobody named: error. Not the owner: not_owner. Seat already empty: seat_empty.
- The right person, room paused: ok, 1 row, seat empty. This was a real removal (R10).
- The removed person is then refused a team, a heartbeat, a chat line and the live channel, while
  paused and again after the room is finished.
- Another person could still listen, write, beat, leave and come back, and leaving wrote no row.

Afterwards the table has 0 rows and the test room does not exist.

## Findings

- R1: as above. openSeat refuses an unknown seat, an empty seat and another name before the database is
  asked, and sends the member the owner saw. The owner reads "Someone else has that team now. Check the
  teams and try again."
- R2: both pages use requireMockDraftSettings, so a failed read goes to the error page.
- R3: dialog title "Remove Sam from the room?", button "Remove Sam", row button "Remove from room". The
  owner may change the row label. too_many_people has the reviewer's sentence.
- R4: the heartbeat claims its slot before the room is looked up.
- R5: accepted. The reason and the one hour limit are in the header comment of 0481.
- R6: removed staff cannot save a queue or a list order. Announcement settings still save.
- R7: the privacy page lists removals among what is kept, and says the record is deleted with the
  account. Shown only while mock drafts are on. The page date is unchanged.
- R8: removed_by is dropped, as the review's fix says. mock_draft_room_events still records who did it.
  The privacy sentence about removing someone else is left out, because that id is no longer stored here.
- R9: a failed switch read in actions.ts is logged by the existing catch.
- R10: done in the transaction above.

## Beyond the review

- setup-form.tsx gave the same advice as R3 ("or open a seat first"). It now says "or ask someone to
  leave their team first".
- In the room controls the hidden text after the row button is ": Jo", not " for Jo". "Remove from
  room for Jo" reads wrongly aloud.

## Known limit, accepted by the review

Two people with the same shown name who swap while the owner's screen is behind cannot be told apart.

## Files

- Created: supabase/migrations/0482_mock_draft_open_expected_member.sql,
  supabase/migrations/0483_mock_draft_open_needs_expected_member.sql, this report.
- Changed, comment only: supabase/migrations/0481_mock_draft_removals.sql.
- lib/database.types.ts
- lib/mock-draft/server: seats.ts, member-view.ts, access.ts, results.ts, room-service.test.ts,
  removals.test.ts
- app/mock-draft: new/page.tsx, new/page.test.tsx, actions.ts, actions.test.ts
- app/tools/mock-draft: page.tsx, page.test.tsx
- app/privacy: page.tsx, page.test.tsx
- app/api/mock-draft/snapshot-privacy.test.ts
- components/mock-draft: lobby/lobby.tsx, lobby/lobby.test.tsx, lobby/seat-row.tsx,
  owner/owner-controls.tsx, owner/owner-controls.test.tsx, setup/setup-form.tsx, setup/setup-form.test.tsx

## Checks

- npx tsc --noEmit -p . : exit 0.
- npx eslint --max-warnings 0 on lib/mock-draft, app/mock-draft, app/api/mock-draft, app/tools/mock-draft,
  app/privacy, components/mock-draft: exit 0.
- vitest on the named folders and the guard, naming and migration tests: 171 files, 3406 passed, 8
  skipped, 0 failed.
- The changed tests ran before the fix and 33 failed. Two limits on that: the new/page.test.tsx and
  actions.test.ts failures came from the mock no longer having the old function, and the R9 logging test
  passed for the same reason. So those two files did not show the old fault itself.
- The dev server answers 200 for /tools/mock-draft and /privacy.
- Not run: a browser or screen reader pass, a live listener after removal, a real account deletion.

## Browser steps, with two accounts

1. Lobby, as owner: press "Remove from room" on the other person's row. Read the title, the text and the
   button. Confirm. The other screen changes at once.
2. Live draft, Room controls: the same. Check the row at 360 px and that the button is read as "Remove
   from room: Sam".
3. With the dialog open, have the other person leave and a third person sit down. The dialog closes and
   nobody is removed.
4. In the lobby settings, choose fewer teams than there are people. Read the sentence.
5. /privacy with mock drafts on: read the two mock draft items under "How long we keep it".
