-- A mock draft start checks that the computer teams are the ones the modes were dealt
-- for (mock draft plan section 21.4, item 21).
-- One function with the same arguments. No table, column or policy changes.
--
-- Access matrix
--   mock_draft_int_start   anon: none   authenticated: none   service_role: none
--                          Internal helper, called by the room functions only.
--
-- What changes
--   - p_options may carry computerPlans, the number of computer teams on each plan.
--     When it no longer matches the seats, the start returns settings_moved. Without
--     the key nothing changes.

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
  v_takeover_mode text;
begin
  if jsonb_typeof(p_options -> 'cpuWeights') is distinct from 'object'
     or jsonb_typeof(p_options -> 'cpuPlans') is distinct from 'object' then
    raise exception 'mock draft start needs cpuWeights and cpuPlans';
  end if;
  v_takeover_mode := p_options -> 'cpuWeights' ->> 'takeoverMode';
  if v_takeover_mode is null
     or v_takeover_mode !~ '^[a-z][a-z0-9_-]{0,31}$'
     or v_takeover_mode = 'mix' then
    raise exception 'mock draft start needs cpuWeights.takeoverMode';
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

  -- The modes were dealt for these computer teams. A seat taken or left since then
  -- would break the fewest and most a mode declares, so the start is tried again.
  if p_options ? 'computerPlans'
     and p_options -> 'computerPlans' is distinct from (
       select coalesce(jsonb_object_agg(t.plan, t.teams), '{}'::jsonb)
         from (
           select coalesce(s.cpu_plan, 'mix') as plan, count(*) as teams
             from public.mock_draft_seats s
            where s.room_id = p_room.id
              and s.is_computer
            group by 1
         ) t
     ) then
    return 'settings_moved';
  end if;

  if p_room.seat_order = 'random' then
    perform public.mock_draft_int_move_seats(
      p_room.id,
      (select array_agg(n order by random()) from generate_series(1, p_room.teams) n)
    );
  end if;
  update public.mock_draft_seats s
     set resolved_cpu_plan = s.cpu_plan
   where s.room_id = p_room.id
     and s.is_computer
     and s.cpu_plan <> 'mix';
  update public.mock_draft_seats s
     set resolved_cpu_plan = coalesce(
           p_options -> 'cpuPlans' ->> d.turn::text,
           v_takeover_mode
         )
    from (
      select r.seat, row_number() over (order by r.seat) as turn
        from public.mock_draft_seats r
       where r.room_id = p_room.id
         and r.is_computer
         and r.cpu_plan = 'mix'
    ) d
   where s.room_id = p_room.id
     and s.seat = d.seat;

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

revoke execute on function public.mock_draft_int_start(public.mock_draft_rooms, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
