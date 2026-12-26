-- Migration 0415: replace a ranking board's list in one transaction (audit 347).
--
-- The import deleted every player, changed the board and inserted the new list
-- as three requests, so a failure after the first left the board empty. This
-- function does all three in one transaction.
--
-- SECURITY INVOKER: the caller's own owner policies (0056) and the suspended
-- account policies (0393) apply to every row. The board row is locked first;
-- FOR UPDATE under row level security returns a row only when the caller may
-- update it, so anyone else is refused before anything is deleted. The 2,000
-- player cap (0321) still counts after the insert.
--
-- Apply BEFORE the code deploys: the import calls this function.
--
-- Access matrix (tables unchanged)
--   replace_ranking_board: anon NONE, authenticated EXECUTE (own board only,
--   through RLS), service_role EXECUTE.

create or replace function public.replace_ranking_board(
  p_board_id uuid,
  p_player_ids uuid[],
  p_tier_breaks integer[],
  p_format_config_id uuid,
  p_seed_source_slug text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform 1
    from public.user_ranking_boards b
   where b.id = p_board_id
     for update;
  if not found then
    raise exception 'board_not_found' using errcode = 'no_data_found';
  end if;

  delete from public.user_ranking_board_players p
   where p.board_id = p_board_id;

  update public.user_ranking_boards b
     set tier_breaks = p_tier_breaks,
         tier_labels = '{}'::jsonb,
         format_config_id = p_format_config_id,
         seed_source_slug = p_seed_source_slug,
         left_off_player_ids = '{}'::uuid[],
         updated_at = now()
   where b.id = p_board_id;

  insert into public.user_ranking_board_players (board_id, player_id, rank_position, updated_at)
  select p_board_id, t.player_id, t.position::integer, now()
    from unnest(p_player_ids) with ordinality as t(player_id, position);
end;
$$;

revoke all on function public.replace_ranking_board(uuid, uuid[], integer[], uuid, text) from public, anon, authenticated;
grant execute on function public.replace_ranking_board(uuid, uuid[], integer[], uuid, text) to authenticated, service_role;
