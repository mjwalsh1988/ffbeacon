# MD-T135 and MD-T136 review (2027-01-01)

Must-fix findings: none. High: none.

## Medium

### M1. A failed delete is never shown on screen (recommended, not must-fix)

- Where: app/admin/mock-draft/rooms/rooms-table.tsx lines 56 to 65.
- What: every result goes only to the announcer, whose two regions are sr-only
  (components/admin/admin-controls.tsx lines 79 to 88).
- Failure case: the connection drops during a delete. The row leaves, then comes back with no
  visible text. A sighted admin is not told that the delete may have gone through and that the
  page should be reloaded. A screen reader user who cut the speech off has to hunt for the
  hidden text above the table.
- Fix: keep the last error in state and show it as plain text above the table (text-signal-danger,
  no live role, so it is not announced twice). Clear it when the next delete starts. The Chat
  reports table has the same gap and could take the same fix later.

### M2. The confirm does not say that abuse reports are deleted (recommended, not must-fix)

- Where: app/admin/mock-draft/rooms/rooms-table.tsx lines 133 to 136.
- What: the function deletes every report about the room's messages, waiting or handled. The
  dialog covers this only with "all other records".
- Failure case: an admin deletes a room that has a waiting abuse report. The report and the
  reported message vanish from Chat reports with no warning, and nothing can bring them back.
- Fix: name them: "The room, its picks, teams, chat messages, chat reports and all other records
  are removed permanently. This cannot be undone." Update the words in rooms-table.test.tsx
  line 108. "Teams" is also the word the rest of the feature shows, where this says "seats".

## Low

### L1. A late failure can pull focus away

- Where: app/admin/mock-draft/rooms/rooms-table.tsx line 63.
- Failure case: the admin confirms a delete on a slow connection and moves on, for example to
  the page links. The delete fails some seconds later and focus jumps back to the returned
  row's Delete button.
- Fix: move focus back only if it is still on the element the delete moved it to, or on the
  body. The announcement already names the room.

## Checks

- Database, one begin and rollback call: two rooms, each with a seat, pick, message, report,
  event, pool, member view, mute, removal and share, plus nine rate limit rows. After deleting
  the first room, all nine of its child tables and its reports were at 0 and the second room's
  rows were all still there. Its four mock draft limit rows were gone. The five others stayed:
  two for the other room, two of another feature holding the same room id, and one plain
  mock-draft-read row. A second call returned no row. Execute is false for anon and
  authenticated, true for service_role. A read afterwards found no test rows left.
- The build report's own rollback SQL does not run: a seat with is_computer false has to have a
  null cpu_plan, and the column defaults to mix. The first attempt here copied that line and
  failed on mock_draft_seats_plan_check. Use is_computer true with cpu_plan 'mix'.
- The live function matches the migration file, search_path is empty, and every foreign key to
  a room, seat or message was read from pg_constraint.
- MD-T135: no leftover 3 or 8 second choice in code, SQL, tests, the plan or the design spec. The
  plan's dated note and the refusal test name the old values on purpose. The database accepts
  0 to 60. No rooms exist, so none holds an old speed.
- vitest on lib/mock-draft, components/mock-draft, app/admin/mock-draft and the nav tree: 155
  files, 2634 passed. A second run with the guard, naming and nav tests: 34 files, 193 passed.
- npm run lint: clean. npx tsc --noEmit: clean, with the regenerated types in the tree.

## Not checked

- The page in a browser or with a screen reader. The table tests replace the confirm dialog with
  a stub, so Escape and the return of focus after Cancel were checked by reading
  components/confirm-dialog.tsx only.
- A real delete while people are in the room. Read in code: a missing room is answered with
  room_closed, and the room page then stops its timers and leaves the channel.
- The build, as asked.
