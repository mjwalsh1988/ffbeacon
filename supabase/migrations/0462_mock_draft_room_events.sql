-- A record of every owner action and state change in a mock draft room (mock
-- draft plan section 12.6).
--
-- Access matrix
--   mock_draft_room_events   anon: none   authenticated: none   service_role: all
--
-- These rows live as long as the room. Name a person in detail by seat number,
-- never by name or account id, because deleting an account does not edit detail.
-- Rows are only added, so there is no updated_at.

create table if not exists public.mock_draft_room_events (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.mock_draft_rooms(id) on delete cascade,
  room_version bigint not null check (room_version >= 1),
  actor_id uuid references auth.users(id) on delete set null,
  actor_seat smallint check (actor_seat between 1 and 16),
  action text not null
    check (action ~ '^[a-z_]+(\.[a-z_]+)*$' and char_length(action) <= 64),
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default clock_timestamp()
);

create index if not exists mock_draft_room_events_room_idx
  on public.mock_draft_room_events (room_id, room_version, created_at);
create index if not exists mock_draft_room_events_actor_idx
  on public.mock_draft_room_events (actor_id)
  where actor_id is not null;

alter table public.mock_draft_room_events enable row level security;
create policy mock_draft_room_events_service_role_all on public.mock_draft_room_events
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_room_events from anon, authenticated;
grant all on table public.mock_draft_room_events to service_role;

comment on table public.mock_draft_room_events is
  'Service role only. Owner actions and state changes in a mock draft room. No names or account ids in detail.';
