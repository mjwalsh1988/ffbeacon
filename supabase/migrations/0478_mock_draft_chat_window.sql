-- Mock draft chat closes a while after the draft finishes (mock draft plan section
-- 21.4, item 18). Follows 0474. One new internal helper and one replaced function with
-- the same arguments. No table, column, row or policy changes.
--
-- Access matrix
--   mock_draft_int_chat_closes_at
--                      anon: none   authenticated: none   service_role: none
--                      Internal helper, called by the room functions only.
--   mock_draft_post_message
--                      anon: none   authenticated: none   service_role: execute
--
-- What changes
--   - In a finished room, mock_draft_post_message answers chat_closed from the finish
--     time plus the admin setting chat.chatAfterFinishMinutes. That holds for every
--     caller and for lines from the room itself. The time is this database's own clock,
--     read after the room row is locked.
--   - Nothing else closes: reading, reporting, removing and muting work as before.
--
-- What does not change
--   - mock_draft_topic_open (0469) already lets members listen in the lobby and in a
--     finished room. It stays open after the chat closes, because a message can still be
--     removed then and the removal has to reach the screens.

-- When the chat of a finished room closes. Null while the draft is not finished. The
-- default and the range are the same as in lib/mock-draft/settings-rules.ts: a missing or
-- unusable setting counts as 30 minutes there too.
create function public.mock_draft_int_chat_closes_at(p_room public.mock_draft_rooms)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when (p_room).status = 'complete' then
      (p_room).completed_at + make_interval(mins => coalesce(
        (
          select case
            when jsonb_typeof(m.item) = 'number'
                 and m.item::numeric between 1 and 1440
                 and m.item::numeric = trunc(m.item::numeric)
              then m.item::numeric::integer
          end
          from (
            select s.settings #> '{chat,chatAfterFinishMinutes}' as item
              from public.mock_draft_settings s
             where s.id = 'global'
          ) m
        ),
        30
      ))
  end;
$$;

comment on function public.mock_draft_int_chat_closes_at(public.mock_draft_rooms) is
  'When the chat of a finished mock draft room closes: the finish time plus the admin setting. Null while the draft is not finished.';

-- The caller has checked, filtered and rate limited the text. A null p_sender_id is
-- a system line, which names teams by seat number and never a person.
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

revoke all on function public.mock_draft_int_chat_closes_at(public.mock_draft_rooms)
  from public, anon, authenticated, service_role;

revoke all on function
  public.mock_draft_post_message(uuid, uuid, text, uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function
  public.mock_draft_post_message(uuid, uuid, text, uuid, text, text, text, text)
  to service_role;
