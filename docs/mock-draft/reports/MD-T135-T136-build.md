# MD-T135 and MD-T136 build report (2027-01-01)

## Waiting for the lead

1. Apply supabase/migrations/0488_mock_draft_delete_room.sql (apply_migration, name
   mock_draft_delete_room). It is one new function. Until then the Delete button answers
   "The room was not deleted. Try again." and nothing is deleted.
2. Regenerate lib/database.types.ts (generate_typescript_types, extract .types, format).
   Then run npm run typecheck. Before that it fails with three errors, all in
   lib/mock-draft/server/admin-rooms.ts (lines 123, 129, 130), all from the missing type.
3. Run the rollback test below once. The function has never run.

No migration is needed for MD-T135, so 0488 belongs to MD-T136.

## MD-T135: computer pick speed

Choices are now Instant, 2 seconds and 5 seconds. The default was 3, so it is now 2.

Where the speeds were found and changed:
- lib/mock-draft/types.ts: CPU_SPEED_OPTIONS. settings.ts checks against this list and
  owner-controls.tsx draws its select from it, so neither file needed a change.
- lib/mock-draft/kinds/dynasty-startup.ts: the default (this was not in the brief).
- components/mock-draft/setup/setup-form.tsx: the tile words "2 seconds", "5 seconds".
- lib/mock-draft/room-fixtures.ts and lib/mock-draft/server/test-client.ts: test rooms.
- Tests: run-again, advance, settings (new case: 0, 2, 5 pass and 1, 3, 8 are refused),
  accessibility, clock-band, owner-controls, setup-form.
- docs/mock-draft/mock-draft-plan.md section 6: table row and the dated note.
- docs/mock-draft/design-spec.md: two lines that stated the old words.

Looked at, nothing to change:
- lobby.tsx, clock-band.tsx and advance.ts use whatever number the room holds.
- The API schema takes 0 to 60, and the settings rules then refuse anything off the list.
- Admin settings have no speed in them, in code or in the mock_draft_settings row.
- Database: the column has a 0 to 60 check and no default. mock_draft_int_clock_ms,
  mock_draft_int_settings, mock_draft_edit_lobby and mock_draft_create_room only pass the
  number on. None holds 3, 8 or a list.
- Other 3 second values (room polling, lost connection notice, pick moment) are not the
  computer speed. Older reports and the load test report keep the old numbers as history.

## MD-T136: admin delete of a room

Page /admin/mock-draft/rooms, linked beside Chat reports on the mock draft settings page
and listed in the admin menu after the chat reports. 50 rooms a page, newest first, ordered
by created time then id, with exact head counts for the total and for each room's picks. It
uses the same stacked table, pager, confirm dialog and live region as the reports page.

Delete flow: the button is named "Delete room NAME, code CODE". The confirm opens with
focus on Cancel. Escape or Cancel puts focus back on the button. After a confirm the row
leaves at once and focus goes to the next row's Delete button, then an earlier one, then the
page heading. "Deleted room NAME." is announced politely when the server answers. On a
failure the row and focus come back and the reason is announced.

Server action: requireAdmin from the session, then the uuid check, then one call to
mock_draft_delete_room.

Tables that reference a room (checked in pg_constraint on the live database):

| Table | How it goes |
| --- | --- |
| mock_draft_picks | Deleted by the function first. Keys to the room and the team are RESTRICT |
| mock_draft_rooms | Deleted by the function. Stored results and grades are a column on it |
| mock_draft_seats | Cascade from the room |
| mock_draft_room_pools | Cascade from the room |
| mock_draft_member_views | Cascade. Holds queues, list settings and last seen |
| mock_draft_messages | Cascade from the room |
| mock_draft_message_reports | Cascade from the message |
| mock_draft_mutes | Cascade from the room |
| mock_draft_removals | Cascade from the room |
| mock_draft_room_events | Cascade from the room |
| mock_draft_shares | Cascade from the seat. The public card link then finds nothing |
| rate_limit_hits | No key. Deleted by the function, see below |

- rate_limit_hits holds the room id in two places. Team limits end the bucket with it
  (mock-draft-live-seat, mock-draft-lobby-seat). The chat and clock limits for a whole room
  hold it in the key as "room:ID", which the brief did not list. Both are deleted.
- Past mocks are read from the rooms and seats, so there is no separate row.
- mock_draft_public_boards and mock_draft_settings do not point at rooms and are untouched.
- Abuse reports: the schema deletes them with their message. Every report about the room,
  waiting or handled, is gone for good and leaves the Chat reports page.

Log: role_audit is only for role changes and signal_check_audit_log only for that tool.
The room's own event log goes with the room. So no table records the delete. The server log
gets one line with the admin's account id, the room and the counts removed.

What people in the room get (read in code, not tried in a browser):
- No live event is sent for a delete. The next request finds no room and the server answers
  room_closed. That request is the clock nudge (within seconds in a running draft), a poll
  (3 seconds without a live channel) or the heartbeat (30 seconds at most otherwise).
- The page then stops every timer, leaves the channel and shows the notice "You cannot open
  this room", with focus on it. Nothing throws or loops, so nothing was changed.
- The results page shows the same notice on a reload. The server side of a running draft
  (advance.ts) ends or logs one failure.

## Files

Created:
- supabase/migrations/0488_mock_draft_delete_room.sql
- lib/mock-draft/server/admin-rooms.ts and admin-rooms.test.ts
- app/admin/mock-draft/rooms/page.tsx, page.test.tsx, rooms-table.tsx,
  rooms-table.test.tsx, actions.ts, actions.test.ts

Changed for MD-T136: app/admin/mock-draft/page.tsx,
app/admin/mock-draft/reports/links.test.tsx, lib/nav-tree.ts.
Changed for MD-T135: the files listed in that section.
progress.md was already changed before this work and was not touched.

## Decisions where the brief was silent

- If one owner's name cannot be read, that row says "Name could not be read" and the list
  still shows.
- A delete of a room that is already gone keeps the row away and says so.
- While one delete runs, pressing another Delete says to wait.
- A running draft gets one more line in the confirm: "This draft is running right now."

## Checks

- vitest on all mock draft, admin mock draft and nav tests: 167 files, 3240 passed, 8
  skipped. page.test.tsx was written after that run.
- vitest on the rooms page tests and every guard and naming test: 16 files, 109 passed.
- npm run typecheck: fails only on the missing function type, as above. With the function
  added by hand to a copy of the types outside the project, the page and action compile.
- eslint on the touched code: no errors or warnings.

## Not verified

- The SQL function: not applied, never run.
- The page in a browser or with a screen reader, and a real delete while people are in the
  room.
- The full gate and the build, as asked.

## Rollback test for after the migration

Every figure in the answer should match: 1 pick, 1 seat, 1 message, 1 report removed, then
left = 0. It keeps nothing.

```sql
begin;
create temp table t_out (what text, got text) on commit drop;
do $$
declare
  r uuid := gen_random_uuid();
  m uuid := gen_random_uuid();
  x record;
  n bigint;
begin
  insert into public.mock_draft_rooms (id, share_code, name, draft_kind, format_slug, teams, rounds, lineup,
    draft_order, seat_order, cpu_autopick, cpu_pick_speed_seconds, rookie_picks, rookie_rounds, watch, chat)
  values (r, 'zzdeltest1', 'Delete test', 'dynasty-startup', 'dynasty-ppr-sflex', 10, 10,
    '{"QB":1,"RB":2,"WR":3,"TE":1,"FLEX":1,"SUPER_FLEX":1,"K":0,"DEF":0}', 'snake', 'manual', true, 2, false, 1, 'anyone', true);
  insert into public.mock_draft_seats (room_id, seat, is_computer) values (r, 1, false);
  insert into public.mock_draft_picks (room_id, pick_no, round, seat, seq, made_by, rookie_class_year)
  values (r, 1, 1, 1, 1, 'computer', 2027);
  insert into public.mock_draft_messages (id, room_id, body) values (m, r, 'hello');
  insert into public.mock_draft_message_reports (message_id) values (m);
  insert into public.rate_limit_hits (bucket, key)
  values ('mock-draft-lobby-seat:' || r, 'user:test'), ('mock-draft-chat-room', 'room:' || r);
  select * into x from public.mock_draft_delete_room(r);
  insert into t_out values ('removed', x::text);
  select (select count(*) from public.mock_draft_rooms where id = r)
       + (select count(*) from public.mock_draft_picks where room_id = r)
       + (select count(*) from public.mock_draft_seats where room_id = r)
       + (select count(*) from public.mock_draft_messages where room_id = r)
       + (select count(*) from public.mock_draft_message_reports where message_id = m)
       + (select count(*) from public.rate_limit_hits where bucket like '%' || r or key = 'room:' || r)
    into n;
  insert into t_out values ('left', n::text);
  select count(*) into n from public.mock_draft_delete_room(r);
  insert into t_out values ('second call rows, want 0', n::text);
end $$;
insert into t_out
select role || ' may execute', has_function_privilege(role, 'public.mock_draft_delete_room(uuid)', 'execute')::text
  from unnest(array['anon', 'authenticated', 'service_role']) role;
select * from t_out;
rollback;
```
