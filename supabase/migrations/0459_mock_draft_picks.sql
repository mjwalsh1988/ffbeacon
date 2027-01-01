-- Mock draft picks: what was drafted, where, when and how (mock draft plan
-- sections 6.3, 8.2, 12.6 and 21.2).
--
-- Access matrix
--   mock_draft_picks   anon: none   authenticated: none   service_role: all
--
-- Picks are kept with no end date, because they feed a future FF Beacon ADP.
-- Neither foreign key cascades: a room, a seat or a player that has picks cannot
-- be deleted. A delete of such a room fails as a whole.
--
-- The name, position, team, rank and value are copied in at pick time and outlive
-- the pool snapshot. A rookie pick keeps only its class year. Its number ("1.01")
-- is worked out from seq and never stored, because an owner's change moves it.

create table if not exists public.mock_draft_picks (
  room_id uuid not null references public.mock_draft_rooms(id) on delete restrict,
  pick_no smallint not null check (pick_no between 1 and 480),
  round smallint not null check (round between 1 and 30),
  seat smallint not null,
  seq integer not null check (seq >= 1),
  picked_at timestamptz not null default now(),
  made_by text not null check (made_by in ('member', 'computer', 'timer', 'owner')),
  player_id uuid references public.players(id) on delete restrict,
  rookie_class_year smallint check (rookie_class_year between 2000 and 2100),
  player_name text check (char_length(btrim(player_name)) between 1 and 120),
  player_position text check (player_position in ('QB', 'RB', 'WR', 'TE', 'K', 'DEF')),
  nfl_team text check (char_length(nfl_team) between 1 and 10),
  overall_rank integer check (overall_rank >= 1),
  value numeric,
  changed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  primary key (room_id, pick_no),
  constraint mock_draft_picks_room_seq_key unique (room_id, seq),
  constraint mock_draft_picks_seat_fkey
    foreign key (room_id, seat) references public.mock_draft_seats (room_id, seat)
    on delete restrict,
  constraint mock_draft_picks_one_entry_check
    check (num_nonnulls(player_id, rookie_class_year) = 1),
  constraint mock_draft_picks_saved_fields_check
    check (
      case
        when player_id is not null
          then num_nonnulls(player_name, player_position, overall_rank) = 3
        else num_nonnulls(player_name, player_position, nfl_team, overall_rank, value) = 0
      end
    )
);

create unique index if not exists mock_draft_picks_room_player_key
  on public.mock_draft_picks (room_id, player_id)
  where player_id is not null;
create index if not exists mock_draft_picks_room_seat_idx
  on public.mock_draft_picks (room_id, seat);
-- For the players foreign key and for reading ADP by player.
create index if not exists mock_draft_picks_player_idx
  on public.mock_draft_picks (player_id)
  where player_id is not null;

alter table public.mock_draft_picks enable row level security;
create policy mock_draft_picks_service_role_all on public.mock_draft_picks
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_picks from anon, authenticated;
grant all on table public.mock_draft_picks to service_role;

create trigger mock_draft_picks_set_updated_at
  before update on public.mock_draft_picks
  for each row execute function public.set_updated_at();

comment on table public.mock_draft_picks is
  'Service role only. Every pick of every mock draft, kept with no end date. A room with picks cannot be deleted.';
comment on column public.mock_draft_picks.seq is
  'From mock_draft_rooms.pick_seq. Never reused in a room. A changed or refilled pick takes a new one. Rookie picks are numbered by it.';
