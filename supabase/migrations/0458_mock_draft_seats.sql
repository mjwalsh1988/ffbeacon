-- Mock draft seats: one row per team in a room, held by a member or run by the
-- computer (mock draft plan sections 8.4, 11.5, 12.17 and 21.2).
--
-- Access matrix
--   mock_draft_seats   anon: none   authenticated: none   service_role: all
--
-- Every seat exists from the moment the room does. An empty seat is a computer
-- seat. member_id never reaches a browser: member_key is what it uses instead.
--
-- When member_id is cleared (the member left, the seat was opened, or the account
-- was deleted), a trigger clears the name, badge, team name and key in the same
-- write. If the room is not finished the seat becomes a computer team. In a
-- finished room it stays a person's seat with no name, so results do not claim
-- the computer drafted that team.
--
-- The member and key constraints are deferrable so that one update statement can
-- shuffle every seat at the start. They cannot be used as an "on conflict" target.

create table if not exists public.mock_draft_seats (
  room_id uuid not null references public.mock_draft_rooms(id) on delete cascade,
  seat smallint not null check (seat between 1 and 16),
  member_id uuid references auth.users(id) on delete set null,
  member_key uuid,
  is_computer boolean not null default true,
  display_name text
    check (char_length(display_name) <= 80 and char_length(btrim(display_name)) >= 1),
  badge_style text check (
    badge_style in (
      'mark_full',
      'mark_outline',
      'tag_violet',
      'tag_lamp',
      'tag_flare',
      'tag_outline'
    )
  ),
  badge_label text check (char_length(btrim(badge_label)) between 1 and 20),
  badge_role_name text check (char_length(btrim(badge_role_name)) between 1 and 40),
  team_name text
    check (char_length(team_name) <= 30 and char_length(btrim(team_name)) >= 1),
  cpu_plan text default 'mix'
    check (cpu_plan in ('win_now', 'balanced', 'rebuild', 'mix')),
  resolved_cpu_plan text
    check (resolved_cpu_plan in ('win_now', 'balanced', 'rebuild')),
  autopick boolean not null default false,
  consecutive_timeouts smallint not null default 0 check (consecutive_timeouts >= 0),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (room_id, seat),
  constraint mock_draft_seats_one_per_member
    unique (room_id, member_id) deferrable initially immediate,
  constraint mock_draft_seats_member_key_key
    unique (room_id, member_key) deferrable initially immediate,
  constraint mock_draft_seats_member_check
    check (
      (member_id is null) = (member_key is null)
      and (member_id is null) = (display_name is null)
      and not (is_computer and member_id is not null)
    ),
  constraint mock_draft_seats_badge_check
    check (
      num_nonnulls(badge_style, badge_label, badge_role_name) in (0, 3)
      and (badge_style is null or member_id is not null)
    ),
  constraint mock_draft_seats_plan_check
    check (
      is_computer = (cpu_plan is not null)
      and (resolved_cpu_plan is null or is_computer)
    )
);

create index if not exists mock_draft_seats_member_idx
  on public.mock_draft_seats (member_id)
  where member_id is not null;

alter table public.mock_draft_seats enable row level security;
create policy mock_draft_seats_service_role_all on public.mock_draft_seats
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_seats from anon, authenticated;
grant all on table public.mock_draft_seats to service_role;

create or replace function public.mock_draft_seats_forget_member()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_status text;
  v_closed_at timestamptz;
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

  select r.status, r.closed_at
    into v_status, v_closed_at
    from public.mock_draft_rooms r
   where r.id = new.room_id;

  if v_closed_at is null and v_status = 'lobby' then
    new.is_computer := true;
    new.cpu_plan := coalesce(new.cpu_plan, 'mix');
  elsif v_closed_at is null and v_status in ('live', 'paused') then
    new.is_computer := true;
    new.cpu_plan := coalesce(new.cpu_plan, 'balanced');
    new.resolved_cpu_plan := coalesce(new.resolved_cpu_plan, 'balanced');
  end if;
  return new;
end;
$$;

revoke execute on function public.mock_draft_seats_forget_member() from public, anon, authenticated;

create trigger mock_draft_seats_forget_member
  before update of member_id on public.mock_draft_seats
  for each row execute function public.mock_draft_seats_forget_member();

create trigger mock_draft_seats_set_updated_at
  before update on public.mock_draft_seats
  for each row execute function public.set_updated_at();

comment on table public.mock_draft_seats is
  'Service role only. One team in a mock draft room, held by a member or run by the computer.';
comment on column public.mock_draft_seats.member_key is
  'Random key the browser uses for this member in this room. Copied from mock_draft_member_views when the seat is claimed.';
