-- Migration 0420: only the server can create a ranking board.
--
-- Apply AFTER the code that calls create_ranking_board (0419) is live. The older
-- code inserts with the member's own session and would fail from this point.
--
-- Until this is applied a signed-in person could insert boards straight through
-- the API up to the member limit, past what a free account can have. The insert
-- policy user_ranking_boards_insert_own stays, and does nothing without the grant.
--
-- Access matrix
--   user_ranking_boards
--     anon          : no INSERT. Otherwise unchanged (no policy names anon).
--     authenticated : SELECT, UPDATE and DELETE own rows, unchanged. No INSERT.
--     service_role  : ALL, unchanged.

revoke insert on public.user_ranking_boards from public, anon, authenticated;
