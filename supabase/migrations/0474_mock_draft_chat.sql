-- Mock draft chat: who sent a line, and muting (mock draft plan section 13.1,
-- MD-T070). Follows 0472 and 0473. One replaced function body with the same
-- arguments, one new function and two columns. Nothing is removed. mock_draft_mutes
-- has no rows yet, which the not null column below relies on.
--
-- Access matrix
--   mock_draft_message_reports, mock_draft_mutes: unchanged. The new columns are
--     covered by {table}_service_role_all.
--                      anon: none   authenticated: none   service_role: all
--   mock_draft_post_message, mock_draft_set_mute
--                      anon: none   authenticated: none   service_role: execute
--
-- What changes
--   - The chat event carries senderKey, the sender's random key in this one room
--     (mock_draft_member_views.member_key). It is not made from the account id, so it
--     cannot be turned back into one, and it differs from room to room. Seats change
--     hands, so a seat number does not say who wrote a line.
--   - A mute is made from a message or from the person's key in this room. The caller
--     never names an account.
--   - The room owner cannot be muted, and a mute from before they became the owner
--     does not stop them.
--   - A report can hold the reporter's own words.
--
-- Removing a line needs nothing new: mock_draft_remove_message (0472) does it.
-- Text lengths are checked by the tables: a message 1 to 280 characters and a sender's
-- name 80 at most (0461), a report's reason 1 to 200 (here). A longer one is an error
-- and nothing is saved or sent. The same goes for a line break, a zero width space or a
-- text direction character in a message or a reason, which the caller has removed. The
-- joiners inside emoji are allowed.

alter table public.mock_draft_message_reports
  add column reason text
    check (char_length(reason) <= 200 and char_length(btrim(reason)) >= 1);

comment on column public.mock_draft_message_reports.reason is
  'What the reporter typed, for staff only. Null when they gave no reason.';

alter table public.mock_draft_mutes
  add column member_key uuid not null;

comment on column public.mock_draft_mutes.member_key is
  'The muted member''s key in this room, the same as in mock_draft_member_views. Safe to show the room owner and moderators.';

alter table public.mock_draft_messages
  add constraint mock_draft_messages_body_hidden_check
    check (body !~ '[\u0001-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]');

alter table public.mock_draft_message_reports
  add constraint mock_draft_message_reports_reason_hidden_check
    check (reason !~ '[\u0001-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]');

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

-- Mutes a person for the whole room, or lets them write again. The person is named by a
-- message they wrote or by their key in this room, one of the two: someone with no
-- message left can still be unmuted. The caller decides who may, and has refused the
-- actor themself. An owner may undo a mute that staff made, and a mute does not stop
-- someone who becomes the owner: suspending the account is the tool for that. It works
-- in a finished room too, where people can still write. No event is sent: who is muted is
-- shown to the owner and moderators only. A repeat answers unchanged.
create function public.mock_draft_set_mute(
  p_room_id uuid,
  p_message_id uuid,
  p_muted boolean,
  p_actor_id uuid,
  p_member_key uuid default null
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
  v_sender_id uuid;
  v_sender_key uuid;
begin
  if p_muted is null or p_actor_id is null or num_nonnulls(p_message_id, p_member_key) <> 1 then
    raise exception 'mock draft mute needs an actor, a choice, and a message or a member key';
  end if;
  if v_refusal is null then
    select m.sender_id, m.sender_key into v_sender_id, v_sender_key
      from public.mock_draft_messages m
     where m.id = p_message_id
       and m.room_id = p_room_id;
    if p_member_key is not null then
      select v.member_id, v.member_key into v_sender_id, v_sender_key
        from public.mock_draft_member_views v
       where v.room_id = p_room_id
         and v.member_key = p_member_key;
    end if;
    -- No message or person here, a system line, or an account that is gone.
    if v_sender_id is null then
      v_refusal := case when p_member_key is null then 'message_not_found' else 'not_in_room' end;
    elsif v_sender_id = p_actor_id then
      raise exception 'a mock draft member cannot change their own mute';
    elsif p_muted and public.mock_draft_int_is_owner(v_room, v_sender_id) then
      v_refusal := 'not_owner';
    end if;
  end if;
  if v_refusal is not null then
    return public.mock_draft_int_result(p_room_id, v_refusal);
  end if;

  if p_muted then
    insert into public.mock_draft_mutes (room_id, member_id, member_key, muted_by)
    values (p_room_id, v_sender_id, v_sender_key, p_actor_id)
    on conflict (room_id, member_id) do nothing;
  else
    delete from public.mock_draft_mutes m
     where m.room_id = p_room_id
       and m.member_id = v_sender_id;
  end if;
  if not found then
    return public.mock_draft_int_result(p_room_id, 'unchanged');
  end if;

  perform public.mock_draft_int_log(
    p_room_id,
    p_actor_id,
    case when p_muted then 'chat.mute' else 'chat.unmute' end,
    jsonb_strip_nulls(jsonb_build_object('messageId', p_message_id))
  );
  return public.mock_draft_int_result(p_room_id, 'ok');
end;
$$;

revoke all on function
  public.mock_draft_post_message(uuid, uuid, text, uuid, text, text, text, text),
  public.mock_draft_set_mute(uuid, uuid, boolean, uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.mock_draft_post_message(uuid, uuid, text, uuid, text, text, text, text),
  public.mock_draft_set_mute(uuid, uuid, boolean, uuid, uuid)
to service_role;
