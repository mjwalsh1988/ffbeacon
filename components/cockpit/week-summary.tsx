/**
 * The reader's matchup for the current week, at the top of a league's Matchups
 * page (CK-T410).
 *
 * The figures are the board's own: the matchup comes from the ScheduleBoard the
 * page already loaded and is drawn by the same MatchupRow the week board uses,
 * so nothing here formats or computes a total or a win chance a second way. The
 * lineup swaps are not listed: they belong to the lineup model, and the link to
 * the Lineups page is where they are.
 *
 * Server component. It fetches nothing. The caller renders it only while the
 * league jobs switch is on and the reader's own roster is matched.
 */

import { LeagueOpenLink } from "@/components/league-open-link";
import type { ReactNode } from "react";
import { MatchupRow } from "@/components/league-schedule/matchup-row";
import { ChoppedState } from "@/components/league-season/chopped-state";
import { leagueHref } from "@/lib/league-links";
import { MAX_MATCHUP_WEEK } from "@/lib/league-matchups";
import type { ScheduleBoard } from "@/lib/league-schedule/types";

const LINK_CLASS =
  "inline-flex min-h-11 items-center text-sm font-medium text-ink underline underline-offset-2 hover:text-ink/80 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function WeekSummary({
  board,
  sleeperRosterId,
  sleeperLeagueId,
  linkUsername,
  action,
}: {
  board: ScheduleBoard;
  /** The reader's own roster. */
  sleeperRosterId: number;
  sleeperLeagueId: string;
  /** The handle each link may carry, or null. */
  linkUsername: string | null;
  /** The Who Should I Start action, shown here and nowhere else on the page. */
  action: ReactNode;
}) {
  const team = board.teams.find((t) => t.sleeperRosterId === sleeperRosterId);
  // A chopped team has no week ahead: no matchup, no lineup to check and no
  // action. Said even after the season ends.
  if (team?.eliminatedWeek != null) {
    return (
      <section aria-labelledby="week-summary-heading" className="border-b border-line pb-4">
        <h2
          id="week-summary-heading"
          className="ss-display mb-3 text-[24px] text-ink sm:text-[28px]"
        >
          Your season
        </h2>
        <ChoppedState week={team.eliminatedWeek} teamName={team.teamName} own headingLevel={3} />
      </section>
    );
  }

  const week = board.weeks.find((w) => w.week === board.currentWeek) ?? null;
  const matchup = board.chopped
    ? null
    : (week?.matchups.find(
        (m) =>
          m.home.sleeperRosterId === sleeperRosterId ||
          m.away?.sleeperRosterId === sleeperRosterId,
      ) ?? null);
  const paired = matchup !== null && matchup.away !== null;
  // A past season and the NFL postseason resolve to one past the last week.
  const over = board.currentWeek > MAX_MATCHUP_WEEK;

  return (
    <section aria-labelledby="week-summary-heading" className="border-b border-line pb-4">
      <h2 id="week-summary-heading" className="ss-display text-[24px] text-ink sm:text-[28px]">
        {board.chopped
          ? over
            ? "Your season"
            : `Your week ${board.currentWeek}`
          : over
            ? "Your matchup"
            : `Your week ${board.currentWeek} matchup`}
      </h2>

      {over ? (
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          {board.chopped ? "This season is over." : "The games for this season are over."}
        </p>
      ) : board.chopped ? (
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          This is a chopped league, so there is no head-to-head matchup. The lowest score each
          week is chopped.
        </p>
      ) : week === null ? (
        // A week we never stored (board.missingWeeks), not a week off.
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          We do not have the games for week {board.currentWeek} yet.
        </p>
      ) : matchup === null ? (
        <p className="mt-3 text-sm leading-relaxed text-ink-muted">
          You have no matchup in week {board.currentWeek}.
        </p>
      ) : (
        <>
          <MatchupRow
            matchup={matchup}
            sleeperLeagueId={sleeperLeagueId}
            linkUsername={linkUsername}
            isCurrent={week.isCurrent}
            emphasize={false}
            isPlayoffWeek={week.isPlayoffWeek}
          />
          {paired && !matchup.isFinal && matchup.homeWinProb === null && (
            <p className="mt-3 text-sm text-ink-muted">No win chance for this matchup yet.</p>
          )}
        </>
      )}

      <ul role="list" className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
        {matchup !== null && paired && (
          <li>
            <LeagueOpenLink
              href={leagueHref(
                sleeperLeagueId,
                `/matchups/${matchup.week}/${matchup.home.sleeperRosterId}`,
                linkUsername,
              )}
              className={LINK_CLASS}
            >
              Open the full matchup
            </LeagueOpenLink>
          </li>
        )}
        {!over && (
          <li>
            <LeagueOpenLink href={leagueHref(sleeperLeagueId, "/lineups", linkUsername)} className={LINK_CLASS}>
              Check your lineup for swaps
            </LeagueOpenLink>
          </li>
        )}
      </ul>

      <div className="mt-3">{action}</div>
    </section>
  );
}
