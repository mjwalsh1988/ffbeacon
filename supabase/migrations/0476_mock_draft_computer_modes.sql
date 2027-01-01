-- Computer team modes as open slugs, and an even deal of them (mock draft plan section
-- 21.4, items 13 and 14). Two checks replaced and two functions with the same arguments.
-- No table, column or policy changes.
--
-- Access matrix
--   mock_draft_seats   unchanged
--   mock_draft_int_start, mock_draft_seats_forget_member
--                      anon: none   authenticated: none
--                      Internal helper and trigger function, grants as they were.
--
-- What changes
--   - The checks on cpu_plan and resolved_cpu_plan listed every mode by name, so a new
--     mode needed a migration. They now check the shape only. Which modes exist, and
--     which a room may use, is checked in lib/mock-draft/cpu-modes before a write.
--     'mix' stays the word for random. It is a choice, never a result.
--   - The start gives the first mode in the deal to the first random team, the second
--     to the second and so on, after any shuffle. Before, it read the deal by seat
--     number, so people sitting between computer teams could leave the modes uneven.
--   - A team the computer takes over mid-draft gets the mode named in the room's own
--     frozen weights (takeoverMode).

alter table public.mock_draft_seats
  drop constraint mock_draft_seats_cpu_plan_check,
  drop constraint mock_draft_seats_resolved_cpu_plan_check,
  add constraint mock_draft_seats_cpu_plan_check
    check (cpu_plan ~ '^[a-z][a-z0-9_-]{0,31}$'),
  add constraint mock_draft_seats_resolved_cpu_plan_check
    check (resolved_cpu_plan ~ '^[a-z][a-z0-9_-]{0,31}$' and resolved_cpu_plan <> 'mix');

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
     set resolved_cpu_plan = s.cpu_plan
   where s.room_id = p_room.id
     and s.is_computer
     and s.cpu_plan <> 'mix';
  update public.mock_draft_seats s
     set resolved_cpu_plan = coalesce(
           p_options -> 'cpuPlans' ->> d.turn::text,
           p_options -> 'cpuWeights' ->> 'takeoverMode',
           'balanced'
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

create or replace function public.mock_draft_seats_forget_member()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
  v_closed_at timestamptz;
  v_mode text;
begin
  if old.member_id is null or new.member_id is not null then
    return new;
  end if;

  new.member_key := null;
  new.display_name := null;
  new.badge_style := null;
  new.badge_label := null;
  new.badge_role_name := null;
  new.team_name := null;
  new.autopick := false;
  new.consecutive_timeouts := 0;
  new.last_seen_at := null;

  select r.status, r.closed_at, coalesce(r.cpu_weights ->> 'takeoverMode', 'balanced')
    into v_status, v_closed_at, v_mode
    from public.mock_draft_rooms r
   where r.id = new.room_id;

  if v_closed_at is null and v_status = 'lobby' then
    new.is_computer := true;
    new.cpu_plan := coalesce(new.cpu_plan, 'mix');
  elsif v_closed_at is null and v_status in ('live', 'paused') then
    new.is_computer := true;
    new.cpu_plan := coalesce(new.cpu_plan, v_mode);
    new.resolved_cpu_plan := coalesce(new.resolved_cpu_plan, v_mode);
  end if;
  return new;
end;
$$;

revoke execute on function public.mock_draft_int_start(public.mock_draft_rooms, uuid, text, jsonb)
  from public, anon, authenticated, service_role;
revoke execute on function public.mock_draft_seats_forget_member() from public, anon, authenticated;
