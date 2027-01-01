-- "Undo last pick" picked the wrong pick after a change (mock draft plan section
-- 12.6). Follows 0468. Additive: a column default, one new helper and two replaced
-- function bodies. No stored row changes.
--
-- Access matrix
--   mock_draft_int_last_pick, mock_draft_int_send_state
--                             execute: nobody but the owner role. Internal helpers.
--   mock_draft_remove_picks   anon: none   authenticated: none   service_role: execute
--
-- 0468 took the pick with the highest seq. A changed pick gets a new seq, so after
-- the owner changed pick 3 at pick 40, undo removed pick 3 instead of pick 39. The
-- row's created_at is not touched by a change, and a refilled pick is a new row, so
-- created_at says which pick was really made last.
--
-- For that, created_at must be the time of the insert. Its old default, now(), is the
-- start of the transaction, which can be earlier than the pick that went in while
-- this one waited for the room lock. clock_timestamp() is read after the lock.
--
-- A browser cannot work out the last pick, because a change replaces the seq and time
-- it holds. So the state and pick_removed events carry lastPickNo, the pick that undo
-- takes back next. It is null when no pick is left.
--
-- Undo needs that number back. When another pick is the last one, or no number is
-- given, it answers pick_moved and removes nothing, so a double press cannot take
-- back two picks.

alter table public.mock_draft_picks
  alter column created_at set default clock_timestamp();
comment on column public.mock_draft_picks.created_at is
  'Wall clock time this pick was made. A change to the pick does not touch it, so the newest one is the pick that undo takes back.';

-- The pick that was made last. Null when there is none.
create function public.mock_draft_int_last_pick(p_room_id uuid)
returns integer
language sql
stable
set search_path = ''
as $$
  select p.pick_no::integer
    from public.mock_draft_picks p
   where p.room_id = p_room_id
   order by p.created_at desc, p.pick_no desc
   limit 1;
$$;

create or replace function public.mock_draft_int_send_state(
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
           'lastPickNo', public.mock_draft_int_last_pick(p_room_id),
           'settings', p_settings
         )
    into strict v_payload
    from public.mock_draft_rooms r
   where r.id = p_room_id;
  perform public.mock_draft_int_send(p_room_id, 'state', v_payload);
end;
$$;

-- p_action: "remove" takes out one pick, "undo" the last one made (p_pick_no is the
-- pick the owner's screen named), "rewind" a pick and every pick after it. Pauses a
-- live room first.
create or replace function public.mock_draft_remove_picks(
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
      v_first := public.mock_draft_int_last_pick(p_room_id);
    end if;
    select array_agg(p.pick_no::integer order by p.pick_no) into v_pick_nos
      from public.mock_draft_picks p
     where p.room_id = p_room_id
       and (p.pick_no = v_first or (p_action = 'rewind' and p.pick_no > v_first));
    if v_pick_nos is null or v_pick_nos[1] <> v_first then
      v_refusal := 'pick_not_made';
    elsif p_pick_no is distinct from v_first then
      v_refusal := 'pick_moved';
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
    'lastPickNo', public.mock_draft_int_last_pick(p_room_id),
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

revoke all on function
  public.mock_draft_int_last_pick(uuid),
  public.mock_draft_int_send_state(uuid, text, boolean, integer, jsonb)
from public, anon, authenticated, service_role;

revoke all on function public.mock_draft_remove_picks(uuid, text, integer, uuid, text)
  from public, anon, authenticated;
grant execute on function public.mock_draft_remove_picks(uuid, text, integer, uuid, text)
  to service_role;
