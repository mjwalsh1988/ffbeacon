-- Every mock draft pick keeps the player's draft position and age from the room's player
-- pool (mock draft plan section 21.4 item 30). The pool is deleted when a draft ends, so
-- until now both were lost. Additive: three empty columns and two replaced bodies with
-- the same arguments. Picks made before this stay null.
--
-- Access matrix
--   mock_draft_picks   anon: none   authenticated: none   service_role: all (unchanged, 0459)
--   mock_draft_commit_pick, mock_draft_change_pick
--                      anon: none   authenticated: none   service_role: execute
--
-- A caller that leaves the new keys out of p_entry still works and stores null. Changing
-- a pick replaces all three with the new player's. Removing a pick deletes its row.

alter table public.mock_draft_picks
  add column if not exists adp numeric,
  add column if not exists adp_as_of date,
  add column if not exists player_age numeric,
  add constraint mock_draft_picks_player_facts_check check (
    (adp is null or adp > 0)
    and (player_age is null or player_age > 0)
    and (adp_as_of is null or adp is not null)
    and (player_id is not null or num_nonnulls(adp, adp_as_of, player_age) = 0)
  );

comment on column public.mock_draft_picks.adp is
  'Average draft position the room showed at pick time, from its frozen pool. Null when the pool had none, never zero. Null on picks made before 0484.';
comment on column public.mock_draft_picks.adp_as_of is
  'The date that draft position last changed, as the pool had it. Null when not known.';
comment on column public.mock_draft_picks.player_age is
  'Age in years with its fraction, from the same pool, which is frozen when the draft starts. Null when not known.';

-- p_entry is what pickPayload returns in lib/mock-draft/server/room-pool.ts. The rest of
-- both functions is as it was in 0472 and 0468.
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
    player_id, rookie_class_year, player_name, player_position, nfl_team, overall_rank, value,
    adp, adp_as_of, player_age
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
    (p_entry ->> 'value')::numeric,
    (p_entry ->> 'adp')::numeric,
    (p_entry ->> 'adpAsOf')::date,
    (p_entry ->> 'age')::numeric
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

create or replace function public.mock_draft_change_pick(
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
         value = (p_entry ->> 'value')::numeric,
         adp = (p_entry ->> 'adp')::numeric,
         adp_as_of = (p_entry ->> 'adpAsOf')::date,
         player_age = (p_entry ->> 'age')::numeric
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

revoke all on function public.mock_draft_commit_pick(uuid, integer, jsonb, text, uuid, integer, text, boolean)
  from public, anon, authenticated;
grant execute on function public.mock_draft_commit_pick(uuid, integer, jsonb, text, uuid, integer, text, boolean)
  to service_role;
revoke all on function public.mock_draft_change_pick(uuid, integer, jsonb, uuid, text)
  from public, anon, authenticated;
grant execute on function public.mock_draft_change_pick(uuid, integer, jsonb, uuid, text)
  to service_role;
