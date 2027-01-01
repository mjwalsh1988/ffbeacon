-- Ranking boards that staff offer to everyone as a mock draft list order (mock
-- draft plan section 10.4).
--
-- Access matrix
--   mock_draft_public_boards   anon: none   authenticated: none   service_role: all
--
-- This is its own table and not a column on user_ranking_boards, because a member
-- may update any column of their own board through the API. The server checks that
-- the publisher owns the board and holds mock_draft.publish_board, both when it is
-- published and when it is listed. Deleting the board or the account unpublishes it.

create table if not exists public.mock_draft_public_boards (
  board_id uuid primary key references public.user_ranking_boards(id) on delete cascade,
  publisher_id uuid not null references auth.users(id) on delete cascade,
  label text not null
    check (char_length(label) <= 60 and char_length(btrim(label)) >= 1),
  published_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists mock_draft_public_boards_publisher_idx
  on public.mock_draft_public_boards (publisher_id);

alter table public.mock_draft_public_boards enable row level security;
create policy mock_draft_public_boards_service_role_all on public.mock_draft_public_boards
  for all to service_role using (true) with check (true);
revoke all on table public.mock_draft_public_boards from anon, authenticated;
grant all on table public.mock_draft_public_boards to service_role;

create trigger mock_draft_public_boards_set_updated_at
  before update on public.mock_draft_public_boards
  for each row execute function public.set_updated_at();

comment on table public.mock_draft_public_boards is
  'Service role only. Ranking boards offered to every member in mock drafts, one row per board.';
