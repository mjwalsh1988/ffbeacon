-- An admin can delete a mock draft room and everything tied to it (MD-T136). Additive:
-- one new function, nothing replaced.
--
-- Access matrix
--   mock_draft_delete_room()   anon: none   authenticated: none   service_role: execute
--
-- It checks no person. Only the admin action app/admin/mock-draft/rooms/actions.ts may
-- call it, after requireAdmin. Any room can be deleted, also one that is being drafted.
--
-- What goes, in one transaction:
--   mock_draft_picks             deleted here. Its keys to the room and to the team refuse
--                                the delete of either (0459), so no other path can lose a
--                                draft by accident. That stays as it is.
--   rate_limit_hits              deleted here. No key links them: the room id is at the end
--                                of the bucket (team limits) or in the key (chat and clock).
--   mock_draft_rooms             deleted here, with its stored results and grades.
--   mock_draft_seats, mock_draft_room_pools, mock_draft_member_views (queues and last
--   seen), mock_draft_messages, mock_draft_mutes, mock_draft_removals,
--   mock_draft_room_events       go with the room (on delete cascade).
--   mock_draft_shares            go with their team (on delete cascade).
--   mock_draft_message_reports   go with their message (on delete cascade), handled or not.
--
-- Answers one row with what was removed, or no row when there is no such room.

create function public.mock_draft_delete_room(p_room_id uuid)
returns table (
  removed_name text,
  removed_share_code text,
  removed_picks integer,
  removed_seats integer,
  removed_messages integer,
  removed_reports integer
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_room_id is null then
    raise exception 'mock draft room id is required';
  end if;

  -- Every room function locks this row first, so a pick being saved finishes before this
  -- or finds no room after it.
  select r.name, r.share_code
    into removed_name, removed_share_code
    from public.mock_draft_rooms r
   where r.id = p_room_id
     for update;
  if not found then
    return;
  end if;

  select count(*)::integer into removed_seats
    from public.mock_draft_seats s
   where s.room_id = p_room_id;
  select count(*)::integer into removed_messages
    from public.mock_draft_messages m
   where m.room_id = p_room_id;
  select count(*)::integer into removed_reports
    from public.mock_draft_message_reports mr
    join public.mock_draft_messages m on m.id = mr.message_id
   where m.room_id = p_room_id;

  delete from public.mock_draft_picks p where p.room_id = p_room_id;
  get diagnostics removed_picks = row_count;

  delete from public.mock_draft_rooms r where r.id = p_room_id;

  delete from public.rate_limit_hits h
   where h.bucket like 'mock-draft-%'
     and (h.key = 'room:' || p_room_id::text or h.bucket like '%:' || p_room_id::text);

  return next;
end;
$$;

revoke all on function public.mock_draft_delete_room(uuid) from public, anon, authenticated;
grant execute on function public.mock_draft_delete_room(uuid) to service_role;

comment on function public.mock_draft_delete_room(uuid) is
  'Service role only. Deletes one mock draft room and every record tied to it, for the admin Rooms page. Answers what was removed, or no row when there is no such room.';
