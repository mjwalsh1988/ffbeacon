-- The database functions that own a mock draft (mock draft plan sections 4, 7, 8,
-- 12.6 and 15). Additive: no table, column or row changes.
--
-- Access matrix
--   mock_draft_int_*   execute: nobody but the owner role. Internal helpers.
--   every other function here
--                      anon: none   authenticated: none   service_role: execute
--
-- Rules every function follows
--   - It locks the room row first, then reads. Two calls for one room run one after
--     the other, and the second sees everything the first did.
--   - It takes the wall clock after the lock, never now().
--   - An expected refusal is a status in the result and changes nothing. An error is
--     raised only for a mistake in the calling code.
--   - Every event raises the room version by one and carries it as "v". A call that
--     sends two events raises it by two.
--   - realtime.send hides its own errors. Nothing here depends on an event arriving.
--   - Room event detail names teams by seat number, never a person.
--   - A complete draft is final: its picks can no longer be changed or removed.
--
-- The heartbeat and lease functions do not raise the version. The heartbeat does not
-- lock the room.

-- ---------------------------------------------------------------------------
-- The one result type
-- ---------------------------------------------------------------------------

create type public.mock_draft_result as (
  status text,
  version bigint,
  room_status text,
  current_pick_no integer,
  deadline_at timestamptz,
  paused_remaining_ms integer,
  pick_no integer,
  seq integer,
  picked_at timestamptz,
  seat integer,
  member_key uuid
);

comment on type public.mock_draft_result is
  'What most mock draft functions return. status is ok or a refusal. The next five fields are the room after the call. The rest are set only where they apply.';

-- ---------------------------------------------------------------------------
-- Internal helpers: reading
-- ---------------------------------------------------------------------------

create function public.mock_draft_int_lock_room(p_room_id uuid)
returns public.mock_draft_rooms
language plpgsql
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms;
begin
  if p_room_id is null then
    raise exception 'mock draft room id is required';
  end if;
  select * into v_room from public.mock_draft_rooms r where r.id = p_room_id for update;
  return v_room;
end;
$$;

-- Null when the room is open and in one of the allowed statuses.
create function public.mock_draft_int_refusal(p_room public.mock_draft_rooms, p_allowed text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when (p_room).id is null then 'room_not_found'
    when (p_room).closed_at is not null then 'room_closed'
    when (p_room).status = any (p_allowed) then null
    else 'room_' || (p_room).status
  end;
$$;

create function public.mock_draft_int_result(p_room_id uuid, p_status text)
returns public.mock_draft_result
language plpgsql
stable
set search_path = ''
as $$
declare
  v_result public.mock_draft_result;
begin
  select r.version,
         case when r.closed_at is not null then 'closed' else r.status end,
         r.current_pick_no,
         r.pick_deadline_at,
         r.paused_remaining_ms
    into v_result.version,
         v_result.room_status,
         v_result.current_pick_no,
         v_result.deadline_at,
         v_result.paused_remaining_ms
    from public.mock_draft_rooms r
   where r.id = p_room_id;
  v_result.status := p_status;
  return v_result;
end;
$$;

-- The same rule as seatForRoomPick in lib/mock-draft/order.ts.
create function public.mock_draft_int_seat_for_pick(p_pick_no integer, p_teams integer, p_order text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_order <> 'linear'
         and case
               when p_order = 'snake_3rr' and x.round >= 3 then (x.round - 3) % 2 = 0
               else x.round % 2 = 0
             end
      then p_teams - x.spot
    else x.spot + 1
  end
  from (
    select (p_pick_no - 1) / p_teams + 1 as round,
           (p_pick_no - 1) % p_teams as spot
  ) x;
$$;

-- The lowest pick number with no pick. Null when every pick is made.
create function public.mock_draft_int_next_pick(p_room public.mock_draft_rooms)
returns integer
language sql
stable
set search_path = ''
as $$
  select min(n)
    from generate_series(1, (p_room).teams * (p_room).rounds) n
   where not exists (
     select 1
       from public.mock_draft_picks p
      where p.room_id = (p_room).id
        and p.pick_no = n
   );
$$;

-- The full time the team making this pick gets. Null means no clock: no timer is
-- set, or it is an empty team and CPU autopick is off, so the owner picks.
create function public.mock_draft_int_clock_ms(p_room public.mock_draft_rooms, p_pick_no integer)
returns integer
language sql
stable
set search_path = ''
as $$
  select case
    when (p_room).cpu_autopick and (s.is_computer or s.autopick)
      then (p_room).cpu_pick_speed_seconds * 1000
    when s.is_computer then null
    else (p_room).pick_timer_seconds * 1000
  end
  from public.mock_draft_seats s
  where s.room_id = (p_room).id
    and s.seat = public.mock_draft_int_seat_for_pick(
      p_pick_no, (p_room).teams, (p_room).draft_order
    );
$$;

create function public.mock_draft_int_is_owner(p_room public.mock_draft_rooms, p_actor_id uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_actor_id is not null and (p_room).owner_id is not distinct from p_actor_id;
$$;

-- The entry id a browser uses, from a stored pick.
create function public.mock_draft_int_entry_id(p_player_id uuid, p_class_year integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_player_id is not null then 'p:' || p_player_id::text
    else 'r:' || p_class_year::text
  end;
$$;

-- Null when the entry can be taken. p_except_pick is the pick being replaced.
create function public.mock_draft_int_entry_refusal(
  p_room public.mock_draft_rooms,
  p_entry jsonb,
  p_except_pick integer default null
)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_entry ->> 'kind' = 'player' then
    if exists (
      select 1
        from public.mock_draft_picks p
       where p.room_id = p_room.id
         and p.player_id = (p_entry ->> 'playerId')::uuid
         and p.pick_no is distinct from p_except_pick
    ) then
      return 'player_taken';
    end if;
    return null;
  end if;

  if p_entry ->> 'kind' is distinct from 'rookie_pick' then
    raise exception 'mock draft entry kind is not known';
  end if;
  if not p_room.rookie_picks
     or (p_entry ->> 'classYear')::integer is distinct from p_room.rookie_class_year::integer then
    return 'entry_not_in_room';
  end if;
  select count(*) into v_count
    from public.mock_draft_picks p
   where p.room_id = p_room.id
     and p.rookie_class_year is not null
     and p.pick_no is distinct from p_except_pick;
  if v_count >= p_room.teams * p_room.rookie_rounds then
    return 'no_rookie_picks_left';
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Internal helpers: events and the record of actions
-- ---------------------------------------------------------------------------

-- Raises the version and sends one event with it.
create function public.mock_draft_int_send(p_room_id uuid, p_event text, p_payload jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_version bigint;
begin
  update public.mock_draft_rooms r
     set version = r.version + 1,
         last_activity_at = clock_timestamp()
   where r.id = p_room_id
  returning r.version into strict v_version;

  perform realtime.send(
    p_payload || jsonb_build_object('v', v_version),
    p_event,
    'mock-draft:' || p_room_id::text,
    true
  );
end;
$$;

create function public.mock_draft_int_send_state(
  p_room_id uuid,
  p_actor_name text default null,
  p_automatic boolean default false,
  p_new_owner_seat integer default null,
  p_settings jsonb default '{}'::jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_payload jsonb;
begin
  select jsonb_build_object(
           'status', case when r.closed_at is not null then 'closed' else r.status end,
           'automatic', p_automatic,
           'actorName', p_actor_name,
           'newOwnerSeat', p_new_owner_seat,
           'deadlineAt', r.pick_deadline_at,
           'pausedRemainingMs', r.paused_remaining_ms,
           'settings', p_settings
         )
    into strict v_payload
    from public.mock_draft_rooms r
   where r.id = p_room_id;
  perform public.mock_draft_int_send(p_room_id, 'state', v_payload);
end;
$$;

create function public.mock_draft_int_send_seat(
  p_room_id uuid,
  p_seat integer,
  p_action text,
  p_actor_name text default null
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_payload jsonb;
begin
  select jsonb_build_object(
           'action', p_action,
           'actorName', p_actor_name,
           'seat', s.seat,
           'occupant', case when s.is_computer then 'computer' else 'member' end,
           'displayName', s.display_name,
           'teamName', s.team_name,
           'badge', case
             when s.badge_style is not null
               then jsonb_build_object('style', s.badge_style, 'label', s.badge_label)
           end,
           'cpuPlan', s.cpu_plan,
           'resolvedCpuPlan', s.resolved_cpu_plan,
           'autopick', s.autopick
         )
    into strict v_payload
    from public.mock_draft_seats s
   where s.room_id = p_room_id
     and s.seat = p_seat;
  perform public.mock_draft_int_send(p_room_id, 'seat', v_payload);
end;
$$;

-- Call it after the event, so the row carries the version of the change.
create function public.mock_draft_int_log(
  p_room_id uuid,
  p_actor_id uuid,
  p_action text,
  p_detail jsonb default '{}'::jsonb
)
returns void
language sql
set search_path = ''
as $$
  insert into public.mock_draft_room_events (room_id, room_version, actor_id, actor_seat, action, detail)
  select r.id,
         r.version,
         p_actor_id,
         (select s.seat from public.mock_draft_seats s where s.room_id = r.id and s.member_id = p_actor_id),
         p_action,
         p_detail
    from public.mock_draft_rooms r
   where r.id = p_room_id;
$$;

-- ---------------------------------------------------------------------------
-- Internal helpers: the clock and the seats
-- ---------------------------------------------------------------------------

-- Gives the current pick its full time: a new deadline when live, a new time left
-- when paused.
create function public.mock_draft_int_restart_clock(p_room_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms;
  v_ms integer;
begin
  select * into strict v_room from public.mock_draft_rooms r where r.id = p_room_id;
  if v_room.current_pick_no is null then
    return;
  end if;
  v_ms := public.mock_draft_int_clock_ms(v_room, v_room.current_pick_no);
  update public.mock_draft_rooms r
     set pick_deadline_at = case
           when r.status = 'live' then clock_timestamp() + v_ms * interval '1 millisecond'
         end,
         paused_remaining_ms = case when r.status = 'paused' then v_ms end
   where r.id = p_room_id;
end;
$$;

-- After a seat changed between a person and the computer. When that team is on the
-- clock, its time starts again and a state event carries the new deadline.
create function public.mock_draft_int_seat_clock(p_room_id uuid, p_seat integer, p_actor_name text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms;
begin
  select * into strict v_room from public.mock_draft_rooms r where r.id = p_room_id;
  if v_room.current_pick_no is null
     or public.mock_draft_int_seat_for_pick(
          v_room.current_pick_no, v_room.teams, v_room.draft_order
        ) <> p_seat then
    return;
  end if;
  perform public.mock_draft_int_restart_clock(p_room_id);
  perform public.mock_draft_int_send_state(p_room_id, p_actor_name);
end;
$$;

-- Stops the clock and keeps the time left. No clock stays no clock.
create function public.mock_draft_int_pause(
  p_room public.mock_draft_rooms,
  p_actor_id uuid,
  p_actor_name text,
  p_automatic boolean default false
)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.mock_draft_rooms r
     set status = 'paused',
         paused_remaining_ms = case
           when r.pick_deadline_at is not null then greatest(
             0, round(extract(epoch from r.pick_deadline_at - clock_timestamp()) * 1000)
           )::integer
         end,
         pick_deadline_at = null
   where r.id = p_room.id;
  perform public.mock_draft_int_send_state(p_room.id, p_actor_name, p_automatic);
  perform public.mock_draft_int_log(
    p_room.id, p_actor_id, 'room.pause', jsonb_build_object('automatic', p_automatic)
  );
end;
$$;

-- Moves teams between seats in one statement. Seat i gets what seat p_from[i] held.
create function public.mock_draft_int_move_seats(p_room_id uuid, p_from integer[])
returns void
language sql
set search_path = ''
as $$
  update public.mock_draft_seats t
     set member_id = o.member_id,
         member_key = o.member_key,
         is_computer = o.is_computer,
         display_name = o.display_name,
         badge_style = o.badge_style,
         badge_label = o.badge_label,
         badge_role_name = o.badge_role_name,
         team_name = o.team_name,
         cpu_plan = o.cpu_plan,
         resolved_cpu_plan = o.resolved_cpu_plan,
         autopick = o.autopick,
         consecutive_timeouts = o.consecutive_timeouts,
         last_seen_at = o.last_seen_at
    from public.mock_draft_seats o
   where t.room_id = p_room_id
     and o.room_id = p_room_id
     and o.seat = p_from[t.seat]
     and o.seat <> t.seat;
$$;

-- ---------------------------------------------------------------------------
-- Picks
-- ---------------------------------------------------------------------------

-- p_entry is what savedPickFields returns in lib/mock-draft/types.ts.
-- p_force lets a computer or timer pick go in before its time: the owner told the
-- computer to pick, or nobody is present.
create function public.mock_draft_commit_pick(
  p_room_id uuid,
  p_expected_pick_no integer,
  p_entry jsonb,
  p_made_by text,
  p_actor_id uuid default null,
  p_actor_seat integer default null,
  p_actor_name text default null,
  p_force boolean default false
)
returns public.mock_draft_result
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms := public.mock_draft_int_lock_room(p_room_id);
  v_refusal text := public.mock_draft_int_refusal(v_room, array['live']);
  v_seat public.mock_draft_seats;
  v_seq integer;
  v_now timestamptz := clock_timestamp();
  v_next integer;
  v_auto boolean;
  v_result public.mock_draft_result;
begin
  if p_made_by is null or p_made_by not in ('member', 'computer', 'timer', 'owner') then
    raise exception 'mock draft pick maker is not known';
  end if;
  if v_refusal is null and v_room.current_pick_no is distinct from p_expected_pick_no then
    v_refusal := 'pick_moved';
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  select * into strict v_seat
    from public.mock_draft_seats s
   where s.room_id = p_room_id
     and s.seat = public.mock_draft_int_seat_for_pick(
       v_room.current_pick_no, v_room.teams, v_room.draft_order
     )
     for update;

  v_refusal := case
    when p_made_by = 'member' and p_actor_seat is distinct from v_seat.seat::integer
      then 'not_your_turn'
    when p_made_by = 'member' and (p_actor_id is null or v_seat.member_id is distinct from p_actor_id)
      then 'not_your_seat'
    when p_made_by = 'owner' and not public.mock_draft_int_is_owner(v_room, p_actor_id)
      then 'not_owner'
    when p_made_by in ('computer', 'timer') and not p_force
         and not (
           v_room.cpu_autopick
           and coalesce(v_room.pick_deadline_at <= v_now, v_seat.is_computer or v_seat.autopick)
         )
      then 'not_due'
    else public.mock_draft_int_entry_refusal(v_room, p_entry)
  end;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  v_seq := v_room.pick_seq + 1;
  insert into public.mock_draft_picks (
    room_id, pick_no, round, seat, seq, picked_at, made_by,
    player_id, rookie_class_year, player_name, player_position, nfl_team, overall_rank, value
  )
  values (
    p_room_id,
    v_room.current_pick_no,
    (v_room.current_pick_no - 1) / v_room.teams + 1,
    v_seat.seat,
    v_seq,
    v_now,
    p_made_by,
    (p_entry ->> 'playerId')::uuid,
    (p_entry ->> 'classYear')::smallint,
    p_entry ->> 'name',
    p_entry ->> 'position',
    p_entry ->> 'nflTeam',
    (p_entry ->> 'overallRank')::integer,
    (p_entry ->> 'value')::numeric
  );

  -- Two missed picks in a row turn autopick on. A person's own pick turns it off.
  -- Before the next deadline is set: the same team may pick next.
  v_auto := case
    when v_seat.member_id is null then v_seat.autopick
    when p_made_by = 'member' then false
    when p_made_by = 'timer' and v_room.cpu_autopick and v_seat.consecutive_timeouts >= 1 then true
    else v_seat.autopick
  end;
  if v_seat.member_id is not null and p_made_by in ('member', 'timer') then
    update public.mock_draft_seats s
       set autopick = v_auto,
           consecutive_timeouts = case when p_made_by = 'timer' then s.consecutive_timeouts + 1 else 0 end
     where s.room_id = p_room_id
       and s.seat = v_seat.seat;
  end if;

  v_next := public.mock_draft_int_next_pick(v_room);
  update public.mock_draft_rooms r
     set pick_seq = v_seq,
         current_pick_no = v_next,
         status = case when v_next is null then 'complete' else 'live' end,
         completed_at = case when v_next is null then v_now end,
         pick_deadline_at = null
   where r.id = p_room_id;
  perform public.mock_draft_int_restart_clock(p_room_id);

  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  perform public.mock_draft_int_send(p_room_id, 'pick', jsonb_build_object(
    'actorName', p_actor_name,
    'pickNo', v_room.current_pick_no,
    'seat', v_seat.seat,
    'entryId', public.mock_draft_int_entry_id(
      (p_entry ->> 'playerId')::uuid, (p_entry ->> 'classYear')::integer
    ),
    'seq', v_seq,
    'pickedAt', v_now,
    'madeBy', p_made_by,
    'nextPickNo', v_next,
    'deadlineAt', v_result.deadline_at
  ));
  if v_auto is distinct from v_seat.autopick then
    perform public.mock_draft_int_send_seat(p_room_id, v_seat.seat, 'auto');
  end if;

  if p_made_by = 'owner' or (p_force and p_actor_id is not null) then
    perform public.mock_draft_int_log(
      p_room_id,
      p_actor_id,
      case when p_made_by = 'owner' then 'pick.owner' else 'pick.force_computer' end,
      jsonb_build_object('pickNo', v_room.current_pick_no, 'seat', v_seat.seat)
    );
  end if;
  if v_next is null then
    perform public.mock_draft_int_log(p_room_id, null, 'room.complete');
  end if;

  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.pick_no := v_room.current_pick_no;
  v_result.seq := v_seq;
  v_result.picked_at := v_now;
  v_result.seat := v_seat.seat;
  return v_result;
end;
$$;

-- The owner replaces what was picked. Pauses a live room first.
create function public.mock_draft_change_pick(
  p_room_id uuid,
  p_pick_no integer,
  p_entry jsonb,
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
  v_refusal text := public.mock_draft_int_refusal(v_room, array['live', 'paused']);
  v_pick public.mock_draft_picks;
  v_old_entry text;
  v_new_entry text := public.mock_draft_int_entry_id(
    (p_entry ->> 'playerId')::uuid, (p_entry ->> 'classYear')::integer
  );
  v_seq integer := v_room.pick_seq + 1;
  v_now timestamptz;
  v_result public.mock_draft_result;
begin
  if v_refusal is null and not public.mock_draft_int_is_owner(v_room, p_actor_id) then
    v_refusal := 'not_owner';
  end if;
  if v_refusal is null then
    select * into v_pick
      from public.mock_draft_picks p
     where p.room_id = p_room_id
       and p.pick_no = p_pick_no;
    v_old_entry := public.mock_draft_int_entry_id(v_pick.player_id, v_pick.rookie_class_year);
    v_refusal := case
      when v_pick.room_id is null then 'pick_not_made'
      when v_old_entry = v_new_entry then 'unchanged'
      else public.mock_draft_int_entry_refusal(v_room, p_entry, p_pick_no)
    end;
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  if v_room.status = 'live' then
    perform public.mock_draft_int_pause(v_room, p_actor_id, p_actor_name);
  end if;

  v_now := clock_timestamp();
  update public.mock_draft_picks p
     set seq = v_seq,
         picked_at = v_now,
         made_by = 'owner',
         changed = true,
         player_id = (p_entry ->> 'playerId')::uuid,
         rookie_class_year = (p_entry ->> 'classYear')::smallint,
         player_name = p_entry ->> 'name',
         player_position = p_entry ->> 'position',
         nfl_team = p_entry ->> 'nflTeam',
         overall_rank = (p_entry ->> 'overallRank')::integer,
         value = (p_entry ->> 'value')::numeric
   where p.room_id = p_room_id
     and p.pick_no = p_pick_no;
  update public.mock_draft_rooms r set pick_seq = v_seq where r.id = p_room_id;

  perform public.mock_draft_int_send(p_room_id, 'pick_changed', jsonb_build_object(
    'actorName', p_actor_name,
    'pickNo', p_pick_no,
    'oldEntryId', v_old_entry,
    'newEntryId', v_new_entry,
    'seq', v_seq,
    'pickedAt', v_now,
    'madeBy', 'owner'
  ));
  perform public.mock_draft_int_log(p_room_id, p_actor_id, 'pick.change', jsonb_build_object(
    'pickNo', p_pick_no, 'seat', v_pick.seat, 'oldEntryId', v_old_entry, 'newEntryId', v_new_entry
  ));

  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.pick_no := p_pick_no;
  v_result.seq := v_seq;
  v_result.picked_at := v_now;
  v_result.seat := v_pick.seat;
  return v_result;
end;
$$;

-- p_action: "remove" takes out one pick, "undo" the last one made (no pick number
-- needed), "rewind" a pick and every pick after it. Pauses a live room first.
create function public.mock_draft_remove_picks(
  p_room_id uuid,
  p_action text,
  p_pick_no integer,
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
  v_refusal text := public.mock_draft_int_refusal(v_room, array['live', 'paused']);
  v_first integer := p_pick_no;
  v_pick_nos integer[];
  v_current integer;
  v_result public.mock_draft_result;
begin
  if p_action is null or p_action not in ('remove', 'undo', 'rewind') then
    raise exception 'mock draft remove action is not known';
  end if;
  if v_refusal is null and not public.mock_draft_int_is_owner(v_room, p_actor_id) then
    v_refusal := 'not_owner';
  end if;
  if v_refusal is null then
    if p_action = 'undo' then
      select p.pick_no into v_first
        from public.mock_draft_picks p
       where p.room_id = p_room_id
       order by p.seq desc
       limit 1;
    end if;
    select array_agg(p.pick_no::integer order by p.pick_no) into v_pick_nos
      from public.mock_draft_picks p
     where p.room_id = p_room_id
       and (p.pick_no = v_first or (p_action = 'rewind' and p.pick_no > v_first));
    if v_pick_nos is null or v_pick_nos[1] <> v_first then
      v_refusal := 'pick_not_made';
    end if;
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  if v_room.status = 'live' then
    perform public.mock_draft_int_pause(v_room, p_actor_id, p_actor_name);
  end if;

  delete from public.mock_draft_picks p
   where p.room_id = p_room_id
     and p.pick_no = any (v_pick_nos);
  v_current := public.mock_draft_int_next_pick(v_room);
  update public.mock_draft_rooms r set current_pick_no = v_current where r.id = p_room_id;

  perform public.mock_draft_int_send(p_room_id, 'pick_removed', jsonb_build_object(
    'actorName', p_actor_name,
    'action', p_action,
    'pickNos', to_jsonb(v_pick_nos),
    'currentPickNo', v_current,
    'deadlineAt', null
  ));
  perform public.mock_draft_int_log(p_room_id, p_actor_id, 'pick.' || p_action, jsonb_build_object(
    'pickNos', to_jsonb(v_pick_nos)
  ));

  -- Another pick is on the clock now, so it gets its full time.
  if v_current <> v_room.current_pick_no then
    perform public.mock_draft_int_restart_clock(p_room_id);
    perform public.mock_draft_int_send_state(p_room_id, p_actor_name);
  end if;

  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.pick_no := v_first;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Room state
-- ---------------------------------------------------------------------------

-- p_options: cpuWeights (object), cpuPlans (seat number to the plan a "mix" team in
-- that seat gets, one for every seat), rookiePickValues (array, null for no value).
create function public.mock_draft_int_start(
  p_room public.mock_draft_rooms,
  p_actor_id uuid,
  p_actor_name text,
  p_options jsonb
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_seats integer;
  v_projection_source text;
  v_values numeric[];
begin
  if jsonb_typeof(p_options -> 'cpuWeights') is distinct from 'object'
     or jsonb_typeof(p_options -> 'cpuPlans') is distinct from 'object' then
    raise exception 'mock draft start needs cpuWeights and cpuPlans';
  end if;
  select p.projection_source into v_projection_source
    from public.mock_draft_room_pools p
   where p.room_id = p_room.id;
  if not found then
    return 'no_pool';
  end if;

  perform 1 from public.mock_draft_seats s where s.room_id = p_room.id for update;
  select count(*) into v_seats
    from public.mock_draft_seats s
   where s.room_id = p_room.id;
  if v_seats <> p_room.teams then
    raise exception 'mock draft room has % seats for % teams', v_seats, p_room.teams;
  end if;

  if p_room.seat_order = 'random' then
    perform public.mock_draft_int_move_seats(
      p_room.id,
      (select array_agg(n order by random()) from generate_series(1, p_room.teams) n)
    );
  end if;
  update public.mock_draft_seats s
     set resolved_cpu_plan = case
           when s.cpu_plan <> 'mix' then s.cpu_plan
           else coalesce(p_options -> 'cpuPlans' ->> s.seat::text, 'balanced')
         end
   where s.room_id = p_room.id
     and s.is_computer;

  if jsonb_typeof(p_options -> 'rookiePickValues') = 'array' then
    v_values := array(
      select (e.item #>> '{}')::numeric
        from jsonb_array_elements(p_options -> 'rookiePickValues') with ordinality e(item, spot)
       order by e.spot
    );
  end if;
  update public.mock_draft_rooms r
     set status = 'live',
         started_at = clock_timestamp(),
         current_pick_no = 1,
         cpu_weights = p_options -> 'cpuWeights',
         rookie_pick_values = v_values,
         projection_source = v_projection_source
   where r.id = p_room.id;
  perform public.mock_draft_int_restart_clock(p_room.id);
  perform public.mock_draft_int_send_state(p_room.id, p_actor_name);
  perform public.mock_draft_int_log(p_room.id, p_actor_id, 'room.start');
  return 'ok';
end;
$$;

-- p_options: any of pickTimerSeconds (null for no timer), cpuAutopick and
-- cpuPickSpeedSeconds. The current pick keeps its time unless its full time changed.
create function public.mock_draft_int_settings(
  p_room public.mock_draft_rooms,
  p_actor_id uuid,
  p_actor_name text,
  p_options jsonb
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_new public.mock_draft_rooms := p_room;
  v_changed jsonb := '{}'::jsonb;
begin
  if p_options ? 'pickTimerSeconds' then
    v_new.pick_timer_seconds := (p_options ->> 'pickTimerSeconds')::integer;
  end if;
  if p_options ? 'cpuAutopick' then
    v_new.cpu_autopick := (p_options ->> 'cpuAutopick')::boolean;
  end if;
  if p_options ? 'cpuPickSpeedSeconds' then
    v_new.cpu_pick_speed_seconds := (p_options ->> 'cpuPickSpeedSeconds')::smallint;
  end if;

  if v_new.pick_timer_seconds is distinct from p_room.pick_timer_seconds then
    v_changed := v_changed || jsonb_build_object('pickTimerSeconds', v_new.pick_timer_seconds);
  end if;
  if v_new.cpu_autopick is distinct from p_room.cpu_autopick then
    v_changed := v_changed || jsonb_build_object('cpuAutopick', v_new.cpu_autopick);
  end if;
  if v_new.cpu_pick_speed_seconds is distinct from p_room.cpu_pick_speed_seconds then
    v_changed := v_changed || jsonb_build_object('cpuPickSpeedSeconds', v_new.cpu_pick_speed_seconds);
  end if;
  if v_changed = '{}'::jsonb then
    return 'unchanged';
  end if;

  update public.mock_draft_rooms r
     set pick_timer_seconds = v_new.pick_timer_seconds,
         cpu_autopick = v_new.cpu_autopick,
         cpu_pick_speed_seconds = v_new.cpu_pick_speed_seconds
   where r.id = p_room.id;
  -- No time left is stored when the clock had run out with autopick off.
  if p_room.current_pick_no is not null
     and (
       p_room.paused_remaining_ms is null
       or public.mock_draft_int_clock_ms(v_new, p_room.current_pick_no)
          is distinct from public.mock_draft_int_clock_ms(p_room, p_room.current_pick_no)
     ) then
    perform public.mock_draft_int_restart_clock(p_room.id);
  end if;
  perform public.mock_draft_int_send_state(p_room.id, p_actor_name, false, null, v_changed);
  perform public.mock_draft_int_log(p_room.id, p_actor_id, 'room.settings', v_changed);
  return 'ok';
end;
$$;

create function public.mock_draft_int_resume(
  p_room public.mock_draft_rooms,
  p_actor_id uuid,
  p_actor_name text
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  -- With no time stored, only a team the computer may pick for gets a new clock.
  v_ms integer := coalesce(
    p_room.paused_remaining_ms,
    case when p_room.cpu_autopick then public.mock_draft_int_clock_ms(p_room, p_room.current_pick_no) end
  );
begin
  update public.mock_draft_rooms r
     set status = 'live',
         paused_remaining_ms = null,
         pick_deadline_at = clock_timestamp() + v_ms * interval '1 millisecond'
   where r.id = p_room.id;
  perform public.mock_draft_int_send_state(p_room.id, p_actor_name);
  perform public.mock_draft_int_log(p_room.id, p_actor_id, 'room.resume');
  return 'ok';
end;
$$;

-- p_options: seat, the seat of the member who becomes the room owner.
create function public.mock_draft_int_hand_over(
  p_room public.mock_draft_rooms,
  p_actor_id uuid,
  p_actor_name text,
  p_options jsonb
)
returns text
language plpgsql
set search_path = ''
as $$
declare
  v_seat integer := (p_options ->> 'seat')::integer;
  v_member_id uuid;
begin
  select s.member_id into v_member_id
    from public.mock_draft_seats s
   where s.room_id = p_room.id
     and s.seat = v_seat;
  if v_member_id is null then
    return 'seat_empty';
  end if;
  if v_member_id = p_room.owner_id then
    return 'unchanged';
  end if;
  update public.mock_draft_rooms r set owner_id = v_member_id where r.id = p_room.id;
  perform public.mock_draft_int_send_state(p_room.id, p_actor_name, false, v_seat);
  perform public.mock_draft_int_log(
    p_room.id, p_actor_id, 'room.hand_over', jsonb_build_object('seat', v_seat)
  );
  return 'ok';
end;
$$;

-- p_action: start, pause, resume, settings, reset_clock, expire_clock, hand_over or
-- close. start, settings, reset_clock and hand_over need the room owner as actor.
-- For pause, resume, expire_clock and close the caller decides who may.
create function public.mock_draft_set_state(
  p_room_id uuid,
  p_action text,
  p_actor_id uuid default null,
  p_actor_name text default null,
  p_automatic boolean default false,
  p_options jsonb default '{}'::jsonb
)
returns public.mock_draft_result
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms := public.mock_draft_int_lock_room(p_room_id);
  v_allowed text[] := case p_action
    when 'start' then array['lobby']
    when 'pause' then array['live']
    when 'resume' then array['paused']
    when 'settings' then array['lobby', 'paused']
    when 'reset_clock' then array['live', 'paused']
    when 'expire_clock' then array['live']
    when 'hand_over' then array['lobby', 'live', 'paused']
    when 'close' then array['lobby', 'live', 'paused']
  end;
  v_status text;
begin
  if v_allowed is null then
    raise exception 'mock draft state action is not known';
  end if;
  v_status := public.mock_draft_int_refusal(v_room, v_allowed);
  if v_status is null
     and p_action in ('start', 'settings', 'reset_clock', 'hand_over')
     and not public.mock_draft_int_is_owner(v_room, p_actor_id) then
    v_status := 'not_owner';
  end if;
  if v_status is not null then
    return public.mock_draft_int_result(p_room_id, v_status);
  end if;

  v_status := 'ok';
  case p_action
    when 'start' then
      v_status := public.mock_draft_int_start(v_room, p_actor_id, p_actor_name, p_options);
    when 'pause' then
      perform public.mock_draft_int_pause(v_room, p_actor_id, p_actor_name, p_automatic);
    when 'resume' then
      v_status := public.mock_draft_int_resume(v_room, p_actor_id, p_actor_name);
    when 'settings' then
      v_status := public.mock_draft_int_settings(v_room, p_actor_id, p_actor_name, p_options);
    when 'reset_clock' then
      perform public.mock_draft_int_restart_clock(p_room_id);
      perform public.mock_draft_int_send_state(p_room_id, p_actor_name);
      perform public.mock_draft_int_log(p_room_id, p_actor_id, 'room.reset_clock');
    when 'expire_clock' then
      -- Nobody is picked for, so the passed deadline must not stay first in line.
      if v_room.cpu_autopick or v_room.pick_deadline_at is null
         or v_room.pick_deadline_at > clock_timestamp() then
        v_status := 'not_due';
      else
        update public.mock_draft_rooms r set pick_deadline_at = null where r.id = p_room_id;
        perform public.mock_draft_int_send_state(p_room_id, null, true);
      end if;
    when 'hand_over' then
      v_status := public.mock_draft_int_hand_over(v_room, p_actor_id, p_actor_name, p_options);
    when 'close' then
      update public.mock_draft_rooms r
         set closed_at = clock_timestamp(),
             pick_deadline_at = null
       where r.id = p_room_id;
      perform public.mock_draft_int_send_state(p_room_id, p_actor_name, p_automatic);
      perform public.mock_draft_int_log(
        p_room_id, p_actor_id, 'room.close', jsonb_build_object('automatic', p_automatic)
      );
  end case;
  return public.mock_draft_int_result(p_room_id, v_status);
end;
$$;

-- ---------------------------------------------------------------------------
-- Seats
-- ---------------------------------------------------------------------------

-- A member sits down, before the start or in place of a computer team after it.
create function public.mock_draft_claim_seat(
  p_room_id uuid,
  p_seat integer,
  p_member_id uuid,
  p_display_name text,
  p_team_name text default null,
  p_badge_style text default null,
  p_badge_label text default null,
  p_badge_role_name text default null
)
returns public.mock_draft_result
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms := public.mock_draft_int_lock_room(p_room_id);
  v_refusal text := public.mock_draft_int_refusal(v_room, array['lobby', 'live', 'paused']);
  v_seat public.mock_draft_seats;
  v_own_seat integer;
  v_key uuid;
  v_result public.mock_draft_result;
begin
  if p_member_id is null or p_display_name is null then
    raise exception 'mock draft seat claim needs a member and a display name';
  end if;
  if v_refusal is null then
    select s.seat into v_own_seat
      from public.mock_draft_seats s
     where s.room_id = p_room_id
       and s.member_id = p_member_id;
    select * into v_seat
      from public.mock_draft_seats s
     where s.room_id = p_room_id
       and s.seat = p_seat
       for update;
    v_refusal := case
      when v_own_seat is not null then 'already_seated'
      when v_seat.room_id is null then 'seat_not_found'
      when v_seat.member_id is not null then 'seat_taken'
    end;
  end if;
  if v_refusal is not null then
    v_result := public.mock_draft_int_result(p_room_id, v_refusal);
    v_result.seat := v_own_seat;
    return v_result;
  end if;

  insert into public.mock_draft_member_views (room_id, member_id, last_seen_at)
  values (p_room_id, p_member_id, clock_timestamp())
  on conflict (room_id, member_id) do update set last_seen_at = excluded.last_seen_at
  returning member_key into strict v_key;

  update public.mock_draft_seats s
     set member_id = p_member_id,
         member_key = v_key,
         is_computer = false,
         display_name = p_display_name,
         badge_style = p_badge_style,
         badge_label = p_badge_label,
         badge_role_name = p_badge_role_name,
         team_name = p_team_name,
         cpu_plan = null,
         resolved_cpu_plan = null,
         autopick = false,
         consecutive_timeouts = 0,
         last_seen_at = clock_timestamp()
   where s.room_id = p_room_id
     and s.seat = p_seat;

  perform public.mock_draft_int_send_seat(p_room_id, p_seat, 'take', p_display_name);
  perform public.mock_draft_int_log(
    p_room_id, p_member_id, 'seat.take', jsonb_build_object('seat', p_seat)
  );
  perform public.mock_draft_int_seat_clock(p_room_id, p_seat, p_display_name);

  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.seat := p_seat;
  v_result.member_key := v_key;
  return v_result;
end;
$$;

-- p_action: "leave" is the member's own choice, "open" is the owner's.
create function public.mock_draft_vacate_seat(
  p_room_id uuid,
  p_seat integer,
  p_action text,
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
  v_refusal text := public.mock_draft_int_refusal(v_room, array['lobby', 'live', 'paused']);
  v_member_id uuid;
  v_result public.mock_draft_result;
begin
  if p_action is null or p_action not in ('leave', 'open') then
    raise exception 'mock draft seat action is not known';
  end if;
  if v_refusal is null then
    select s.member_id into v_member_id
      from public.mock_draft_seats s
     where s.room_id = p_room_id
       and s.seat = p_seat
       for update;
    v_refusal := case
      when p_action = 'open' and not public.mock_draft_int_is_owner(v_room, p_actor_id) then 'not_owner'
      when v_member_id is null then 'seat_empty'
      when p_action = 'leave' and v_member_id is distinct from p_actor_id then 'not_your_seat'
    end;
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  -- The seat trigger from 0458 clears the rest and makes it a computer team.
  update public.mock_draft_seats s
     set member_id = null
   where s.room_id = p_room_id
     and s.seat = p_seat;

  perform public.mock_draft_int_send_seat(p_room_id, p_seat, p_action, p_actor_name);
  perform public.mock_draft_int_log(
    p_room_id, p_actor_id, 'seat.' || p_action, jsonb_build_object('seat', p_seat)
  );
  perform public.mock_draft_int_seat_clock(p_room_id, p_seat, p_actor_name);

  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.seat := p_seat;
  return v_result;
end;
$$;

-- p_action: "autopick" is the owner's switch. "auto" is the member coming back, and
-- can only turn it off. Either way the count of missed picks starts again.
create function public.mock_draft_set_autopick(
  p_room_id uuid,
  p_seat integer,
  p_autopick boolean,
  p_action text,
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
  v_refusal text := public.mock_draft_int_refusal(v_room, array['lobby', 'live', 'paused']);
  v_seat public.mock_draft_seats;
  v_result public.mock_draft_result;
begin
  if p_autopick is null or p_action is null or p_action not in ('autopick', 'auto')
     or (p_action = 'auto' and p_autopick) then
    raise exception 'mock draft autopick change is not known';
  end if;
  if v_refusal is null then
    select * into v_seat
      from public.mock_draft_seats s
     where s.room_id = p_room_id
       and s.seat = p_seat
       for update;
    v_refusal := case
      when p_action = 'autopick' and not public.mock_draft_int_is_owner(v_room, p_actor_id)
        then 'not_owner'
      when v_seat.member_id is null then 'seat_empty'
      when p_action = 'auto' and v_seat.member_id is distinct from p_actor_id then 'not_your_seat'
    end;
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  update public.mock_draft_seats s
     set autopick = p_autopick,
         consecutive_timeouts = 0
   where s.room_id = p_room_id
     and s.seat = p_seat;
  if v_seat.autopick = p_autopick then
    return public.mock_draft_int_result(p_room_id, 'unchanged');
  end if;

  perform public.mock_draft_int_send_seat(p_room_id, p_seat, p_action, p_actor_name);
  if p_action = 'autopick' then
    perform public.mock_draft_int_log(p_room_id, p_actor_id, 'seat.autopick', jsonb_build_object(
      'seat', p_seat, 'autopick', p_autopick
    ));
  end if;
  perform public.mock_draft_int_seat_clock(p_room_id, p_seat, p_actor_name);

  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.seat := p_seat;
  return v_result;
end;
$$;

-- p_changes: any of teamName (null clears it) and displayName, by the member in the
-- seat, or cpuPlan for a computer team, by the owner in the lobby.
create function public.mock_draft_edit_seat(
  p_room_id uuid,
  p_seat integer,
  p_changes jsonb,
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
  v_plan boolean := coalesce(p_changes ? 'cpuPlan', false);
  v_refusal text := public.mock_draft_int_refusal(
    v_room, case when v_plan then array['lobby'] else array['lobby', 'live', 'paused'] end
  );
  v_seat public.mock_draft_seats;
  v_result public.mock_draft_result;
begin
  if v_plan = coalesce(p_changes ?| array['teamName', 'displayName'], false) then
    raise exception 'mock draft seat edit needs names or a plan, not both';
  end if;
  if v_refusal is null then
    select * into v_seat
      from public.mock_draft_seats s
     where s.room_id = p_room_id
       and s.seat = p_seat
       for update;
    v_refusal := case
      when v_seat.room_id is null then 'seat_not_found'
      when v_plan and not public.mock_draft_int_is_owner(v_room, p_actor_id) then 'not_owner'
      when v_plan and not v_seat.is_computer then 'seat_taken'
      when not v_plan and (p_actor_id is null or v_seat.member_id is distinct from p_actor_id)
        then 'not_your_seat'
    end;
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  update public.mock_draft_seats s
     set team_name = case when p_changes ? 'teamName' then p_changes ->> 'teamName' else s.team_name end,
         display_name = case
           when p_changes ? 'displayName' then p_changes ->> 'displayName' else s.display_name
         end,
         cpu_plan = case when v_plan then p_changes ->> 'cpuPlan' else s.cpu_plan end
   where s.room_id = p_room_id
     and s.seat = p_seat;

  perform public.mock_draft_int_send_seat(p_room_id, p_seat, 'edit', p_actor_name);
  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.seat := p_seat;
  return v_result;
end;
$$;

-- The owner's hand-set order, in the lobby. Seat i gets what seat p_from[i] held.
create function public.mock_draft_order_seats(
  p_room_id uuid,
  p_from integer[],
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
  v_seat integer;
begin
  if v_refusal is null and not public.mock_draft_int_is_owner(v_room, p_actor_id) then
    v_refusal := 'not_owner';
  end if;
  -- Every seat number exactly once.
  if v_refusal is null
     and (select array_agg(x order by x) from unnest(p_from) x) is distinct from
         (select array_agg(n order by n) from generate_series(1, v_room.teams) n) then
    v_refusal := 'bad_order';
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  perform public.mock_draft_int_move_seats(p_room_id, p_from);
  for v_seat in select n from generate_series(1, v_room.teams) n where p_from[n] <> n order by n loop
    perform public.mock_draft_int_send_seat(p_room_id, v_seat, 'edit', p_actor_name);
  end loop;
  return public.mock_draft_int_result(p_room_id, 'ok');
end;
$$;

-- ---------------------------------------------------------------------------
-- Chat
-- ---------------------------------------------------------------------------

-- The caller has checked, filtered and rate limited the text. A null p_sender_id is
-- a system line, which names teams by seat number and never a person.
create function public.mock_draft_post_message(
  p_room_id uuid,
  p_message_id uuid,
  p_body text,
  p_sender_id uuid default null,
  p_sender_name text default null,
  p_badge_style text default null,
  p_badge_label text default null,
  p_badge_role_name text default null
)
returns public.mock_draft_result
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms := public.mock_draft_int_lock_room(p_room_id);
  v_refusal text := public.mock_draft_int_refusal(
    v_room, array['lobby', 'live', 'paused', 'complete']
  );
  v_seat integer;
  v_key uuid;
  v_sent_at timestamptz;
  v_result public.mock_draft_result;
begin
  if p_message_id is null then
    raise exception 'mock draft message id is required';
  end if;
  if v_refusal is null and p_sender_id is not null then
    select s.seat into v_seat
      from public.mock_draft_seats s
     where s.room_id = p_room_id
       and s.member_id = p_sender_id;
    select v.member_key into v_key
      from public.mock_draft_member_views v
     where v.room_id = p_room_id
       and v.member_id = p_sender_id;
    v_refusal := case
      when not v_room.chat then 'chat_off'
      when v_key is null then 'not_in_room'
      when v_room.watch = 'seated' and v_seat is null
           and not public.mock_draft_int_is_owner(v_room, p_sender_id) then 'not_in_room'
      when exists (
        select 1 from public.mock_draft_mutes m
         where m.room_id = p_room_id and m.member_id = p_sender_id
      ) then 'muted'
    end;
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  insert into public.mock_draft_messages (
    id, room_id, is_system, sender_id, sender_key, sender_seat, sender_name,
    badge_style, badge_label, badge_role_name, body
  )
  values (
    p_message_id, p_room_id, p_sender_id is null, p_sender_id, v_key, v_seat, p_sender_name,
    p_badge_style, p_badge_label, p_badge_role_name, p_body
  )
  on conflict (id) do nothing
  returning created_at into v_sent_at;
  if v_sent_at is null then
    return public.mock_draft_int_result(p_room_id, 'duplicate_message');
  end if;

  perform public.mock_draft_int_send(p_room_id, 'chat', jsonb_build_object(
    'messageId', p_message_id,
    'seat', v_seat,
    'name', p_sender_name,
    'badge', case
      when p_badge_style is not null
        then jsonb_build_object('style', p_badge_style, 'label', p_badge_label)
    end,
    'text', p_body,
    'sentAt', v_sent_at
  ));
  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.seat := v_seat;
  return v_result;
end;
$$;

-- The caller decides who may. Works in a finished or closed room too, for reports.
create function public.mock_draft_remove_message(
  p_room_id uuid,
  p_message_id uuid,
  p_actor_id uuid
)
returns public.mock_draft_result
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms := public.mock_draft_int_lock_room(p_room_id);
begin
  if v_room.id is null then
    return public.mock_draft_int_result(p_room_id, 'room_not_found');
  end if;
  update public.mock_draft_messages m
     set removed_at = clock_timestamp(),
         removed_by = p_actor_id
   where m.id = p_message_id
     and m.room_id = p_room_id
     and m.removed_at is null;
  if not found then
    return public.mock_draft_int_result(p_room_id, 'message_not_found');
  end if;
  perform public.mock_draft_int_send(
    p_room_id, 'chat_removed', jsonb_build_object('messageId', p_message_id)
  );
  perform public.mock_draft_int_log(
    p_room_id, p_actor_id, 'chat.remove', jsonb_build_object('messageId', p_message_id)
  );
  return public.mock_draft_int_result(p_room_id, 'ok');
end;
$$;

-- ---------------------------------------------------------------------------
-- Heartbeat and worker lease: no version change and no event
-- ---------------------------------------------------------------------------

create function public.mock_draft_heartbeat(p_room_id uuid, p_member_id uuid)
returns public.mock_draft_result
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room public.mock_draft_rooms;
  v_refusal text;
  v_seat integer;
  v_result public.mock_draft_result;
begin
  select * into v_room from public.mock_draft_rooms r where r.id = p_room_id;
  v_refusal := public.mock_draft_int_refusal(v_room, array['lobby', 'live', 'paused', 'complete']);
  if v_refusal is null then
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
  update public.mock_draft_seats s
     set last_seen_at = clock_timestamp()
   where s.room_id = p_room_id
     and s.member_id = p_member_id
  returning s.seat into v_seat;
  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.seat := v_seat;
  return v_result;
end;
$$;

-- Returns the token when the lease was won, or renewed with p_token. Null when
-- another worker holds it. The length is held between 5 and 300 seconds.
create function public.try_acquire_mock_draft_lease(
  p_room_id uuid,
  p_seconds integer default 30,
  p_token uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token uuid;
begin
  update public.mock_draft_rooms r
     set lease_token = coalesce(p_token, gen_random_uuid()),
         lease_expires_at = clock_timestamp()
           + make_interval(secs => least(greatest(p_seconds, 5), 300))
   where r.id = p_room_id
     and (
       r.lease_token is null
       or r.lease_expires_at <= clock_timestamp()
       or r.lease_token = p_token
     )
  returning r.lease_token into v_token;
  return v_token;
end;
$$;

-- False when the lease was no longer held with this token.
create function public.release_mock_draft_lease(p_room_id uuid, p_token uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.mock_draft_rooms r
     set lease_token = null,
         lease_expires_at = null
   where r.id = p_room_id
     and r.lease_token = p_token;
  return found;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function
  public.mock_draft_int_lock_room(uuid),
  public.mock_draft_int_refusal(public.mock_draft_rooms, text[]),
  public.mock_draft_int_result(uuid, text),
  public.mock_draft_int_seat_for_pick(integer, integer, text),
  public.mock_draft_int_next_pick(public.mock_draft_rooms),
  public.mock_draft_int_clock_ms(public.mock_draft_rooms, integer),
  public.mock_draft_int_is_owner(public.mock_draft_rooms, uuid),
  public.mock_draft_int_entry_id(uuid, integer),
  public.mock_draft_int_entry_refusal(public.mock_draft_rooms, jsonb, integer),
  public.mock_draft_int_send(uuid, text, jsonb),
  public.mock_draft_int_send_state(uuid, text, boolean, integer, jsonb),
  public.mock_draft_int_send_seat(uuid, integer, text, text),
  public.mock_draft_int_log(uuid, uuid, text, jsonb),
  public.mock_draft_int_restart_clock(uuid),
  public.mock_draft_int_seat_clock(uuid, integer, text),
  public.mock_draft_int_pause(public.mock_draft_rooms, uuid, text, boolean),
  public.mock_draft_int_move_seats(uuid, integer[]),
  public.mock_draft_int_start(public.mock_draft_rooms, uuid, text, jsonb),
  public.mock_draft_int_settings(public.mock_draft_rooms, uuid, text, jsonb),
  public.mock_draft_int_resume(public.mock_draft_rooms, uuid, text),
  public.mock_draft_int_hand_over(public.mock_draft_rooms, uuid, text, jsonb)
from public, anon, authenticated, service_role;

revoke all on function
  public.mock_draft_commit_pick(uuid, integer, jsonb, text, uuid, integer, text, boolean),
  public.mock_draft_change_pick(uuid, integer, jsonb, uuid, text),
  public.mock_draft_remove_picks(uuid, text, integer, uuid, text),
  public.mock_draft_set_state(uuid, text, uuid, text, boolean, jsonb),
  public.mock_draft_claim_seat(uuid, integer, uuid, text, text, text, text, text),
  public.mock_draft_vacate_seat(uuid, integer, text, uuid, text),
  public.mock_draft_set_autopick(uuid, integer, boolean, text, uuid, text),
  public.mock_draft_edit_seat(uuid, integer, jsonb, uuid, text),
  public.mock_draft_order_seats(uuid, integer[], uuid, text),
  public.mock_draft_post_message(uuid, uuid, text, uuid, text, text, text, text),
  public.mock_draft_remove_message(uuid, uuid, uuid),
  public.mock_draft_heartbeat(uuid, uuid),
  public.try_acquire_mock_draft_lease(uuid, integer, uuid),
  public.release_mock_draft_lease(uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.mock_draft_commit_pick(uuid, integer, jsonb, text, uuid, integer, text, boolean),
  public.mock_draft_change_pick(uuid, integer, jsonb, uuid, text),
  public.mock_draft_remove_picks(uuid, text, integer, uuid, text),
  public.mock_draft_set_state(uuid, text, uuid, text, boolean, jsonb),
  public.mock_draft_claim_seat(uuid, integer, uuid, text, text, text, text, text),
  public.mock_draft_vacate_seat(uuid, integer, text, uuid, text),
  public.mock_draft_set_autopick(uuid, integer, boolean, text, uuid, text),
  public.mock_draft_edit_seat(uuid, integer, jsonb, uuid, text),
  public.mock_draft_order_seats(uuid, integer[], uuid, text),
  public.mock_draft_post_message(uuid, uuid, text, uuid, text, text, text, text),
  public.mock_draft_remove_message(uuid, uuid, uuid),
  public.mock_draft_heartbeat(uuid, uuid),
  public.try_acquire_mock_draft_lease(uuid, integer, uuid),
  public.release_mock_draft_lease(uuid, uuid)
to service_role;

-- The number of hours is a setting now (owner decision after 0467).
comment on column public.mock_draft_rooms.closed_at is
  'Null is open. Cleanup may close, never delete, a paused room that has been idle for as long as the settings allow. It may delete only a room with pick_seq 0.';
