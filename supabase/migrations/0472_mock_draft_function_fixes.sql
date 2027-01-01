-- Fixes from the MD-T038 and MD-T039 review, and changing a room's settings in the
-- lobby (mock draft plan sections 6 and 12.2). Follows 0468 and 0471. One new
-- function, seven replaced bodies with the same arguments, one comment, and one
-- setting that changes only on a database that still holds the old number.
--
-- Access matrix
--   mock_draft_int_send, mock_draft_int_start, mock_draft_int_hand_over
--                      execute: nobody but the owner role. Internal helpers.
--   mock_draft_commit_pick, mock_draft_set_state, mock_draft_remove_message,
--   mock_draft_heartbeat, mock_draft_edit_lobby
--                      anon: none   authenticated: none   service_role: execute
--
-- What changes
--   - A forced computer pick by a person is refused unless that person is the room
--     owner. A worker's forced pick is refused when computer autopick is off.
--   - An automatic pause or close checks again under the lock that the room is still
--     idle. The caller passes the number of seconds, which comes from the settings.
--   - Handing over can name the person the screen showed, and starting can name the
--     settings the pool was built from. When either has changed, nothing happens.
--   - The heartbeat updates the seat before the view, as an account deletion does.
--   - Removing a chat line also removes its stored live event.
--
-- p_expected_pick_no in mock_draft_commit_pick must be the pick number the browser
-- showed, never one the server just read. Any other number answers pick_moved. That is
-- what stops a double click from drafting twice when one team has two picks in a row.

-- ---------------------------------------------------------------------------
-- Events
-- ---------------------------------------------------------------------------

-- Raises the version and sends one event with it. No table checks the actor's name,
-- so this does.
create or replace function public.mock_draft_int_send(p_room_id uuid, p_event text, p_payload jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_version bigint;
begin
  if char_length(p_payload ->> 'actorName') > 80 then
    raise exception 'mock draft actor name is too long' using errcode = '23514';
  end if;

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

-- ---------------------------------------------------------------------------
-- Picks
-- ---------------------------------------------------------------------------

-- p_entry is what savedPickFields returns in lib/mock-draft/types.ts.
-- p_force lets a computer or timer pick go in before its time. With an actor it is the
-- room owner telling the computer to pick, which works with autopick off too. Without
-- one it is the worker, when nobody is present. The worker and the tick never pass an
-- actor.
create or replace function public.mock_draft_commit_pick(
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

  if p_made_by = 'owner' or (coalesce(p_force, false) and p_actor_id is not null) then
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

-- ---------------------------------------------------------------------------
-- Room state
-- ---------------------------------------------------------------------------

-- p_options: cpuWeights (object), cpuPlans (seat number to the plan a "mix" team in
-- that seat gets, one for every seat), rookiePickValues (array, null for no value),
-- poolFor (the settings the pool was built from, see the check below).
create or replace function public.mock_draft_int_start(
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

-- p_options: seat, the seat of the member who becomes the room owner, and displayName,
-- the name the owner's screen showed for that seat.
create or replace function public.mock_draft_int_hand_over(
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
  if p_options ? 'displayName' and not exists (
    select 1
      from public.mock_draft_seats s
     where s.room_id = p_room.id
       and s.seat = v_seat
       and s.display_name = p_options ->> 'displayName'
  ) then
    return 'seat_moved';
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
-- For pause, resume, expire_clock and close the caller decides who may. An automatic
-- pause or close needs idleSeconds in p_options.
create or replace function public.mock_draft_set_state(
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
  v_idle interval;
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

  -- Someone may have come back since the caller looked.
  if p_automatic and p_action in ('pause', 'close') then
    if coalesce((p_options ->> 'idleSeconds')::integer, 0) < 1 then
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
-- Lobby settings
-- ---------------------------------------------------------------------------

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

-- ---------------------------------------------------------------------------
-- Chat and heartbeat
-- ---------------------------------------------------------------------------

-- The caller decides who may. Works in a finished or closed room too, for reports.
create or replace function public.mock_draft_remove_message(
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
  -- The stored event can be replayed for up to 72 hours, with the text in it. The
  -- table belongs to Supabase, so a failure here must not stop the removal.
  begin
    delete from realtime.messages m
     where m.topic = 'mock-draft:' || p_room_id::text
       and m.event = 'chat'
       and m.payload ->> 'messageId' = p_message_id::text;
  exception when others then
    raise warning 'mock draft chat event not removed: %', sqlerrm;
  end;
  perform public.mock_draft_int_send(
    p_room_id, 'chat_removed', jsonb_build_object('messageId', p_message_id)
  );
  perform public.mock_draft_int_log(
    p_room_id, p_actor_id, 'chat.remove', jsonb_build_object('messageId', p_message_id)
  );
  return public.mock_draft_int_result(p_room_id, 'ok');
end;
$$;

create or replace function public.mock_draft_heartbeat(p_room_id uuid, p_member_id uuid)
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
  v_result := public.mock_draft_int_result(p_room_id, 'ok');
  v_result.seat := v_seat;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function
  public.mock_draft_int_send(uuid, text, jsonb),
  public.mock_draft_int_start(public.mock_draft_rooms, uuid, text, jsonb),
  public.mock_draft_int_hand_over(public.mock_draft_rooms, uuid, text, jsonb)
from public, anon, authenticated, service_role;

revoke all on function
  public.mock_draft_commit_pick(uuid, integer, jsonb, text, uuid, integer, text, boolean),
  public.mock_draft_set_state(uuid, text, uuid, text, boolean, jsonb),
  public.mock_draft_remove_message(uuid, uuid, uuid),
  public.mock_draft_heartbeat(uuid, uuid),
  public.mock_draft_edit_lobby(uuid, jsonb, uuid, text)
from public, anon, authenticated;

grant execute on function
  public.mock_draft_commit_pick(uuid, integer, jsonb, text, uuid, integer, text, boolean),
  public.mock_draft_set_state(uuid, text, uuid, text, boolean, jsonb),
  public.mock_draft_remove_message(uuid, uuid, uuid),
  public.mock_draft_heartbeat(uuid, uuid),
  public.mock_draft_edit_lobby(uuid, jsonb, uuid, text)
to service_role;

-- ---------------------------------------------------------------------------
-- Text and seed corrections
-- ---------------------------------------------------------------------------

-- 0467 said 24 hours. The owner chose 72 and made it a setting.
comment on column public.mock_draft_rooms.closed_at is
  'Null is open. Cleanup may close, never delete, a paused room that has been idle for the time in the mock draft settings (72 hours by default). It may delete only a room with pick_seq 0.';

-- 0456 seeds a new database with 12. The live row already holds 16, so this changes
-- nothing there.
update public.mock_draft_settings
   set settings = jsonb_set(settings, '{injury,highRiskGames}', '16'::jsonb)
 where id = 'global'
   and settings #> '{injury,highRiskGames}' = '12'::jsonb;
