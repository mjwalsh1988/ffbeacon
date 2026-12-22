import { Panel } from "@/components/dashboard-panel";
import type { ScheduleWeekView } from "@/lib/league-schedule/types";
import { MatchupRow } from "./matchup-row";
import { listWords } from "./format";

/**
 * One week of the schedule, as cards.
 *
 * Server component. It renders what it is handed and derives nothing beyond the
 * one sentence in the panel helper.
 *
 * THE HELPER IS THE WEEK IN ONE LINE
 *   A reader arriving on a board of six cards should not have to count them to
 *   learn whether the week has been played. The helper says so before the first
 *   card: all final, none played, or the split between the two. Everything else
 *   about the week is on the cards themselves.
 *
 * AN EMPTY WEEK IS A SENTENCE, NOT AN EMPTY LIST
 *   A list with nothing in it reads as a page that failed to load. When there
 *   are no matchups the panel says what that means instead, which is the same
 *   rule the lineup check and the empty states follow.
 *
 * WHY NO ROW HERE GETS THE "THIS WEEK" TAG
 *   MatchupRow can tag the live week's row, and that is the right emphasis on
 *   any surface mixing weeks. This board is one week, so on the live week every
 *   row would qualify, and six tags is the same as none. The board carries it
 *   once, in the panel helper sentence ("Live week.").
 */

/**
 * A chopped league has no games, playoffs or bracket, so its week is said in
 * teams: how many were still in, whether the scores are in, and who went out.
 */
function describeChoppedWeek(week: ScheduleWeekView, past: boolean, chopped: string[]): string {
  const sides = week.matchups.flatMap((m) => (m.away ? [m.home, m.away] : [m.home]));
  const alive = sides.filter((s) => s.outWeek == null).length;
  const teams = `${alive} ${alive === 1 ? "team" : "teams"} still in.`;
  const state = week.awaitingFinal
    ? "Final pending."
    : week.isFinal
      ? "Scores are final."
      : past
        ? "No scores are stored for this week."
        : week.isCurrent
          ? "Live week."
          : "Not played yet.";
  const out = chopped.length > 0 ? ` Chopped this week: ${listWords(chopped)}.` : "";
  return `${teams} ${state}${out}`;
}

/** "All 6 games are final". The state of the week, condensed to one line. */
function describeWeek(week: ScheduleWeekView, past: boolean): string {
  const total = week.matchups.length;
  // Says what a card does before the reader has to guess. Every card carries
  // its own "View both starting lineups" line, and the helper is where somebody
  // scanning the panel heading finds out first.
  const open = " Tap any matchup for both lineups.";
  const playoffs = week.isPlayoffWeek ? " Playoff week." : "";
  // The sentence says which week is live.
  const live = week.isCurrent ? " Live week." : "";
  const tail = `${open}${playoffs}${live}`;

  if (total === 0) return `No games scheduled.${playoffs}${live}`;

  const finals = week.matchups.filter((m) => m.isFinal).length;
  const games = `${total} ${total === 1 ? "game" : "games"}`;

  if (week.awaitingFinal) return `${games}, final pending.${tail}`;
  if (finals === total) return `All ${games} final.${tail}`;
  // A week behind us with nothing stored was not necessarily unplayed.
  if (finals === 0 && past) return `${games}. No scores are stored for this week.${playoffs}`;
  if (finals === 0) return `${games}, none played yet.${tail}`;
  return `${finals} of ${games} final.${tail}`;
}

export function WeekBoard({
  week,
  sleeperLeagueId,
  linkUsername,
  chopped = false,
  past = false,
  choppedThisWeek = [],
}: {
  week: ScheduleWeekView;
  sleeperLeagueId: string;
  linkUsername: string | null;
  /** A chopped league: no head-to-head, so no card says who won. */
  chopped?: boolean;
  /** The week is behind the live one. */
  past?: boolean;
  /** Names of the teams chopped in this week. */
  choppedThisWeek?: string[];
}) {
  return (
    <Panel
      id={`schedule-week-${week.week}`}
      eyebrow="The week"
      title={`Week ${week.week}`}
      helper={
        chopped ? describeChoppedWeek(week, past, choppedThisWeek) : describeWeek(week, past)
      }
    >
      {week.matchups.length === 0 ? (
        <p className="text-sm leading-relaxed text-ink-muted">
          Sleeper has published no {chopped ? "scores" : "games"} for week {week.week} in this league. Every other
          week on this schedule is unaffected, so this is a gap in the slate rather than a
          problem with the board.
        </p>
      ) : (
        <ul role="list">
          {week.matchups.map((matchup) => (
            <li
              key={`${matchup.matchupId ?? "unpaired"}-${matchup.home.sleeperRosterId}`}
            >
              <MatchupRow
                matchup={matchup}
                sleeperLeagueId={sleeperLeagueId}
                linkUsername={linkUsername}
                // See the note at the top of this file: the board owns the
                // emphasis on a single-week surface.
                isCurrent={week.isCurrent}
                // No "This week" tag: every row in this list is from the same week.
                emphasize={false}
                headingLevel={3}
                isPlayoffWeek={week.isPlayoffWeek}
                chopped={chopped}
                past={past}
              />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
