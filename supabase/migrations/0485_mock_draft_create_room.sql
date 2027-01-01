-- Making a mock draft room is one save (mock draft plan section 21.4 item 34). The room
-- and its teams were two saves, so a failure between them could leave a room with no
-- teams, which can never start and uses up one of the owner's open rooms. Additive: one
-- new function, nothing replaced.
--
-- Access matrix
--   mock_draft_create_room()   anon: none   authenticated: none   service_role: execute
--
-- Answers:
--   ok               the room and all its teams are saved
--   too_many_rooms   the owner already has p_max_open open rooms, nothing is saved
--   code_taken       another room has that share code, nothing is saved, send a new one
-- Anything else raises, which undoes the whole call.
--
-- The settings are checked in lib/mock-draft/server/room-input.ts before the call. The
-- table checks from 0457, 0458, 0467 and 0476 still hold here.

create function public.mock_draft_create_room(
  p_owner_id uuid,
  p_share_code text,
  p_settings jsonb,
  p_cpu_plans text[],
  p_max_open integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_room_id uuid;
  v_teams smallint := (p_settings ->> 'teams')::smallint;
begin
  if p_owner_id is null or p_max_open is null then
    raise exception 'mock draft room needs an owner and an open room limit';
  end if;
  if v_teams is null or cardinality(p_cpu_plans) is distinct from v_teams::integer then
    raise exception 'mock draft room needs one computer mode per team';
  end if;

  -- One at a time per owner, so two requests cannot both take the last open place.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('mock_draft_create_room:' || p_owner_id::text, 0)
  );
  if (
    select count(*)
      from public.mock_draft_rooms r
     where r.owner_id = p_owner_id
       and r.closed_at is null
       and r.status <> 'complete'
  ) >= p_max_open then
    return 'too_many_rooms';
  end if;

  insert into public.mock_draft_rooms (
    share_code, owner_id, created_by, name, draft_kind, format_slug, teams, rounds, lineup,
    draft_order, seat_order, pick_timer_seconds, cpu_autopick, cpu_pick_speed_seconds,
    rookie_picks, rookie_rounds, rookie_class_year, watch, chat
  )
  values (
    p_share_code,
    p_owner_id,
    p_owner_id,
    p_settings ->> 'roomName',
    p_settings ->> 'draftKind',
    p_settings ->> 'formatSlug',
    v_teams,
    (p_settings ->> 'rounds')::smallint,
    p_settings -> 'lineup',
    p_settings ->> 'draftOrder',
    p_settings ->> 'seatOrder',
    (p_settings ->> 'pickTimerSeconds')::integer,
    (p_settings ->> 'cpuAutopick')::boolean,
    (p_settings ->> 'cpuPickSpeedSeconds')::smallint,
    (p_settings ->> 'rookiePicks')::boolean,
    (p_settings ->> 'rookieRounds')::smallint,
    (p_settings ->> 'rookieClassYear')::smallint,
    p_settings ->> 'watch',
    (p_settings ->> 'chat')::boolean
  )
  on conflict (share_code) do nothing
  returning id into v_room_id;
  if v_room_id is null then
    return 'code_taken';
  end if;

  insert into public.mock_draft_seats (room_id, seat, cpu_plan)
  select v_room_id, t.seat, t.plan
    from unnest(p_cpu_plans) with ordinality as t(plan, seat);
  return 'ok';
end;
$$;

revoke all on function public.mock_draft_create_room(uuid, text, jsonb, text[], integer)
  from public, anon, authenticated;
grant execute on function public.mock_draft_create_room(uuid, text, jsonb, text[], integer)
  to service_role;
