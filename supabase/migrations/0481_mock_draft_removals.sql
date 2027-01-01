-- A person the room owner removes stays out of that room for good (mock draft plan
-- section 21.4 item 24). Additive: one table, and five functions that now read it.
--
-- Access matrix
--   mock_draft_removals             anon: none   authenticated: none   service_role: all
--   mock_draft_int_is_removed()     nobody: only the functions below call it
--   claim_seat, vacate_seat, post_message, heartbeat
--                                   anon: none   authenticated: none   service_role: execute
--   mock_draft_topic_open()         anon: none   authenticated: execute   service_role: none
--                                   (the one exception, explained in 0469)
--
-- mock_draft_vacate_seat writes the row, in the transaction that empties the team,
-- when the owner opens another person's team. Leaving a team is not a removal, and
-- nor is an owner opening their own.
--
-- A removed person is refused in every room state, with removed_by_owner: no team,
-- no chat line, no sign of life, and no live channel. A changed browser can listen on,
-- on a channel it had already joined, until its access token expires (one hour by
-- default), because Realtime checks the policy only on a join and on a new token.
--
-- A row goes with its room, and with the account it names. Nothing else deletes one.

create table if not exists public.mock_draft_removals (
  room_id uuid not null references public.mock_draft_rooms(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  removed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (room_id, member_id)
);

create index if not exists mock_draft_removals_member_idx
  on public.mock_draft_removals (member_id);
create index if not exists mock_draft_removals_removed_by_idx
  on public.mock_draft_removals (removed_by);

comment on table public.mock_draft_removals is
  'People a room owner removed from a mock draft room. They cannot take a team, write, watch or listen there again. Service role only.';

alter table public.mock_draft_removals enable row level security;
create policy mock_draft_removals_service_role_all on public.mock_draft_removals
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_removals from public, anon, authenticated;
grant all on table public.mock_draft_removals to service_role;

create or replace function public.mock_draft_int_is_removed(p_room_id uuid, p_member_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.mock_draft_removals x
    where x.room_id = p_room_id
      and x.member_id = p_member_id
  )
$$;

comment on function public.mock_draft_int_is_removed(uuid, uuid) is
  'True when the owner removed this person from this mock draft room. False for a null person.';

-- As in 0468, with the removal check.
create or replace function public.mock_draft_claim_seat(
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
  if public.mock_draft_int_is_removed(p_room_id, p_member_id) then
    v_refusal := 'removed_by_owner';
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

-- As in 0468, and "open" also keeps the person out.
create or replace function public.mock_draft_vacate_seat(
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

  -- The owner opening their own team is not a removal, and nor is leaving.
  if p_action = 'open' and v_member_id is distinct from p_actor_id then
    insert into public.mock_draft_removals (room_id, member_id, removed_by)
    values (p_room_id, v_member_id, p_actor_id)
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

-- As in 0478, with the removal check.
create or replace function public.mock_draft_post_message(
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
  v_owner boolean := public.mock_draft_int_is_owner(v_room, p_sender_id);
  v_seat integer;
  v_key uuid;
  v_sent_at timestamptz;
  v_result public.mock_draft_result;
begin
  if p_message_id is null then
    raise exception 'mock draft message id is required';
  end if;
  if public.mock_draft_int_is_removed(p_room_id, p_sender_id) then
    v_refusal := 'removed_by_owner';
  end if;
  if v_refusal is null and p_sender_id is not null and not v_room.chat then
    v_refusal := 'chat_off';
  end if;
  if v_refusal is null
     and clock_timestamp() >= public.mock_draft_int_chat_closes_at(v_room) then
    v_refusal := 'chat_closed';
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
      when v_key is null then 'not_in_room'
      when v_room.watch = 'seated' and v_seat is null and not v_owner then 'not_in_room'
      when not v_owner and exists (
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
    'senderKey', v_key,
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

-- As in 0472, with the removal check.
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
  if public.mock_draft_int_is_removed(p_room_id, p_member_id) then
    v_refusal := 'removed_by_owner';
  end if;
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

-- As in 0469, with the removal check.
create or replace function public.mock_draft_topic_open()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
  and exists (
    select 1
    from public.mock_draft_rooms r
    where r.status in ('lobby', 'live', 'paused', 'complete')
      and r.closed_at is null
      and r.id = case
        when realtime.topic() ~ '^mock-draft:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        then substr(realtime.topic(), 12)::uuid
      end
      and not public.mock_draft_int_is_removed(r.id, auth.uid())
      and (
        r.watch = 'anyone'
        or r.owner_id = auth.uid()
        or exists (
          select 1
          from public.mock_draft_seats s
          where s.room_id = r.id
            and s.member_id = auth.uid()
        )
      )
  )
  and not exists (
    select 1
    from public.account_signup_records a
    where a.user_id = auth.uid()
      and a.suspended_at is not null
  )
$$;

revoke all on function public.mock_draft_int_is_removed(uuid, uuid)
  from public, anon, authenticated, service_role;

revoke all on function
  public.mock_draft_claim_seat(uuid, integer, uuid, text, text, text, text, text),
  public.mock_draft_vacate_seat(uuid, integer, text, uuid, text),
  public.mock_draft_post_message(uuid, uuid, text, uuid, text, text, text, text),
  public.mock_draft_heartbeat(uuid, uuid)
from public, anon, authenticated;
grant execute on function
  public.mock_draft_claim_seat(uuid, integer, uuid, text, text, text, text, text),
  public.mock_draft_vacate_seat(uuid, integer, text, uuid, text),
  public.mock_draft_post_message(uuid, uuid, text, uuid, text, text, text, text),
  public.mock_draft_heartbeat(uuid, uuid)
to service_role;

revoke all on function public.mock_draft_topic_open() from public, anon, authenticated, service_role;
grant execute on function public.mock_draft_topic_open() to authenticated;
