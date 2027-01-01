# MD-T038 and MD-T039 review: draft functions, live channel policy, race check

This is a reading review. No function was run and nothing was written to the
database, so no behavior below is proven, by the builder or by me. What must be
run is under "Morning run list".

Read-only checks made: the source of all 36 live functions is identical to 0468
and 0469 (hash of each body), grants and search_path were read from pg_proc, the
policy from pg_policies, realtime.send and realtime.topic from their live source,
and the order account deletion touches the tables from pg_trigger. There are 0
rooms and 0 picks today.

0 high, 5 medium, 11 low.

How to ship the fixes: 0471 is not applied, so edit it in place for M1. Put every
other SQL fix in one new file with the next free number. Each fragment below goes
into the full 0468 body of the named function, as create or replace. That keeps
the grants, but repeat the revoke and grant lines as 0471 does.

## Medium

### M1. 0471 is not complete: the "last made" order is not safe, and the browser cannot name the last pick

0471 line 47, 0468 lines 526 to 545, 0459 (created_at default).

Two faults:

1. 0471 orders by created_at. Its default is now(), the time the transaction
   started, before the room lock. A commit that waited for the lock can hold an
   earlier time than the pick that went in before it. The behavior test cannot see
   this: it runs in one transaction, so every row has the same created_at and only
   the pick_no tie-break decides.
2. Undo now answers pick_moved unless the browser names the right pick, but a
   browser cannot work it out. It holds seq and pickedAt, and a change replaces both.
   Case: pick 39 was the last one made and the owner changes pick 3. The browser sees
   pick 3 as newest, sends 3, and gets pick_moved every time. Undo is then stuck, and
   the button names the wrong player.

Fix, in 0471, before the function:

```sql
alter table public.mock_draft_picks
  alter column created_at set default clock_timestamp();
```

and in the pick_removed payload, after 'currentPickNo':

```sql
    'lastPickNo', (
      select p.pick_no
        from public.mock_draft_picks p
       where p.room_id = p_room_id
       order by p.created_at desc, p.pick_no desc
       limit 1
    ),
```

Code that goes with it:
- The state route (MD-T041) returns lastPickNo from the same order.
- types.ts: add `lastPickNo: number | null` to pick_removed. A `pick` event sets it to
  pickNo. `pick_changed` leaves it alone.
- The undo route refuses a request with no pick number. SQL treats a missing one as
  "undo whatever is last", which is the double press fault again.

### M2. "Let the computer pick" does not check the owner

0468 lines 506 to 520. With p_force true and an actor id, mock_draft_commit_pick
never compares the actor with owner_id. Every other owner action does, under the
lock.

Case: Michael hands the room to Jo and presses "Let the computer pick" in another
tab at the same moment. The route check passed before the handover, so the old
owner's forced pick lands and is logged as an owner action. A route that forgets the
check would let any member do it.

Two smaller faults in the same condition: a worker's forced pick (nobody present)
also skips the CPU autopick check, so it can land after the owner turned autopick
off. And p_force null makes the whole condition null, which skips the time check.

Fix, replacing the 'not_due' branch:

```sql
    when p_made_by in ('computer', 'timer') and p_actor_id is not null
         and not public.mock_draft_int_is_owner(v_room, p_actor_id)
      then 'not_owner'
    when p_made_by in ('computer', 'timer')
         and not (coalesce(p_force, false) and p_actor_id is not null)
         and not (
           v_room.cpu_autopick
           and (
             coalesce(p_force, false)
             or coalesce(v_room.pick_deadline_at <= v_now, v_seat.is_computer or v_seat.autopick)
           )
         )
      then 'not_due'
```

The race check script then needs cpu_autopick true (see M5).

### M3. An automatic pause or close can hit a room someone just came back to

0468 lines 1019 to 1052. The worker reads "paused, idle 72 hours" or "nobody here for
30 minutes" and then calls close or pause. Nothing is checked again under the lock,
and close is allowed from live.

Case: a member returns on day three and presses Resume while the cleanup job is
running. The draft goes live and the job then closes it. Closed has no way back.

A visit to a paused room does not change last_activity_at either, only last_seen_at
on the view. A cleanup that looks only at last_activity_at would close a room someone
is reading.

Fix: in mock_draft_set_state, declare `v_idle interval;` and add this after the
refusal return and before `v_status := 'ok'`. The caller passes the seconds from the
admin settings, so no number of hours is stored in SQL.

```sql
  if p_automatic and p_action in ('pause', 'close') then
    if p_options ->> 'idleSeconds' is null then
      raise exception 'an automatic mock draft change needs idleSeconds';
    end if;
    v_idle := make_interval(secs => (p_options ->> 'idleSeconds')::integer);
    if (p_action = 'close'
        and (v_room.status = 'live' or v_room.last_activity_at > clock_timestamp() - v_idle))
       or exists (
         select 1
           from public.mock_draft_member_views v
          where v.room_id = p_room_id
            and v.last_seen_at > clock_timestamp() - v_idle
       ) then
      return public.mock_draft_int_result(p_room_id, 'not_due');
    end if;
  end if;
```

### M4. The pick number must come from the browser, or a double click drafts twice

Plan section 14 says "A pick request names only the entry". If the route fills
p_expected_pick_no from the room it just read, the pick number protects nothing.

Case: snake order, a member has picks 12 and 13. They double click Draft on two
rows, or a request is sent again after a slow answer. The second request reads
current pick 13, it is still their turn, and it goes in.

Fix (MD-T041, no SQL): the pick request carries entryId and pickNo, the pick the
screen showed. The route passes that pickNo as p_expected_pick_no and never replaces
it. The same applies to "Pick for", "Let the computer pick" and undo.

### M5. The race check does not prove what it claims

scripts/mock-draft-race-check.ts lines 71 to 96.

- It sends two requests with Promise.all and expects ok plus pick_moved. If the first
  finishes before the second reaches the database, the answers are the same. A
  function with no lock could pass, so "PASSED" does not show that two commits ever
  overlapped.
- It counts rows only. It does not check that version went up by one per event, that
  seq has no gaps, or that the room finished.
- The cleanup SQL is printed at the end only. A thrown error after the room is made
  leaves a room and no statement.

It touches only its own room, and the two deletes are in the right order.

Fix:
1. Send 8 commits per pick, each with its own client and a different player. Expect
   exactly one ok and seven pick_moved (room_complete on the last pick).
2. Record the start and end time of each call. A pick counts as contested when the
   winner's call and at least one loser's call overlap by more than 5 ms. Print how many
   of the 20 were contested, and fail if none were. This is strong evidence, not proof.
   Two database sessions with one held open is the only full proof; see the run list.
3. After the loop, read the room and expect status complete, pick_seq 20 and version
   21 (1 plus one pick event each).
4. Print both delete statements right after the room is made, and again at the end.
5. With M2 applied, set cpu_autopick true and cpu_pick_speed_seconds 60, and correct
   the comment on line 47. Run it before the worker is deployed.
6. Say in the header that up to 72 hours of messages for this room stay in
   realtime.messages.

Run the deletes soon after: these are picks of real players in the table that will
feed the ADP.

## Low

### L1. Heartbeat and account deletion take two rows in opposite order

0468 lines 1509 to 1524. The heartbeat locks the member's view and then the seat.
Deleting an account locks the seat and then the view (trigger order read from the live
database). A member who deletes their account with a room open in another tab can hit a
deadlock. Postgres ends one of the two, and it may be the deletion.

Fix: seat first. Replace lines 1508 to 1524:

```sql
  if v_refusal is null then
    -- Seat, then view: the order an account deletion uses.
    update public.mock_draft_seats s
       set last_seen_at = clock_timestamp()
     where s.room_id = p_room_id
       and s.member_id = p_member_id
    returning s.seat into v_seat;
    update public.mock_draft_member_views v
       set last_seen_at = clock_timestamp()
     where v.room_id = p_room_id
       and v.member_id = p_member_id;
    if not found then
      v_refusal := 'not_in_room';
    end if;
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;
```

### L2. A deleted account changes a seat and nobody is told

lib/account-deletion/delete-account.ts has no mock draft step. The foreign key turns
the seat into a computer team, but sends no event and does not raise the version. The
slow version check cannot see it either. If the account owned the room, owner_id
becomes null and nobody can make an owner pick, change a setting or hand it over.

There is also a rare deadlock here: deletion holds the account row and wants the room
row, while order_seats or start holds the room and needs the account row for the
seat's foreign key.

Fix (code): before "sign-in account", for each open room the member is in, call
mock_draft_vacate_seat with "leave". For each open room they own, hand over to the
lowest seat with a person, or close it. Callers of the room functions retry once on
error 40P01.

### L3. Actor name has no length limit

p_actor_name goes into every event and no table check ever sees it. Fix in
mock_draft_int_send, before the update:

```sql
  if char_length(p_payload ->> 'actorName') > 80 then
    raise exception 'mock draft actor name is too long' using errcode = '23514';
  end if;
```

### L4. Hand over and "Open this seat" trust a seat number that may have changed hands

Case: the owner confirms "Make Jo the room owner?" for seat 3. Jo has left and Ann
took seat 3 a second earlier. Ann becomes the owner, and the old owner cannot undo it.

Fix in mock_draft_int_hand_over, after the seat_empty check. The route passes the name
the screen showed:

```sql
  if p_options ? 'displayName' and not exists (
    select 1 from public.mock_draft_seats s
     where s.room_id = p_room.id and s.seat = v_seat
       and s.display_name = p_options ->> 'displayName'
  ) then
    return 'seat_moved';
  end if;
```

For "open", the route compares the name just before the call. That mistake can be
reversed, because Ann can take the team again.

### L5. A pool built for old settings can start a draft

mock_draft_int_start checks only that a pool row exists. Once lobby settings can
change (below), a change between "route builds the pool" and "start" gives a room
whose pool is for another format or another number of rookie picks.

Fix in mock_draft_int_start, after the no_pool check. The start route always sends
poolFor, the settings it built from:

```sql
  if p_options ? 'poolFor'
     and p_options -> 'poolFor' is distinct from jsonb_build_object(
       'formatSlug', p_room.format_slug,
       'teams', p_room.teams,
       'lineup', p_room.lineup,
       'rookiePicks', p_room.rookie_picks,
       'rookieRounds', p_room.rookie_rounds,
       'rookieClassYear', p_room.rookie_class_year
     ) then
    return 'settings_moved';
  end if;
```

The route builds the pool again and retries once.

### L6. After the clock runs out with autopick off, the screen says "No timer"

expire_clock clears the deadline. components/mock-draft/room/clock-band.tsx line 56
shows "is out of time" only when the time left is exactly 0. After the state event, or
a reload, the time left is null and the band says "{Jo} is on the clock" and "No
timer".

Fix (code): live, a person on the clock, CPU autopick off, a pick timer set and no
deadline means out of time. Show "{Jo} is out of time", "The draft waits for this
pick." and "0:00". No other path gives that combination.

### L7. Leaving and taking the seat again refills the clock

A member on the clock can leave and claim the team again inside the computer speed
window, and gets the full time each time. That can hold up a draft with no end.

Fix (route): a small limit on seat claims, for example 3 per member per room in 10
minutes. The owner can also pick for the team. No SQL needed.

### L8. A removed chat line can still be replayed

mock_draft_remove_message marks the row, but the chat event with its text stays in
realtime.messages for up to 72 hours. A member who may join can ask the private channel
to replay stored events. Our client never does.

Fix, in mock_draft_remove_message after the not found check:

```sql
  begin
    delete from realtime.messages m
     where m.topic = 'mock-draft:' || p_room_id::text
       and m.event = 'chat'
       and m.payload ->> 'messageId' = p_message_id::text;
  exception when others then
    raise warning 'mock draft chat event not removed: %', sqlerrm;
  end;
```

It depends on a table Supabase owns, so it must never fail the removal itself.

### L9. Computer picks can be worked out in advance

No event carries the next computer pick. But lib/mock-draft/seed.ts makes the random
stream from the room id and the pick number, and every browser in the room has the room
id. Someone who can read our code could run the same engine. It is a mock draft, so
accepting this is reasonable.

If it is to be closed: add `seed uuid not null default gen_random_uuid()` to
mock_draft_rooms, use it in place of the room id, and never return it from a route.

### L10. Room answers for people outside the room

The functions tell room_not_found and room_closed apart. That is safe inside, because
only the server calls them. MD-T041 must give one answer to a member who is not in the
room: the same status code and "This room is closed" text for a wrong code and a closed
room. "This room is for drafters only" does confirm the room exists. The design asks for
that, and it needs the 10 character code.

### L11. What the browser must do when an event is lost

realtime.send hides its errors: the version goes up and nothing is sent. The next
event shows a gap of two, so the browser re-reads state. If the lost event was the last
one, nothing shows it.

Rule for MD-T052: compare the version that mock_draft_heartbeat returns every 30
seconds with the local one, and read state when it is higher. No separate poll is
needed. Read state also when the countdown reaches 0 and no event came within 3
seconds, when the tab becomes visible, and when the room goes from lobby to live.

## The builder's open points

### 1. Presence: no

Do not add the INSERT policy. No screen in the design spec shows who is online, and
nothing on the server may trust presence. last_seen_at covers autopick, nobody present
and auto-pause. Presence would add messages for every join and leave, and a browser can
pose as another member's key. MD-T052 must not call track() or set a presence key.

If a screen needs it later, this is the smallest safe policy. It allows presence only,
on the topic being joined, and never a broadcast:

```sql
create policy mock_draft_presence_insert on realtime.messages
  for insert to authenticated
  with check (
    extension = 'presence'
    and (select public.mock_draft_topic_open())
  );
```

### 2. Lobby settings function

Needed. A change in teams must add or remove seats together with the settings, and
other people in the lobby must see it at once. The proposed migration body is below. It
has not been run. It contains a delete (empty seats above the new team count), so it
needs the owner's confirmation in the morning.

- The route sends the full settled settings from validateRoomSettings, plus
  rookieClassYear.
- Fewer teams: a person in a seat that goes away moves to the lowest open seat. More
  people than teams is refused with too_many_people, and nothing changes.
- One state event carries every setting that changed. types.ts: widen `settings` on the
  state event to Partial<RoomSettings>. Browser rule: a state event in the lobby with
  any setting in it means read state again, because seats may have moved.
- The room name can hold a person's name, so it is left out of the action log.

```sql
-- Changing a mock draft room's settings before the start (mock draft plan sections 6
-- and 12.2). Follows 0468. Additive: one new function.
--
-- Access matrix
--   mock_draft_edit_lobby   anon: none   authenticated: none   service_role: execute
--
-- The caller has checked the values (lib/mock-draft/settings.ts) and sends all of
-- them. Fewer teams removes empty seats from the end. A person in one of them moves
-- to the lowest open seat first. A lobby has no picks, so no pick can lose its seat.

create function public.mock_draft_edit_lobby(
  p_room_id uuid,
  p_settings jsonb,
  p_actor_id uuid,
  p_actor_name text default null
)
returns public.mock_draft_result
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms := public.mock_draft_int_lock_room(p_room_id);
  v_refusal text := public.mock_draft_int_refusal(v_room, array['lobby']);
  v_new public.mock_draft_rooms := v_room;
  v_old_values jsonb;
  v_new_values jsonb;
  v_changed jsonb;
  v_people integer;
  v_high integer[];
  v_free integer[];
  v_from integer[];
begin
  if not coalesce(p_settings ?& array[
    'roomName', 'formatSlug', 'teams', 'rounds', 'lineup', 'draftOrder', 'seatOrder',
    'pickTimerSeconds', 'cpuAutopick', 'cpuPickSpeedSeconds', 'rookiePicks',
    'rookieRounds', 'rookieClassYear', 'watch', 'chat'
  ], false) then
    raise exception 'mock draft lobby edit needs every setting';
  end if;
  if v_refusal is null and not public.mock_draft_int_is_owner(v_room, p_actor_id) then
    v_refusal := 'not_owner';
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  v_new.name := p_settings ->> 'roomName';
  v_new.format_slug := p_settings ->> 'formatSlug';
  v_new.teams := (p_settings ->> 'teams')::smallint;
  v_new.rounds := (p_settings ->> 'rounds')::smallint;
  v_new.lineup := p_settings -> 'lineup';
  v_new.draft_order := p_settings ->> 'draftOrder';
  v_new.seat_order := p_settings ->> 'seatOrder';
  v_new.pick_timer_seconds := (p_settings ->> 'pickTimerSeconds')::integer;
  v_new.cpu_autopick := (p_settings ->> 'cpuAutopick')::boolean;
  v_new.cpu_pick_speed_seconds := (p_settings ->> 'cpuPickSpeedSeconds')::smallint;
  v_new.rookie_picks := (p_settings ->> 'rookiePicks')::boolean;
  v_new.rookie_rounds := (p_settings ->> 'rookieRounds')::smallint;
  v_new.rookie_class_year := (p_settings ->> 'rookieClassYear')::smallint;
  v_new.watch := p_settings ->> 'watch';
  v_new.chat := (p_settings ->> 'chat')::boolean;
  if v_new.teams is null or v_new.teams not between 2 and 16 then
    raise exception 'mock draft team count is out of range' using errcode = '23514';
  end if;

  v_old_values := jsonb_build_object(
    'roomName', v_room.name, 'formatSlug', v_room.format_slug, 'teams', v_room.teams,
    'rounds', v_room.rounds, 'lineup', v_room.lineup, 'draftOrder', v_room.draft_order,
    'seatOrder', v_room.seat_order, 'pickTimerSeconds', v_room.pick_timer_seconds,
    'cpuAutopick', v_room.cpu_autopick, 'cpuPickSpeedSeconds', v_room.cpu_pick_speed_seconds,
    'rookiePicks', v_room.rookie_picks, 'rookieRounds', v_room.rookie_rounds,
    'rookieClassYear', v_room.rookie_class_year, 'watch', v_room.watch, 'chat', v_room.chat
  );
  v_new_values := jsonb_build_object(
    'roomName', v_new.name, 'formatSlug', v_new.format_slug, 'teams', v_new.teams,
    'rounds', v_new.rounds, 'lineup', v_new.lineup, 'draftOrder', v_new.draft_order,
    'seatOrder', v_new.seat_order, 'pickTimerSeconds', v_new.pick_timer_seconds,
    'cpuAutopick', v_new.cpu_autopick, 'cpuPickSpeedSeconds', v_new.cpu_pick_speed_seconds,
    'rookiePicks', v_new.rookie_picks, 'rookieRounds', v_new.rookie_rounds,
    'rookieClassYear', v_new.rookie_class_year, 'watch', v_new.watch, 'chat', v_new.chat
  );
  select coalesce(jsonb_object_agg(n.key, n.value), '{}'::jsonb) into v_changed
    from jsonb_each(v_new_values) n
   where n.value is distinct from v_old_values -> n.key;
  if v_changed = '{}'::jsonb then
    return public.mock_draft_int_result(p_room_id, 'unchanged');
  end if;

  if v_new.teams < v_room.teams then
    perform 1 from public.mock_draft_seats s where s.room_id = p_room_id for update;
    select count(*) into v_people
      from public.mock_draft_seats s
     where s.room_id = p_room_id
       and s.member_id is not null;
    if v_people > v_new.teams then
      return public.mock_draft_int_result(p_room_id, 'too_many_people');
    end if;

    v_high := array(
      select s.seat::integer from public.mock_draft_seats s
       where s.room_id = p_room_id and s.seat > v_new.teams and s.member_id is not null
       order by s.seat
    );
    v_free := array(
      select s.seat::integer from public.mock_draft_seats s
       where s.room_id = p_room_id and s.seat <= v_new.teams and s.member_id is null
       order by s.seat
    );
    if cardinality(v_high) > 0 then
      v_from := array(select n from generate_series(1, v_room.teams) n order by n);
      for i in 1..cardinality(v_high) loop
        v_from[v_free[i]] := v_high[i];
        v_from[v_high[i]] := v_free[i];
      end loop;
      perform public.mock_draft_int_move_seats(p_room_id, v_from);
    end if;
    delete from public.mock_draft_seats s
     where s.room_id = p_room_id
       and s.seat > v_new.teams
       and s.member_id is null;
  elsif v_new.teams > v_room.teams then
    insert into public.mock_draft_seats (room_id, seat)
    select p_room_id, n from generate_series(v_room.teams + 1, v_new.teams) n;
  end if;

  update public.mock_draft_rooms r
     set name = v_new.name,
         format_slug = v_new.format_slug,
         teams = v_new.teams,
         rounds = v_new.rounds,
         lineup = v_new.lineup,
         draft_order = v_new.draft_order,
         seat_order = v_new.seat_order,
         pick_timer_seconds = v_new.pick_timer_seconds,
         cpu_autopick = v_new.cpu_autopick,
         cpu_pick_speed_seconds = v_new.cpu_pick_speed_seconds,
         rookie_picks = v_new.rookie_picks,
         rookie_rounds = v_new.rookie_rounds,
         rookie_class_year = v_new.rookie_class_year,
         watch = v_new.watch,
         chat = v_new.chat
   where r.id = p_room_id;

  perform public.mock_draft_int_send_state(p_room_id, p_actor_name, false, null, v_changed);
  -- The room name can hold a person's name, so it stays out of the record.
  perform public.mock_draft_int_log(
    p_room_id, p_actor_id, 'room.settings', v_changed - 'roomName'
  );
  return public.mock_draft_int_result(p_room_id, 'ok');
end;
$$;

revoke all on function public.mock_draft_edit_lobby(uuid, jsonb, uuid, text)
  from public, anon, authenticated;
grant execute on function public.mock_draft_edit_lobby(uuid, jsonb, uuid, text)
  to service_role;
```

A seat count that shrinks from the end can also remove a computer plan the owner set
on one of those empty teams. That is expected.

### 3. Seatless visitors

This affects only rooms set to "seated members only". In a room anyone may watch, which
is the default, a signed-in visitor with the link joins the live channel at once. Plan
section 12.1 and decision D6 ask for that, so the policy is right to let in more than
seated members there.

For a seated-only room:
- Lobby or live, no seat: poll every 5 seconds while the tab is visible, backing off to
  15. Return only the room name, settings, status and seat list, so the person can take
  a team. No picks, chat or pool.
- Never return the room id, which is the channel name. Send it with the first state
  read after the claim.
- When the reader's own seat is left or opened, the browser leaves the channel at once
  and clears picks and chat. The database cannot end an open join before the token is
  refreshed.

### 4. No-clock wording for an empty team, computer picks off

The team has no deadline, so "0:42" in design spec lines 509 and 510 is wrong. "No
timer" is wrong too when the room has one. Only the time cell needs new words. "No time
limit" is already the spoken form for a turn.

| State | Message | Line under it | Time |
| --- | --- | --- | --- |
| Owner's screen | "{Team 4} is on the clock" | "You pick for them. Pick 18 overall." | "No time limit" at `text-2xl` |
| Everyone else | "{Team 4} is on the clock" | "The room owner picks for them. Pick 18 overall." | "No time limit" at `text-2xl` |
| Paused, owner | "Draft paused" | "You pick for {Team 4} when it resumes." | "No time limit" |
| Paused, everyone else | "Draft paused" | "The room owner picks for {Team 4} when it resumes." | "No time limit" |

No bar and no countdown in any of the four. Today the paused line says "{Team 4} picks
when it resumes", which is not true for an empty team.

## Morning run list

In this order. Steps 1 to 5 need the owner to approve requests.

1. Before the owner is back: a fix agent edits 0471 (M1) and saves one new file with
   M2, M3, L1, L3, L4, L5, L8 and mock_draft_edit_lobby.
2. Apply 0471. Its body holds a delete, so it asks for confirmation.
3. Apply the new file. It also holds deletes. Then regenerate lib/database.types.ts.
4. Run the builder's behavior test from MD-T038-039-build.md as one execute_sql call
   that rolls back. Good is "TOTAL n FAILED 0". First make these changes to it:
   - Before "forced rookie", add a forced pick by someone else:
     `x := public.mock_draft_commit_pick(r1,3,rk,'computer',b,null,null,true);` and
     expect not_owner.
   - After "refill", add an undo of the refilled pick:
     `x := public.mock_draft_remove_picks(r1,'undo',2,a,'Al');` and expect status ok,
     pick_no 2 and current pick 2. Then resume and make the refill again. This is the
     case that proves created_at. The later "change" line then wants ok7paused.
   - Add an automatic close with idleSeconds 60 on room 2 while live: expect not_due.
   - Add mock_draft_edit_lobby on a new lobby room: 5 teams to 3 with a person in seat
     5 (ok, 3 seats, the person is in the lowest open seat), 3 back to 5 (ok, 5
     seats), the same settings twice (unchanged), a non-owner (not_owner), and 2 teams
     with 3 people (too_many_people).
5. Two real sessions, the only full proof of the lock. It needs two SQL connections,
   such as two psql windows; the SQL tool here cannot hold a transaction open. In the
   first: begin, commit a pick, wait. In the second: commit the same pick number, and
   see it wait. Commit the first. The second must answer pick_moved. Repeat with pause
   against a pick, and with two claims of one seat.
6. Run the improved race check, then the two deletes it prints:
   npx tsx --env-file=.env.local scripts/mock-draft-race-check.ts
7. Check the grants again: anon and authenticated can run none of the functions except
   mock_draft_topic_open, which authenticated keeps. mock_draft_int_* have no grant at
   all.
8. Once the room page exists, use the owner's signed-in browser: join a real room, see
   an event arrive, close the room and see a new join refused. Join a seated-only room
   with no seat and see it refused. Until this passes, no real member has ever joined
   under the policy.
