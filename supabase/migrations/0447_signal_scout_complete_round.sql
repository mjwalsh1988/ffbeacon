-- Migration 0447: complete_signal_scout_round (audit issue 1331).
--
-- Access matrix:
--   complete_signal_scout_round
--     security definer, search_path pinned, EXECUTE revoked from public, anon
--     and authenticated by name, granted to service_role only.
--   No table or policy changes.
--
-- Ends a round in one transaction: the round row, the last guess, the player's
-- lifetime totals and streaks, and the day's score. These were four separate
-- writes, so a failure after the first left a finished round whose points never
-- reached the player.
--
-- Returns the finished round, or no row when the round is no longer active or
-- its score or counters moved since the caller read them. Nothing is written in
-- that case. Any error rolls the whole call back and the round stays active.
--
-- p_guessed_player_id is null for a skip. p_game_date is the Eastern day the
-- round ENDED on, which is the day the streak and the daily score are credited
-- to. Guests have no totals rows.
--
-- The streak rules match applyRoundOutcomeToStreaks in
-- lib/signal-scout/streaks.ts, which guests still use in the browser.

create or replace function public.complete_signal_scout_round(
  p_round_id uuid,
  p_expected_score integer,
  p_expected_wrong_guesses integer,
  p_expected_hints integer,
  p_status text,
  p_score_awarded integer,
  p_score_available integer,
  p_wrong_guess_count integer,
  p_burned_out_at timestamptz,
  p_guessed_player_id uuid,
  p_guess_number integer,
  p_game_date date
)
returns setof public.signal_scout_rounds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round public.signal_scout_rounds;
  v_won integer := case when p_status = 'won' then 1 else 0 end;
begin
  if p_status is null or p_status not in ('won', 'solved_late', 'failed', 'skipped') then
    raise exception 'complete_signal_scout_round: % is not a finished status', p_status;
  end if;

  update public.signal_scout_rounds r
    set status = p_status,
        score_awarded = p_score_awarded,
        score_available = p_score_available,
        wrong_guess_count = p_wrong_guess_count,
        burned_out_at = p_burned_out_at,
        completed_at = now()
    where r.id = p_round_id
      and r.status = 'active'
      and r.score_available = p_expected_score
      and r.wrong_guess_count = p_expected_wrong_guesses
      and r.hints_used = p_expected_hints
    returning r.* into v_round;
  if v_round.id is null then
    return;
  end if;

  if p_guessed_player_id is not null then
    insert into public.signal_scout_guesses (round_id, guessed_player_id, is_correct, guess_number)
    values (
      v_round.id,
      p_guessed_player_id,
      p_guessed_player_id = v_round.target_player_id,
      p_guess_number
    );
  end if;

  if v_round.user_id is not null then
    insert into public.signal_scout_user_stats as s (
      user_id, total_points, rounds_played, rounds_won, rounds_solved_late,
      rounds_failed, rounds_skipped, rounds_burned, total_hints,
      total_wrong_guesses, current_signal_streak, best_signal_streak,
      current_daily_streak, best_daily_streak, last_played_date,
      first_played_at, updated_at
    )
    values (
      v_round.user_id,
      p_score_awarded,
      1,
      v_won,
      case when p_status = 'solved_late' then 1 else 0 end,
      case when p_status = 'failed' then 1 else 0 end,
      case when p_status = 'skipped' then 1 else 0 end,
      case when v_round.burned_out_at is not null then 1 else 0 end,
      v_round.hints_used,
      v_round.wrong_guess_count,
      v_won,
      v_won,
      1,
      1,
      p_game_date,
      now(),
      now()
    )
    on conflict (user_id) do update set
      total_points = s.total_points + excluded.total_points,
      rounds_played = s.rounds_played + 1,
      rounds_won = s.rounds_won + excluded.rounds_won,
      rounds_solved_late = s.rounds_solved_late + excluded.rounds_solved_late,
      rounds_failed = s.rounds_failed + excluded.rounds_failed,
      rounds_skipped = s.rounds_skipped + excluded.rounds_skipped,
      rounds_burned = s.rounds_burned + excluded.rounds_burned,
      total_hints = s.total_hints + excluded.total_hints,
      total_wrong_guesses = s.total_wrong_guesses + excluded.total_wrong_guesses,
      current_signal_streak = case when v_won = 1 then s.current_signal_streak + 1 else 0 end,
      best_signal_streak = greatest(
        s.best_signal_streak,
        case when v_won = 1 then s.current_signal_streak + 1 else 0 end
      ),
      current_daily_streak = case
        when s.last_played_date = p_game_date then s.current_daily_streak
        when s.last_played_date = p_game_date - 1 then s.current_daily_streak + 1
        else 1
      end,
      best_daily_streak = greatest(
        s.best_daily_streak,
        case
          when s.last_played_date = p_game_date then s.current_daily_streak
          when s.last_played_date = p_game_date - 1 then s.current_daily_streak + 1
          else 1
        end
      ),
      last_played_date = p_game_date,
      updated_at = now();

    insert into public.signal_scout_daily_scores as d (
      user_id, game_date, points, rounds, wins, first_play_at
    )
    values (v_round.user_id, p_game_date, p_score_awarded, 1, v_won, now())
    on conflict (user_id, game_date) do update set
      points = d.points + excluded.points,
      rounds = d.rounds + 1,
      wins = d.wins + excluded.wins;
  end if;

  return next v_round;
end;
$$;

revoke execute on function public.complete_signal_scout_round(
  uuid, integer, integer, integer, text, integer, integer, integer,
  timestamptz, uuid, integer, date
) from public, anon, authenticated;
grant execute on function public.complete_signal_scout_round(
  uuid, integer, integer, integer, text, integer, integer, integer,
  timestamptz, uuid, integer, date
) to service_role;
