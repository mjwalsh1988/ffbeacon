-- Public draft cards: one row for each team whose drafter switched sharing on (mock
-- draft design spec 2, part A).
--
-- Access matrix
--   mock_draft_shares   anon: none   authenticated: none   service_role: all
--
-- The public reads a card only through the server, by the random token. The token is
-- not made from the room, the seat or the account. No row means not shared, and
-- switching sharing off deletes the row, so an old address can never work again.
-- Deleting the account, the room or the seat deletes the card.

create table public.mock_draft_shares (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null,
  seat integer not null,
  member_id uuid not null references auth.users (id) on delete cascade,
  token text not null unique check (token ~ '^[0-9a-f]{32}$'),
  shown_name text not null
    check (char_length(shown_name) between 1 and 30 and shown_name = btrim(shown_name)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (room_id, seat),
  foreign key (room_id, seat)
    references public.mock_draft_seats (room_id, seat) on delete cascade,
  -- The same characters mock_draft_messages refuses (0474).
  constraint mock_draft_shares_shown_name_hidden_check
    check (shown_name !~ '[\u0001-\u001F\u007F-\u009F\u200B\u200E\u200F\u2028-\u202E\u2060-\u2069\uFEFF]')
);

comment on table public.mock_draft_shares is
  'Public draft cards of finished mock drafts. Read by the server only, by token.';
comment on column public.mock_draft_shares.token is
  '128 random bits as 32 hex characters: the address of the card.';
comment on column public.mock_draft_shares.shown_name is
  'What the drafter typed for the card. Never taken from the account.';

create index mock_draft_shares_member_id_idx on public.mock_draft_shares (member_id);

alter table public.mock_draft_shares enable row level security;
revoke all on public.mock_draft_shares from public, anon, authenticated;
grant all on public.mock_draft_shares to service_role;

create policy mock_draft_shares_service_role_all on public.mock_draft_shares
  for all to service_role using (true) with check (true);

create trigger mock_draft_shares_set_updated_at
  before update on public.mock_draft_shares
  for each row execute function public.set_updated_at();
