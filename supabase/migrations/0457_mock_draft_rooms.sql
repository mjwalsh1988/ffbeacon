-- Mock draft rooms: settings, clock, version and worker lease, one row per room
-- (mock draft plan sections 6, 7, 8 and 21.2).
--
-- Access matrix
--   mock_draft_rooms   anon: none   authenticated: none   service_role: all
--
-- The id is a secret: it names the private live channel. The browser gets it from
-- the server after the access checks. The link uses share_code.
--
-- Number ranges here are outer bounds. lib/mock-draft/settings.ts holds the exact
-- choices, so a new draft kind or a new choice does not need this table changed.
--
-- Closed is closed_at, not a status. A paused or closed room has no deadline.
-- A room with picks can never be deleted (the foreign key in 0459 refuses it).
--
-- Deleting an account clears owner_id and created_by. The default room name holds
-- the member's name, so a trigger also resets the name.

create table if not exists public.mock_draft_rooms (
  id uuid primary key default gen_random_uuid(),
  share_code text not null unique check (share_code ~ '^[0-9a-z]{10}$'),
  owner_id uuid references auth.users(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,

  -- Settings (plan section 6)
  name text not null
    check (char_length(name) <= 60 and char_length(btrim(name)) >= 1),
  draft_kind text not null check (draft_kind in ('dynasty-startup')),
  format_slug text not null
    check (format_slug ~ '^[a-z0-9]+([_-][a-z0-9]+)*$' and char_length(format_slug) <= 80),
  teams smallint not null check (teams between 2 and 16),
  rounds smallint not null check (rounds between 1 and 30),
  lineup jsonb not null check (
    jsonb_typeof(lineup) = 'object'
    and lineup ?& array['QB', 'RB', 'WR', 'TE', 'FLEX', 'SUPER_FLEX', 'K', 'DEF']
  ),
  draft_order text not null check (draft_order in ('snake', 'snake_3rr', 'linear')),
  seat_order text not null check (seat_order in ('random', 'manual')),
  pick_timer_seconds integer check (pick_timer_seconds between 5 and 3600),
  cpu_autopick boolean not null,
  cpu_pick_speed_seconds smallint not null check (cpu_pick_speed_seconds between 0 and 60),
  rookie_picks boolean not null,
  rookie_rounds smallint not null check (rookie_rounds between 1 and 4),
  rookie_class_year smallint check (rookie_class_year between 2000 and 2100),
  watch text not null check (watch in ('anyone', 'seated')),
  chat boolean not null,

  -- State (plan section 8.1)
  status text not null default 'lobby'
    check (status in ('lobby', 'live', 'paused', 'complete')),
  closed_at timestamptz,
  current_pick_no smallint,
  pick_deadline_at timestamptz,
  paused_remaining_ms integer check (paused_remaining_ms >= 0),
  version bigint not null default 1 check (version >= 1),
  pick_seq integer not null default 0 check (pick_seq >= 0),

  -- Worker lease, as in migration 0422
  lease_token uuid,
  lease_expires_at timestamptz,

  -- Kept for results after the pool snapshot is deleted
  rookie_pick_values numeric[] check (cardinality(rookie_pick_values) <= 64),
  projection_source text
    check (projection_source ~ '^[a-z0-9]+([_-][a-z0-9]+)*$' and char_length(projection_source) <= 80),

  last_activity_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint mock_draft_rooms_rookie_class_check
    check (not rookie_picks or rookie_class_year is not null),
  constraint mock_draft_rooms_current_pick_check
    check (
      (status in ('live', 'paused')) = (current_pick_no is not null)
      and (current_pick_no is null or current_pick_no between 1 and teams * rounds)
    ),
  constraint mock_draft_rooms_deadline_check
    check (pick_deadline_at is null or (status = 'live' and closed_at is null)),
  constraint mock_draft_rooms_paused_check
    check (paused_remaining_ms is null or status = 'paused'),
  constraint mock_draft_rooms_started_check
    check ((status = 'lobby') = (started_at is null)),
  constraint mock_draft_rooms_completed_check
    check ((status = 'complete') = (completed_at is not null)),
  constraint mock_draft_rooms_lease_check
    check ((lease_token is null) = (lease_expires_at is null))
);

-- The worker: live rooms whose deadline has passed.
create index if not exists mock_draft_rooms_due_idx
  on public.mock_draft_rooms (status, pick_deadline_at)
  where status = 'live' and closed_at is null;
-- A member's rooms, and the open room count.
create index if not exists mock_draft_rooms_owner_idx
  on public.mock_draft_rooms (owner_id, last_activity_at desc);
create index if not exists mock_draft_rooms_created_by_idx
  on public.mock_draft_rooms (created_by);
-- The cleanup job: rooms that never made a pick.
create index if not exists mock_draft_rooms_unused_idx
  on public.mock_draft_rooms (last_activity_at)
  where pick_seq = 0;

alter table public.mock_draft_rooms enable row level security;
create policy mock_draft_rooms_service_role_all on public.mock_draft_rooms
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_rooms from anon, authenticated;
grant all on table public.mock_draft_rooms to service_role;

create or replace function public.mock_draft_rooms_forget_member()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (old.owner_id is not null and new.owner_id is null)
     or (old.created_by is not null and new.created_by is null) then
    new.name := 'Mock draft';
  end if;
  return new;
end;
$$;

revoke execute on function public.mock_draft_rooms_forget_member() from public, anon, authenticated;

create trigger mock_draft_rooms_forget_member
  before update of owner_id, created_by on public.mock_draft_rooms
  for each row execute function public.mock_draft_rooms_forget_member();

create trigger mock_draft_rooms_set_updated_at
  before update on public.mock_draft_rooms
  for each row execute function public.set_updated_at();

comment on table public.mock_draft_rooms is
  'Service role only. One mock draft room: settings, clock, version and worker lease. The id is a secret, never put it in a link.';
comment on column public.mock_draft_rooms.pick_seq is
  'The last pick sequence handed out. It only goes up. Removing a pick never lowers it. 0 means no pick was ever made.';
comment on column public.mock_draft_rooms.rookie_pick_values is
  'Estimated value of each rookie pick in order from 1.01, set at the start. A null entry has no market value.';
