-- The seat trigger for a person who leaves no longer names a computer team mode (mock
-- draft plan section 21.4, item 13).
-- One trigger function replaced. No table, column, check, trigger or policy changes.
--
-- Access matrix
--   mock_draft_seats                 unchanged
--   mock_draft_seats_forget_member   anon: none   authenticated: none
--                                    Trigger function, grants as they were.
--
-- What changes
--   - Modes live in lib/mock-draft/cpu-modes. In a live or paused room whose frozen
--     weights hold no takeoverMode, this function wrote 'balanced'. It now writes 'mix',
--     the word for no mode chosen, which mock_draft_seats_plan_check needs on a computer
--     team, and leaves resolved_cpu_plan empty. The drafter reads an empty one as the
--     draft kind's own takeover mode.
--   - Since migration 0477 no room can start without a takeoverMode, and no running room
--     lacks one, so nothing changes for any room there is.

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

  select r.status, r.closed_at, r.cpu_weights ->> 'takeoverMode'
    into v_status, v_closed_at, v_mode
    from public.mock_draft_rooms r
   where r.id = new.room_id;

  if v_closed_at is null and v_status = 'lobby' then
    new.is_computer := true;
    new.cpu_plan := coalesce(new.cpu_plan, 'mix');
  elsif v_closed_at is null and v_status in ('live', 'paused') then
    new.is_computer := true;
    new.cpu_plan := coalesce(new.cpu_plan, v_mode, 'mix');
    new.resolved_cpu_plan := coalesce(new.resolved_cpu_plan, v_mode);
  end if;
  return new;
end;
$$;

revoke execute on function public.mock_draft_seats_forget_member() from public, anon, authenticated;
