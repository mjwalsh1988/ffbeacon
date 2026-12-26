-- Migration 0416: one account keeps at most 50 ranking boards (audit 352).
--
-- The app checks the count before it creates a board (MAX_BOARDS_PER_ACCOUNT in
-- lib/ranking-boards.ts), but `authenticated` can insert into
-- user_ranking_boards directly under its owner policy, and nothing limited how
-- many. The nightly community job reads every included board.
--
-- AFTER INSERT ... FOR EACH STATEMENT, so a multi row insert is counted whole.
-- Each touched account is locked for the transaction first, which makes two
-- concurrent creates take turns instead of both seeing 49. Inserts only: an
-- account already over the limit keeps and can edit its boards.
--
-- SECURITY DEFINER so the count sees every board of the account. Applies to
-- every role. Safe to apply before or after the code deploys.
--
-- Access matrix (unchanged)
--   user_ranking_boards: per existing policies. The trigger adds a size limit,
--   not a permission.

create or replace function public.user_ranking_boards_enforce_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
begin
  for v_user in select distinct n.user_id from new_rows n order by n.user_id loop
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended('user_ranking_boards:' || v_user::text, 0)
    );
    if (select count(*) from public.user_ranking_boards b where b.user_id = v_user) > 50 then
      raise exception 'board_limit: an account keeps at most 50 ranking boards'
        using errcode = 'check_violation';
    end if;
  end loop;

  return null;
end;
$$;

revoke all on function public.user_ranking_boards_enforce_cap() from public, anon, authenticated;

drop trigger if exists trg_user_ranking_boards_cap on public.user_ranking_boards;
create trigger trg_user_ranking_boards_cap
  after insert on public.user_ranking_boards
  referencing new table as new_rows
  for each statement execute function public.user_ranking_boards_enforce_cap();
