import Link from "next/link";
import { ChevronRight, Trophy, Users } from "lucide-react";
import { ownerLine } from "@/lib/team-label";
import { SleeperAvatar } from "@/components/sleeper-avatar";
import type { ScheduleMatchup, ScheduleMatchupSide } from "@/lib/league-schedule/types";
import { WinProbBar } from "./win-prob-bar";
import { leagueHref } from "@/lib/league-links";
import { BENCH_CHIP_THRESHOLD, CHIP, fmtPoints, recordLabel } from "./format";

/**
 * One matchup, as the week board shows it.
 *
 * Server component. It takes a built ScheduleMatchup and renders it; it fetches
 * nothing and decides nothing about which week is on screen.
 *
 * WHY THE LINK IS THE HEADING AND NOT THE WHOLE CARD
 *   The card is clickable edge to edge, which is the right target on a phone.
 *   Building that by wrapping the entire card in an anchor would give the link
 *   an accessible name forty words long: two team names, two handles, two
 *   records, two ranks, two scores and a probability, read out every time the
 *   reader lands on it and again in any list of links. So the anchor is the
 *   heading, and it grows an `after` overlay that covers the card. The click
 *   target is the whole surface, the link is called "Team A vs Team B", and
 *   every figure underneath stays ordinary readable text.
 *
 * WHY A RESULT AND A PROJECTION NEVER LOOK ALIKE
 *   A final week shows what was scored and says "Won" next to the side that won
 *   it (never in a chopped league, which has no head-to-head, and never on leg
 *   1 of a two-week playoff round). "Projected" always means the SET lineup,
 *   which only the week in play has; a later week shows the Power Pulse best
 *   lineup under a "Best lineup" chip. The bar is aria-hidden, because a bar is
 *   a picture of the two percentages already read.
 */

export function MatchupRow({
  matchup,
  sleeperLeagueId,
  linkUsername,
  isCurrent,
  emphasize,
  headingLevel = 3,
  isPlayoffWeek = false,
  chopped = false,
  past = false,
}: {
  matchup: ScheduleMatchup;
  sleeperLeagueId: string;
  linkUsername: string | null;
  /** The live NFL week gets the one elevated surface on the board. */
  /** The live week. */
  isCurrent: boolean;
  /**
   * Whether to also mark this row with the "This week" tag.
   *
   * Separate from `isCurrent` because a week board renders six cards from the
   * SAME week: if the live week raised all of them, none of them would stand
   * out, so the board leaves this off and lets the panel say it once.
   *
   * Defaults to `isCurrent`, so a caller mixing weeks in one list gets the
   * behavior it expects with no extra prop.
   */
  emphasize?: boolean;
  headingLevel?: 3 | 4;
  /** An unpaired roster in a playoff week has a bye or is out of the bracket. */
  isPlayoffWeek?: boolean;
  /** A chopped league: nobody wins a pairing, so no card says "Won". */
  chopped?: boolean;
  /** A week behind the live one: with no score stored, nothing is projected. */
  past?: boolean;
}) {
  const Heading = (`h${headingLevel}` as const) as "h3" | "h4";
  const { home, away, isFinal, week } = matchup;

  const href = leagueHref(
    sleeperLeagueId,
    `/matchups/${week}/${home.sleeperRosterId}`,
    linkUsername,
  );

  const raised = emphasize ?? isCurrent;

  const homeProb = matchup.homeWinProb;
  // What the figure on each side is: a result, a live score, the set lineup's
  // projection, or the best lineup's. The chip says which, in words.
  const basis: FigureBasis = isFinal
    ? "final"
    : matchup.awaitingFinal
      ? "pending"
      : past
        ? "unstored"
        : (home.liveScore ?? null) !== null || (away?.liveScore ?? null) !== null
      ? "live"
      : (home.projectedSet ?? away?.projectedSet ?? null) !== null
        ? "set"
        : "best";
  // Nobody left on the card to have a figure, so the chip names no basis.
  const allOut = home.outWeek != null && (away === null || away.outWeek != null);
  const chip = allOut
    ? "Chopped"
    : basis === "final"
      ? matchup.leg === 1
        ? "Final, leg 1 of 2"
        : matchup.leg === 2
          ? "Final, both legs"
          : "Final"
      : basis === "pending"
        ? "Final pending"
        : basis === "live"
        ? "In progress"
        : basis === "set"
          ? "Projected"
          : basis === "unstored"
            ? "No score stored"
            : "Best lineup";

  return (
    <article
      className={`ss-row-edge group relative border-b border-line-soft py-4 ${away !== null ? "hover:bg-wash" : ""}`}
    >
      <Heading className="mt-2 text-base font-bold tracking-tight text-ink">
        {away === null ? (
          <span>
            {home.teamName}
            <span className="sr-only">, week {week}, no opponent</span>
          </span>
        ) : (
          <Link
            href={href}
            className="after:absolute after:inset-0 hover:underline"
          >
            <span className="sr-only">Week {week}: </span>
            {home.teamName} <span className="text-ink-muted">vs</span> {away.teamName}
          </Link>
        )}
      </Heading>

      {/* After the heading, so a reader moving by headings hears the status
          before the scores it qualifies. */}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {raised && (
          <span className="ss-tag ss-tag-lamp">
            This week
          </span>
        )}
        <span className={CHIP}>{chip}</span>
      </div>

      <ul role="list" className="mt-3 space-y-2">
        <li>
          <SideRow side={home} basis={basis} chopped={chopped} />
        </li>
        {away !== null && (
          <li>
            <SideRow side={away} basis={basis} chopped={chopped} />
          </li>
        )}
      </ul>

      {away === null ? (
        // Nobody has an opponent in a chopped league, so no card says so.
        chopped ? null : (
        <p className="mt-3 text-sm text-ink-muted">
          {isPlayoffWeek
            ? "No playoff game this week: a bye, or out of the bracket."
            : "No opponent this week."}
        </p>
        )
      ) : (
        !isFinal &&
        homeProb !== null && (
          <div className="mt-3">
            <WinProbBar
              homeName={home.teamName}
              awayName={away.teamName}
              homeProb={homeProb}
              size="compact"
            />
          </div>
        )
      )}

      {/* THE POINT OF THE CARD IS THAT IT OPENS SOMETHING, and the first version
          did not say so. The whole card was a link through a stretched anchor on
          the heading, which works and is invisible: nothing on the surface told a
          reader that their starting lineup was one press away. This row is that
          sentence, with the chevron sliding on hover so the affordance is
          obvious before the cursor arrives. It is aria-hidden because the real
          link is the heading above and announcing a second one would put two
          identical destinations in the reader's list. */}
      {away !== null && (
        <p
          aria-hidden="true"
          className="mt-3 flex items-center gap-1.5 pt-1 text-xs font-semibold text-ink"
        >
          <Users className="h-3.5 w-3.5" />
          {isFinal ? "View both lineups and what sat on the bench" : "View both starting lineups"}
          <ChevronRight className="h-3.5 w-3.5 transition-transform motion-safe:group-hover:translate-x-0.5" />
        </p>
      )}
    </article>
  );
}

/**
 * One side of the card.
 *
 * Everything the desktop layout shows is on the phone too: avatar, team, owner,
 * record, Power Pulse rank, the bench warning, and the number. The row is a
 * flex line with the figure pinned right, so the compaction happens in the
 * middle column by wrapping rather than by dropping anything.
 */
type FigureBasis = "final" | "pending" | "live" | "set" | "best" | "unstored";

function SideRow({
  side,
  basis,
  chopped,
}: {
  side: ScheduleMatchupSide;
  basis: FigureBasis;
  chopped: boolean;
}) {
  const leavingPoints =
    side.pointsLeftOnBench !== null && side.pointsLeftOnBench >= BENCH_CHIP_THRESHOLD
      ? side.pointsLeftOnBench
      : null;

  return (
    <div className="flex items-start gap-3 border-t border-line-soft py-2">
      <SleeperAvatar avatarId={side.ownerAvatarId} title={side.teamName} size={32} />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{side.teamName}</p>
        {ownerLine(side.teamName, side.ownerHandle) && (
          <p className="truncate text-xs text-ink-subtle">
            {ownerLine(side.teamName, side.ownerHandle)}
          </p>
        )}
        <p className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className={CHIP}>
            <span className="sr-only">Record </span>
            {recordLabel(side.record)}
          </span>
          {side.pulseRank !== null && (
            <span className={CHIP}>Pulse #{side.pulseRank}</span>
          )}
          {leavingPoints !== null && (
            <span className={CHIP}>
              {fmtPoints(leavingPoints)}
              {/* "pts" for the eye, "points" for the ear: a screen reader
                  spells the abbreviation out letter by letter. */}
              <span aria-hidden="true"> pts</span>
              <span className="sr-only"> points</span> on the bench
            </span>
          )}
        </p>
      </div>

      <div className="shrink-0 text-right">
        <ScoreFigure side={side} basis={basis} />
        {basis === "final" && side.roundTotal != null && (
          <p className="mt-1 font-mono text-xs tabular-nums text-ink-muted">
            {fmtPoints(side.roundTotal)} over both legs
          </p>
        )}
        {basis === "final" && !chopped && side.won && (
          <p className="mt-1 flex items-center justify-end gap-1 text-xs font-bold text-ink">
            <Trophy aria-hidden="true" className="h-3.5 w-3.5" />
            Won
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * The number on the right, the card's hero figure.
 *
 * A result, a live score (with the set lineup's projected finish under it), the
 * set lineup's projection, or the best lineup's, never mixed and never 0.0 in
 * place of a missing number.
 */
function ScoreFigure({ side, basis }: { side: ScheduleMatchupSide; basis: FigureBasis }) {
  if (side.outWeek != null) {
    return <p className="text-xs font-semibold text-ink">Chopped in week {side.outWeek}</p>;
  }
  const scored = basis === "final" || basis === "pending";
  if (basis === "unstored") {
    return <p className="text-xs text-ink-subtle">Score not available</p>;
  }
  const value =
    scored
      ? side.actual
      : basis === "live"
        ? (side.liveScore ?? null)
        : basis === "set"
          ? (side.projectedSet ?? null)
          : side.projectedOptimal;
  const lead =
    scored
      ? "Scored "
      : basis === "live"
        ? "Scored so far "
        : basis === "set"
          ? "Projected "
          : "Best lineup ";
  if (value === null) {
    return (
      <p className="text-xs text-ink-subtle">
        {scored ? "Score not available" : basis === "live" ? "No points yet" : "No projection"}
      </p>
    );
  }
  return (
    <>
      <p className="font-mono text-4xl font-bold leading-none tabular-nums text-ink sm:text-5xl">
        <span className="sr-only">{lead}</span>
        {fmtPoints(value)}
        <span className="sr-only"> points</span>
      </p>
      {basis === "live" && side.projectedSet != null && (
        <p className="mt-1 font-mono text-xs tabular-nums text-ink-muted">
          {fmtPoints(side.projectedSet)} projected
        </p>
      )}
    </>
  );
}
