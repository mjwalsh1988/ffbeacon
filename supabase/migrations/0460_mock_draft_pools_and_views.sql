-- The frozen player pool of a room, and each member's own view of the room (mock
-- draft plan sections 10, 12.5, 12.10, 15 and 21.2).
--
-- Access matrix
--   mock_draft_room_pools     anon: none   authenticated: none   service_role: all
--   mock_draft_member_views   anon: none   authenticated: none   service_role: all
--
-- A pool row is written when the draft starts and deleted when it ends.
--
-- Everyone who enters a room gets a view row, seated or watching, so everyone has
-- a member_key and a last_seen_at. Claiming a seat copies the key to the seat. A
-- member's order and queue are private to them. Deleting an account deletes its
-- views. An imported order is a copy, so changing or deleting the board does not
-- touch a draft in progress.

create table if not exists public.mock_draft_room_pools (
  room_id uuid primary key references public.mock_draft_rooms(id) on delete cascade,
  pool jsonb not null check (jsonb_typeof(pool) = 'array'),
  projection_source text not null
    check (projection_source ~ '^[a-z0-9]+([_-][a-z0-9]+)*$' and char_length(projection_source) <= 80),
  adp_as_of date,
  captured_at timestamptz not null default now()
);

create table if not exists public.mock_draft_member_views (
  room_id uuid not null references public.mock_draft_rooms(id) on delete cascade,
  member_id uuid not null references auth.users(id) on delete cascade,
  member_key uuid not null default gen_random_uuid(),

  order_id text not null default 'values'
    check (order_id in ('values', 'adp', 'name', 'my_board', 'staff_board')),
  order_format_slug text
    check (order_format_slug ~ '^[a-z0-9]+([_-][a-z0-9]+)*$' and char_length(order_format_slug) <= 80),
  order_board_id uuid references public.user_ranking_boards(id) on delete set null,
  imported_player_ids uuid[]
    check (cardinality(imported_player_ids) <= 2000 and array_position(imported_player_ids, null) is null),
  imported_tier_breaks integer[]
    check (cardinality(imported_tier_breaks) <= 2000 and array_position(imported_tier_breaks, null) is null),
  imported_tier_labels jsonb check (jsonb_typeof(imported_tier_labels) = 'object'),
  imported_label text check (char_length(btrim(imported_label)) between 1 and 120),
  imported_at timestamptz,

  queue text[] not null default '{}'
    check (cardinality(queue) <= 500 and array_position(queue, null) is null),

  announce_picks text not null default 'all'
    check (announce_picks in ('all', 'before_mine', 'off')),
  announce_clock boolean not null default true,
  announce_chat text not null default 'all'
    check (announce_chat in ('all', 'when_closed', 'off')),
  tray_stop text check (tray_stop in ('collapsed', 'half', 'tall')),
  confirm_draft boolean not null default true,

  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (room_id, member_id),
  constraint mock_draft_member_views_member_key_key unique (room_id, member_key),
  constraint mock_draft_member_views_order_format_check
    check (order_format_slug is null or order_id = 'values'),
  constraint mock_draft_member_views_import_check
    check (
      num_nonnulls(imported_player_ids, imported_tier_breaks, imported_label, imported_at) in (0, 4)
      and (order_id not in ('my_board', 'staff_board') or imported_player_ids is not null)
    )
);

create index if not exists mock_draft_member_views_member_idx
  on public.mock_draft_member_views (member_id);
create index if not exists mock_draft_member_views_board_idx
  on public.mock_draft_member_views (order_board_id)
  where order_board_id is not null;

alter table public.mock_draft_room_pools enable row level security;
create policy mock_draft_room_pools_service_role_all on public.mock_draft_room_pools
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_room_pools from anon, authenticated;
grant all on table public.mock_draft_room_pools to service_role;

alter table public.mock_draft_member_views enable row level security;
create policy mock_draft_member_views_service_role_all on public.mock_draft_member_views
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_member_views from anon, authenticated;
grant all on table public.mock_draft_member_views to service_role;

create trigger mock_draft_member_views_set_updated_at
  before update on public.mock_draft_member_views
  for each row execute function public.set_updated_at();

comment on table public.mock_draft_room_pools is
  'Service role only. The player pool as frozen when a mock draft started. Deleted when the draft ends.';
comment on table public.mock_draft_member_views is
  'Service role only. One member''s own list order, queue and announcement settings in one room, seated or watching.';
comment on column public.mock_draft_member_views.tray_stop is
  'Null until the member picks one. The page then uses half for a seated member and collapsed for a watcher.';
