-- Fixes from the MD-T030 to MD-T037 review of the mock draft tables. Additive:
-- no row or column is removed and no stored data is rewritten.
--
-- Access matrix: unchanged. No table is added here.
--   mock_draft_*   anon: none   authenticated: none   service_role: all
-- The two new trigger functions are not security definer, set search_path and
-- give no execute to public, anon or authenticated.

-- M1: the computer weights frozen at the start.
alter table public.mock_draft_rooms
  add column if not exists cpu_weights jsonb,
  add constraint mock_draft_rooms_cpu_weights_check
    check (
      (cpu_weights is null or jsonb_typeof(cpu_weights) = 'object')
      and (status = 'lobby' or cpu_weights is not null)
    );

-- M2: the Shift and R setting.
alter table public.mock_draft_member_views
  add column if not exists announce_shortcut boolean not null default true;

-- M3: a deleted board owner's name must not stay in other members' views.
create or replace function public.mock_draft_member_views_forget_board()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.order_board_id is not null and new.order_board_id is null
     and new.imported_label is not null
     and new.order_id = old.order_id
     and new.imported_at is not distinct from old.imported_at then
    new.imported_label := 'Imported rankings';
  end if;
  return new;
end;
$$;
revoke execute on function public.mock_draft_member_views_forget_board()
  from public, anon, authenticated;
create trigger mock_draft_member_views_forget_board
  before update of order_board_id on public.mock_draft_member_views
  for each row execute function public.mock_draft_member_views_forget_board();

-- M4: the cleanup job's search for idle rooms that are still open.
create index if not exists mock_draft_rooms_open_idle_idx
  on public.mock_draft_rooms (last_activity_at)
  where closed_at is null and status <> 'complete';

-- L1: each lineup count is a whole number from 0 to 9. Strict mode, because lax
-- mode unwraps arrays and would accept a value such as [1].
alter table public.mock_draft_rooms
  add constraint mock_draft_rooms_lineup_counts_check
  check (not jsonb_path_exists(
    lineup,
    'strict $.* ? (@.type() != "number" || @ < 0 || @ > 9 || @.floor() != @)'
  ));

-- L2: pick_seq and version are never lowered.
create or replace function public.mock_draft_rooms_counters_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.pick_seq < old.pick_seq or new.version < old.version then
    raise exception 'mock draft counters only go up' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.mock_draft_rooms_counters_guard()
  from public, anon, authenticated;
create trigger mock_draft_rooms_counters_guard
  before update of pick_seq, version on public.mock_draft_rooms
  for each row execute function public.mock_draft_rooms_counters_guard();

-- L3: the wall clock, not the start of the transaction.
alter table public.mock_draft_picks
  alter column picked_at set default clock_timestamp();

-- Rules the application must follow (M1 to M4, L3 to L5).
comment on column public.mock_draft_rooms.cpu_weights is
  'The full merged weights, frozen when the draft starts, set in the same statement as the status. Null in the lobby. Plans are in mock_draft_seats.resolved_cpu_plan.';
comment on column public.mock_draft_rooms.status is
  'Owner edits to picks stop at the last pick, because the player pool is deleted when the draft ends.';
comment on column public.mock_draft_rooms.pick_deadline_at is
  'When a member''s time runs out and cpu_autopick is off, clear this under the room lock, so the room does not stay first in the due list. Read clock_timestamp() after taking the lock to set or test it.';
comment on column public.mock_draft_rooms.closed_at is
  'Null is open. Cleanup may close, never delete, a paused room idle for 24 hours. It may delete only a room with pick_seq 0.';
comment on column public.mock_draft_seats.resolved_cpu_plan is
  'The start function locks the room row and then all its seat rows (select for update) before reading them, and fills this for every computer seat. A null plan on a computer seat is drafted as balanced.';
comment on column public.mock_draft_picks.picked_at is
  'Wall clock time of the pick. Take it from clock_timestamp() after the room lock.';
comment on column public.mock_draft_member_views.announce_shortcut is
  'Whether Shift and R reads the room aloud for this member.';
comment on column public.mock_draft_member_views.order_board_id is
  'Keep it for as long as the import from that board is kept, also after the member switches to another order. Deleting the board then replaces imported_label with a plain one.';
comment on column public.mock_draft_messages.body is
  'A system line names a team by seat number, never by a person''s name, so no name outlives an account.';
