-- Opening a team removes the person who has it for good (0481), so the database is now
-- told which person the owner saw. When someone else has the team by then it answers
-- seat_moved, and nobody is removed.
--
-- Access matrix
--   mock_draft_vacate_seat()   anon: none   authenticated: none   service_role: execute
--
-- A new parameter makes a second function beside the old one, and the old one could
-- still be called without the person. So the old one is dropped, in the transaction
-- that makes the new one. Here the person may still be left out, because the code that
-- is running does that. 0483 makes them required once the code sends them.
--
-- removed_by goes too: nothing reads it, and mock_draft_room_events already records
-- who opened the team. The table had no rows.

drop function public.mock_draft_vacate_seat(uuid, integer, text, uuid, text);

-- As in 0481, with the person the owner saw.
create function public.mock_draft_vacate_seat(
  p_room_id uuid,
  p_seat integer,
  p_action text,
  p_actor_id uuid,
  p_actor_name text default null,
  p_expected_member_id uuid default null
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
      when p_action = 'open' and p_expected_member_id is not null
        and v_member_id is distinct from p_expected_member_id then 'seat_moved'
      when p_action = 'leave' and v_member_id is distinct from p_actor_id then 'not_your_seat'
    end;
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  -- The owner opening their own team is not a removal, and nor is leaving.
  if p_action = 'open' and v_member_id is distinct from p_actor_id then
    insert into public.mock_draft_removals (room_id, member_id)
    values (p_room_id, v_member_id)
    on conflict (room_id, member_id) do nothing;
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

revoke all on function public.mock_draft_vacate_seat(uuid, integer, text, uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.mock_draft_vacate_seat(uuid, integer, text, uuid, text, uuid)
  to service_role;

drop index public.mock_draft_removals_removed_by_idx;
alter table public.mock_draft_removals drop column removed_by;
