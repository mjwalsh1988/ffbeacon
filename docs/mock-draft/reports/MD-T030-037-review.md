# MD-T030 to MD-T037 review: mock draft tables

Nine findings: 0 high, 4 medium, 5 low. Every SQL fix is additive. None needs a
destructive statement.

## State of the fix SQL

Nothing here is applied. All of it ran together in one rolled-back call and did
what it should (results are under each finding), except the comment and revoke
lines, which were left out of that call.

## Findings

### M1 (medium) The computer weights frozen at the start have no home

- Where: 0457, mock_draft_rooms. Read with lib/mock-draft/cpu-plans.ts:44-54.
- Wrong: resolveRoomCpu says to store its result at room start. There is no
  column for the weights.
- Failure: an admin changes a weight mid-draft. Later computer picks use the new
  number, and a replay of the draft gives different picks.
- Plans need no new column: mock_draft_seats.resolved_cpu_plan holds them per
  seat. The start function must fill it for every computer seat.
- Fix, additive. Tested: a start without weights was refused, one with them
  worked.

```sql
alter table public.mock_draft_rooms
  add column if not exists cpu_weights jsonb,
  add constraint mock_draft_rooms_cpu_weights_check
    check (
      (cpu_weights is null or jsonb_typeof(cpu_weights) = 'object')
      and (status = 'lobby' or cpu_weights is not null)
    );
comment on column public.mock_draft_rooms.cpu_weights is
  'The full merged weights, frozen when the draft starts. Null in the lobby. Plans are in mock_draft_seats.resolved_cpu_plan.';
```

  The start function must set cpu_weights in the same statement as the status.

### M2 (medium) The Shift and R setting has no home

- Where: 0460, mock_draft_member_views. Read with
  lib/mock-draft/announce-settings.ts (shortcut, default true).
- Failure: a member turns the shortcut off because it clashes with their screen
  reader, reloads, and it is on again.
- Fix, additive. Tested: a new view row gets true.

```sql
alter table public.mock_draft_member_views
  add column if not exists announce_shortcut boolean not null default true;
comment on column public.mock_draft_member_views.announce_shortcut is
  'Whether Shift and R reads the room aloud for this member.';
```

### M3 (medium) A deleted staff member's name stays in other members' views

- Where: 0460, imported_label.
- Wrong: a staff board label such as "Michael's Rankings" is copied to every
  member who imports it. Deleting that account clears order_board_id but keeps
  the label.
- Confirmed in a rolled-back call: after the publisher was deleted, all five
  views of the other member still held "Alice rankings".
- Fix, additive. Tested with the update the foreign key makes, not with a real
  board delete: the label became "Imported rankings".

```sql
create or replace function public.mock_draft_member_views_forget_board()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.order_board_id is not null and new.order_board_id is null
     and new.imported_label is not null
     and new.order_id = old.order_id
     and new.imported_at is not distinct from old.imported_at then
    new.imported_label := 'Imported rankings';
  end if;
  return new;
end;
$$;
revoke execute on function public.mock_draft_member_views_forget_board()
  from public, anon, authenticated;
create trigger mock_draft_member_views_forget_board
  before update of order_board_id on public.mock_draft_member_views
  for each row execute function public.mock_draft_member_views_forget_board();
```

  For this to work, the app must keep order_board_id for as long as it keeps the
  import, also when the member switches to another order. A member who deletes
  their own board also gets the plain label. Unpublishing alone changes nothing.

### M4 (medium) Two kinds of room can sit open forever

- Where: 0457, mock_draft_rooms_due_idx and the retention rules. The schema
  allows both. The fix is mostly in MD-T038, MD-T042, MD-T044 and MD-T045.
- Expired deadline with CPU autopick off: nobody is picked for, so the deadline
  stays in the past. That room is first in the due index on every worker run,
  and enough of them fill a limited batch and hold up healthy rooms.
  Fix: when a person's time runs out and autopick is off, clear
  pick_deadline_at under the room lock. No SQL needed.
- Paused room with picks: plan 8.4 closes idle rooms only when autopick is off.
  A room paused by an owner who never returns, or whose account was deleted,
  stays open. Its chat is never deleted and it counts toward the owner's limit
  of 3. Fix: the cleanup job also closes paused rooms with no activity for 24
  hours. The plan does not say this, so the lead should confirm it.
- Supporting index, additive. Without it that job scans every finished room,
  and those are kept forever. Tested: it can be created.

```sql
create index if not exists mock_draft_rooms_open_idle_idx
  on public.mock_draft_rooms (last_activity_at)
  where closed_at is null and status <> 'complete';
```

### L1 (low) A lineup with bad counts is accepted

- Where: 0457, lineup check. It checks that the keys exist, not their values.
- Confirmed in a rolled-back call: QB "x", RB -1 and WR null were accepted.
- Fix, additive. Tested on QB: "x", -1, null, 1.5 and 10 were refused, 9 was
  accepted.

```sql
alter table public.mock_draft_rooms
  add constraint mock_draft_rooms_lineup_counts_check
  check (not jsonb_path_exists(
    lineup,
    '$.* ? (@.type() != "number" || @ < 0 || @ > 9 || @.floor() != @)'
  ));
```

### L2 (low) pick_seq and version can be lowered

- Where: 0457. The column comment says pick_seq only goes up. Nothing holds it.
- Confirmed in a rolled-back call: pick_seq was set back to 0. If its picks had
  also been removed, cleanup would then treat the room as unused.
- Fix, additive. Tested: lowering pick_seq was refused, raising both worked.

```sql
create or replace function public.mock_draft_rooms_counters_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.pick_seq < old.pick_seq or new.version < old.version then
    raise exception 'mock draft counters only go up' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.mock_draft_rooms_counters_guard()
  from public, anon, authenticated;
create trigger mock_draft_rooms_counters_guard
  before update of pick_seq, version on public.mock_draft_rooms
  for each row execute function public.mock_draft_rooms_counters_guard();
```

### L3 (low) picked_at can disagree with seq

- Where: 0459, picked_at default now().
- Wrong: now() is the start of the transaction, before the wait for the room
  lock. A call that waited can get a higher seq and an earlier time.
- Fix, additive. Tested: the statement runs.

```sql
alter table public.mock_draft_picks
  alter column picked_at set default clock_timestamp();
```

  MD-T038 must also read clock_timestamp() after taking the room lock for every
  picked_at, deadline and "has it passed" check.

### L4 (low) Deleting an account during the start can leave an unsettled plan

- Where: 0458, mock_draft_seats_forget_member. It reads the room status without
  a lock. Found by reasoning, not by a test.
- Failure: the trigger reads "lobby" while the start is committing. The seat
  ends up as a computer team in a live room with plan mix and no resolved plan.
- Fix, no SQL: the start function locks the room row, then all its seat rows
  (select ... for update), then reads them. The drafter also treats a null
  resolved plan as balanced.

### L5 (low) System chat lines can hold a deleted member's name

- Where: 0461, body. The rule to name people by seat is written only for room
  events (0462). Plan 12.6 puts owner actions in the chat too.
- Failure: "Jo was muted" stays after Jo's account is deleted.
- Fix, no SQL: system lines name a team by seat number. Binds MD-T038 and
  MD-T041.

## Rulings on the builder's choices

- Typed setting columns, wide number bounds, no stored source league, null
  tray_stop, last_seen_at on views, adp_as_of as a date (the loader's own test
  returns a date): accepted.
- Restrict on player deletes: accepted. A search of the code found no player
  delete.
- Room name reset when the creator or owner is deleted: accepted. After a
  handover it can also reset a name the new owner typed.
- Share codes made by the app: accepted. On a unique violation of share_code it
  must make a new code and try again.
- Deferrable seat constraints: accepted. A conflict target of (room_id, seat)
  works. For one seat per member, check under the room lock.
- Computer on the clock with no deadline: accepted. The due index covers open
  live rooms with a null deadline, so the worker can find them.
- Question on edits after the last pick: owner edits should stop at the last
  pick. The owner's answer in 21.2 deletes the pool when the draft ends.

## Notes for later tasks

- New functions in public get execute for anon and authenticated by default on
  this project. Every MD-T038 function must revoke from all three roles by name.
  The Realtime helper is the one exception and keeps authenticated.
- The limits of 3 open rooms and of rookie picks are not in the schema. Count
  rookie picks under the room lock. Serialize room creation per member, for
  example with an advisory lock.
- rookie_pick_values is typed number[], but its entries can be null. Read it as
  an array of number or null.

## What was tested

- Live catalog: RLS on and one service role policy on all 11 tables. Only
  postgres and service_role hold grants. The three trigger functions set
  search_path, are not security definer, and give no execute to public, anon or
  authenticated. Every time column is timestamptz. No column is citext.
- One rolled-back call with made-up accounts and rooms: deleting an auth user
  worked with that member in lobby, live, paused, complete and closed rooms.
  Seat names, badges, team names and keys, chat names, room names, their own
  views and their public board were cleared. A room with picks refused deletion,
  and an unused one was deleted. Pick 480, a 60 emoji name and reopening a
  finished room worked. Pick 481 was refused.
- A second rolled-back call for the fix SQL, as above.
- The row types in lib/database.types.ts match the live columns.

## Unfinished

- Races were reasoned about, not run with two sessions. MD-T038 needs that test.
- The account deletion test ran as postgres, not through the auth service.
- Index use was read from the definitions. No query plan was run.
- lib/mock-draft/types.ts changed during this review. Its fields were compared
  as they were before that change.

## What delayed this review

The fix test first expired after 10 minutes waiting for a confirmation. It was
sent again after the owner's message and ran. That accounts for 10 minutes. I
have no record of what took the rest of the hour.
