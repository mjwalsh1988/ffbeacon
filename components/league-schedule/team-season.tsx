import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronRight,
  Flag,
  Flame,
  Gauge,
  Leaf,
  Minus,
  Percent,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Panel } from "@/components/dashboard-panel";
import { ChoppedState } from "@/components/league-season/chopped-state";
import { isOutForWeek } from "@/lib/chopped/team-state";
import type {
  HeadToHeadCount,
  ScheduleMatchup,
  ScheduleStretch,
  ScheduleTeam,
  SosState,
} from "@/lib/league-schedule/types";
import {
  CHIP,
  EYEBROW,
  fmtPoints,
  listWords,
  ordinal,
  pctLabel,
  recordLabel,
  stateEdgeClass,
  sidesFor,
  winProbFor,
} from "./format";
import { leagueHref } from "@/lib/league-links";

/**
 * One team, all eighteen weeks.
 *
 * Server component. Everything it shows arrives as props except the difficulty
 * column, which is derived here and explained below.
 *
 * WHY THIS IS A TABLE AND STAYS ONE ON A PHONE
 *   Eighteen rows of five related figures is a table, and turning it into cards
 *   below sm would cost the reader the column headers that make each number
 *   mean something. So the table survives at every width and the compaction
 *   happens by rearranging rather than by shrinking: below sm the week shows
 *   three columns (week, opponent, difficulty) and the result and the win
 *   chance move to a full-width row directly underneath, where the meter has
 *   room to be read.
 *
 * THE PHONE ROW CARRIES THE RESULT TOO
 *   The Result or projection column is display:none below sm, because five
 *   columns of figures at 360px made the table unreadable. It used to be left
 *   to the matchup page, which meant a phone showed no score and no win or loss
 *   for a finished week at all. The mobile-first rule does not allow that, so
 *   the same ScoreSummary renders in the full-width row instead: "Won, 112.4
 *   to 108.9" on a settled week, "Projected, 121.4 to 118.0" above the meter on
 *   an unplayed one. Exactly one copy is displayed at any width (the column
 *   from sm up, the row below it), so nothing is read twice.
 *
 * WHERE THE DIFFICULTY WORD COMES FROM
 *   Hard, even and easy compare each opponent projection against the MEDIAN
 *   opponent on this team's own schedule, not against the league. That is a
 *   deliberately narrow claim, and it is the one the props can actually
 *   support: the caller hands over one team's rows, so a league-wide baseline
 *   would have to be invented. The caption says which comparison is being made,
 *   because "hard" with no stated baseline is a number nobody can check.
 *
 * A CHOPPED LEAGUE GETS ITS OWN TABLE
 *   It has no head to head games, so the opponent, win chance and difficulty
 *   columns and the schedule tiles all describe nothing. Its table says what is
 *   true each week for this one team: the score or projection and the outcome.
 *   Three columns fit a phone, so it needs no second row below sm.
 */

const HARD_EDGE = 1.05;
const EASY_EDGE = 0.95;

/**
 * The vertical rule between two columns.
 *
 * Eighteen rows of five figures with nothing between the columns reads as a
 * drift of loose numbers rather than a table: the eye has no edge to follow
 * down, so a figure in column three and the week it belongs to stop looking
 * connected. A hairline on the right of every cell except the last gives each
 * column a side. It is drawn on the cells rather than on a `col` element
 * because `border` on `<col>` is ignored under border-collapse in most engines.
 */
const COL_RULE = "";

/**
 * Every body cell: padding, and the hover wash.
 *
 * The hover used to sit on the `tr`. In the separate border model a row's
 * background paints behind its cells and ignores any radius, so with the week
 * cell styled it would have shown a mismatch behind the border on
 * every hover. Painting the wash on the cells instead lets each one clip its
 * own background.
 *
 * The wash is the `wash` token, the one step off the ground in both editions.
 *
 * The gap BETWEEN rows is border-spacing on the table, not padding here.
 *
 * `md:pl-6` is the desktop-only indent: real air on the left of each column so a
 * figure sits inside its column rather than against the rule separating it from
 * the one before. It stays off below md, where the table is already fighting for
 * horizontal room and every pixel of padding comes out of the text.
 *
 * The bottom padding is written mobile-first (`pb-2.5 sm:pb-4`) rather than as a
 * `max-sm:` override. Below sm this row is followed by its own win chance row
 * and a hairline between the two, so it closes tighter than it does on desktop
 * where the same padding is the last thing before the gap to the next week.
 * Writing it as an override would leave two `pb-*` utilities racing on source
 * order.
 */
const CELL_PAD =
  "px-2.5 pt-4 pb-2.5 transition-colors group-hover/row:bg-wash sm:pb-4 md:pl-6";

/**
 * The rule under one row, on the cells of the phone row.
 *
 * The table is an ss-table, which already draws a 1 px ink rule under every
 * cell (borders set on a `tr` are not painted in the separate border model, so
 * the rule lives on the cells).
 */
const ROW_RULE = "border-b border-line-soft";

/**
 * The cells of a week's MAIN row.
 *
 * From sm up the ss-table rule is the closing edge of the week. Below sm it is
 * not: the win chance row renders underneath and carries the rule instead, so
 * the two rows read as one week rather than as two.
 */
const BODY_ROW_RULE = "max-sm:border-b-0";

/**
 * The header band stays tight. It is one line of labels, not a row of data.
 *
 * The `md:pl-6` matches CELL_PAD exactly. The indent has to be on both or a
 * heading stops sitting over its own column.
 */
const HEAD_PAD = "px-2.5 py-3 md:pl-6";

/** One week on one team's slate. Exported so the page can build the array. */
export type SeasonRow = {
  week: number;
  isFinal: boolean;
  /** Points are on the week and it is not stamped final yet. */
  awaitingFinal?: boolean;
  isCurrent: boolean;
  isPlayoffWeek: boolean;
  matchup: ScheduleMatchup | null;
};

type Difficulty = "hard" | "even" | "easy" | "unknown";

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function classifyDifficulty(points: number | null, baseline: number | null): Difficulty {
  if (points === null || baseline === null || baseline <= 0) return "unknown";
  const ratio = points / baseline;
  if (ratio >= HARD_EDGE) return "hard";
  if (ratio <= EASY_EDGE) return "easy";
  return "even";
}

const DIFFICULTY_WORD: Record<Difficulty, string> = {
  hard: "Hard",
  even: "Even",
  easy: "Easy",
  unknown: "Not available",
};

/** The words for the remaining schedule, including every way there is none. */
function remainingScheduleTile(
  sosState: SosState,
  summary: { remainingSosRank: number | null; remainingSosPoints: number | null },
): { value: string; sub: string } {
  const { remainingSosRank, remainingSosPoints } = summary;
  // Asked before the figure: a row from an older model still holds points here.
  // The other empty states only arise when no team has a figure.
  if (sosState !== "season-over" && remainingSosPoints !== null) {
    return {
      value: remainingSosRank === null ? "Not available" : ordinal(remainingSosRank),
      sub: `Opponents project ${fmtPoints(remainingSosPoints)} points a week. Rank 1 is the hardest schedule left.`,
    };
  }
  switch (sosState) {
    case "season-over":
      return { value: "No games left", sub: "The regular season is over." };
    case "no-schedule":
      return { value: "Not available", sub: "The remaining games are not published yet." };
    case "ready":
      return { value: "No games left", sub: "This team has no games left to rank." };
    case "not-scored":
      return {
        value: "Not available",
        sub: "No Power Pulse row for this league yet, so there is nothing to rank.",
      };
  }
}

/** "Weeks 5 to 7". A stretch is a range, so it is written as one. */
function stretchLabel(stretch: ScheduleStretch): string {
  return stretch.startWeek === stretch.endWeek
    ? `Week ${stretch.startWeek}`
    : `Weeks ${stretch.startWeek} to ${stretch.endWeek}`;
}

export function TeamSeason({
  team,
  own,
  rows,
  sleeperLeagueId,
  linkUsername,
  playoffWeekStart,
  sosState,
  chopped,
  summary,
  choppedShownAbove = false,
}: {
  team: ScheduleTeam;
  /** True when the team on screen is the reader's own. */
  own: boolean;
  rows: SeasonRow[];
  sleeperLeagueId: string;
  linkUsername: string | null;
  playoffWeekStart: number;
  sosState: SosState;
  chopped: boolean;
  summary: {
    remainingSosRank: number | null;
    remainingSosPoints: number | null;
    projectedWins: number | null;
    hardest: ScheduleStretch | null;
    easiest: ScheduleStretch | null;
    h2h: HeadToHeadCount[];
  };
  /** The page already says this team was chopped, so it is not said again. */
  choppedShownAbove?: boolean;
}) {
  const outWeek = team.eliminatedWeek ?? null;

  if (chopped) {
    const panel = (
      <Panel
        id="schedule-team-season"
        eyebrow="The season"
        title={`${team.teamName}, week by week`}
        helper={`${rows.length} weeks on the slate. Each week the lowest score in the league is chopped.`}
      >
        <ChoppedSeasonTable
          team={team}
          rows={rows}
          sleeperLeagueId={sleeperLeagueId}
          linkUsername={linkUsername}
        />
      </Panel>
    );
    if (outWeek === null || choppedShownAbove) return panel;
    return (
      <>
        <ChoppedState week={outWeek} teamName={team.teamName} own={own} />
        {panel}
      </>
    );
  }

  const opponentPoints = rows
    .map((row) =>
      row.matchup ? sidesFor(row.matchup, team.sleeperRosterId).opponent : null,
    )
    .map((side) => side?.projectedOptimal ?? null)
    .filter((value): value is number => value !== null);
  const baseline = median(opponentPoints);

  // The divider goes before the first row that is in the playoffs, so a league
  // whose slate stops short of its own playoff start simply never draws it.
  const firstPlayoffWeek = rows.find((row) => row.week >= playoffWeekStart)?.week ?? null;

  const repeats = summary.h2h.filter((entry) => entry.meetings.length > 1);
  const remaining = remainingScheduleTile(sosState, summary);
  const { hardest, easiest } = summary;
  const noStretch = "Not enough projected opponents to pick a run out.";

  return (
    <Panel
      id="schedule-team-season"
      eyebrow="The season"
      title={`${team.teamName}, week by week`}
      helper={`${recordLabel(team.record)} so far, with ${rows.length} weeks on the slate.`}
    >
      <dl className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          Icon={Gauge}
          label="Remaining schedule"
          value={remaining.value}
          sub={remaining.sub}
        />
        <StatTile
          Icon={Trophy}
          label="Projected wins"
          value={
            summary.projectedWins === null
              ? "Not available"
              : fmtPoints(summary.projectedWins)
          }
          sub={
            summary.projectedWins === null
              ? "Projected wins come from Power Pulse, which has not scored this league yet."
              : "Across the full season, wins already banked included."
          }
        />
        <StatTile
          Icon={Flame}
          label="Hardest stretch"
          value={hardest === null ? "Not available" : stretchLabel(hardest)}
          sub={
            hardest === null
              ? noStretch
              : `Opponents average ${fmtPoints(hardest.opponentPoints)} points across the run.`
          }
        />
        <StatTile
          Icon={Leaf}
          label="Easiest stretch"
          value={easiest === null ? "Not available" : stretchLabel(easiest)}
          sub={
            easiest === null
              ? noStretch
              : `Opponents average ${fmtPoints(easiest.opponentPoints)} points across the run.`
          }
        />
      </dl>

      <p className="mt-3 text-xs leading-relaxed text-ink-muted">
        {repeats.length === 0
          ? "This team plays every opponent once."
          : `Plays twice or more: ${repeats
              .map(
                (entry) =>
                  `${entry.opponentName} in ${listWords(entry.meetings.map((w) => `week ${w}`))}`,
              )
              .join("; ")}.`}
      </p>

      {/* The table can never push the page sideways, whatever a team name does
          to the opponent column. */}
      <div className="ss-scroll mt-4 overflow-x-auto">
        {/* Below sm a week is two rows with no gap between them, so the pair
            reads as one week; the rule under the win chance row closes it. */}
        <table className="ss-table">
          <caption className="sr-only">
            {team.teamName} week by week. Columns: week, opponent with record and Power
            Pulse rank, result or projection, win chance, and difficulty. On a narrow
            screen the result and the win chance move to their own row under each
            week. Hard, even and easy
            compare each opponent projected total against the median opponent on this
            team schedule.
          </caption>
          {/* The header is a band with a rule under it, and each label carries
              an icon. The icons are decorative and every one of them sits beside
              the word it illustrates, so nothing here depends on recognizing a
              glyph. */}
          <thead className="text-ink-subtle">
            <tr>
              <HeadCell Icon={CalendarDays} label="Week" />
              <HeadCell Icon={Users} label="Opponent" />
              {/* Both fold into the full-width row under each week below sm,
                  never dropped. */}
              <HeadCell Icon={Swords} label="Result or projection" smUp />
              <HeadCell Icon={Percent} label="Win chance" smUp />
              <HeadCell Icon={Gauge} label="Difficulty" last />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <SeasonTableRow
                key={row.week}
                row={row}
                team={team}
                baseline={baseline}
                sleeperLeagueId={sleeperLeagueId}
                linkUsername={linkUsername}
                dividerBefore={firstPlayoffWeek !== null && row.week === firstPlayoffWeek}
                playoffWeekStart={playoffWeekStart}
              />
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/**
 * The chopped league's week by week.
 *
 * The week cell carries the link to that week's page. A week after the team
 * went out has no score and no page to open, so it says so across both columns.
 */
function ChoppedSeasonTable({
  team,
  rows,
  sleeperLeagueId,
  linkUsername,
}: {
  team: ScheduleTeam;
  rows: SeasonRow[];
  sleeperLeagueId: string;
  linkUsername: string | null;
}) {
  const outWeek = team.eliminatedWeek ?? null;
  const cell = `relative ${CELL_PAD} max-sm:pb-4`;

  return (
    <div className="ss-scroll overflow-x-auto">
      <table className="ss-table">
        <caption className="sr-only">
          {team.teamName} week by week. Columns: week, score or projection, and
          outcome.
        </caption>
        <thead className="text-ink-subtle">
          <tr>
            <HeadCell Icon={CalendarDays} label="Week" />
            <HeadCell Icon={Gauge} label="Score or projection" />
            <HeadCell Icon={Flag} label="Outcome" last />
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            if (isOutForWeek(outWeek, row.week)) {
              return (
                <tr key={row.week} className="align-top">
                  <th scope="row" className={`${cell} text-left font-medium text-ink`}>
                    <span className="whitespace-nowrap">Week {row.week}</span>
                  </th>
                  <td colSpan={2} className={`${cell} text-ink-muted`}>
                    Chopped in week {outWeek}
                  </td>
                </tr>
              );
            }

            const self = row.matchup
              ? sidesFor(row.matchup, team.sleeperRosterId).self
              : null;
            const chopWeek = row.week === outWeek;
            const scored = chopWeek || row.isFinal || row.awaitingFinal === true;
            const usesSet =
              self?.projectedSet !== null && self?.projectedSet !== undefined;
            const figure = scored
              ? (self?.actual ?? null)
              : usesSet
                ? (self?.projectedSet ?? null)
                : (self?.projectedOptimal ?? null);
            const outcome = chopWeek
              ? "Chopped"
              : row.awaitingFinal
                ? "Final pending"
                : row.isFinal
                  ? self === null
                    ? "No result"
                    : "Survived"
                  : self?.liveScore !== null && self?.liveScore !== undefined
                    ? "Not final yet"
                    : "Not played yet";
            const href =
              row.matchup === null
                ? null
                : leagueHref(
                    sleeperLeagueId,
                    `/matchups/${row.week}/${team.sleeperRosterId}`,
                    linkUsername,
                  );

            return (
              <tr key={row.week} className="group/row align-top">
                <th scope="row" className={`${cell} text-left font-medium text-ink`}>
                  {href === null ? (
                    <span className="whitespace-nowrap">Week {row.week}</span>
                  ) : (
                    <Link
                      href={href}
                      className="whitespace-nowrap after:absolute after:inset-0 hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      Week {row.week}
                      <span className="sr-only">, open the lineups</span>
                      <ChevronRight
                        aria-hidden="true"
                        className="ml-1 inline h-3.5 w-3.5 text-accent"
                      />
                    </Link>
                  )}
                  {row.isCurrent && (
                    <span className="mt-0.5 block text-xs font-normal text-ink-subtle">
                      This week
                    </span>
                  )}
                </th>
                <td className={cell}>
                  {href !== null && <CellOverlayLink href={href} />}
                  {figure === null ? (
                    <span className="text-ink-subtle">
                      {scored ? "No score" : "No projection"}
                    </span>
                  ) : (
                    <>
                      <span className="block font-mono text-sm font-bold tabular-nums text-ink">
                        {fmtPoints(figure)}
                      </span>
                      <span className="mt-0.5 block text-xs text-ink-subtle">
                        {scored ? "Score" : usesSet ? "Projected" : "Best lineup"}
                      </span>
                    </>
                  )}
                </td>
                <td className={`${cell} font-semibold text-ink`}>
                  {href !== null && <CellOverlayLink href={href} />}
                  {outcome}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** One column heading: an icon, the word, and the rule down its right side. */
function HeadCell({
  Icon,
  label,
  smUp = false,
  last = false,
}: {
  Icon: LucideIcon;
  label: string;
  /** True on the column that is display:none below sm. */
  smUp?: boolean;
  /** The last column carries no rule, or the table grows an outer edge. */
  last?: boolean;
}) {
  return (
    <th
      scope="col"
      className={`${HEAD_PAD} ${last ? "" : COL_RULE} ${
        smUp ? "hidden sm:table-cell" : ""
      }`}
    >
      <span className="flex items-center gap-1.5">
        <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-accent" />
        {label}
      </span>
    </th>
  );
}

function StatTile({
  label,
  value,
  sub,
  Icon,
}: {
  label: string;
  value: string;
  sub: string;
  Icon: LucideIcon;
}) {
  return (
    <div className="border-t border-line-soft pt-3">
      <dt className={`${EYEBROW} flex items-center gap-1.5`}>
        <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
        {label}
      </dt>
      <dd className="mt-1">
        <span className="block font-mono text-xl font-extrabold tabular-nums text-ink">
          {value}
        </span>
        <span className="mt-1 block text-xs leading-relaxed text-ink-muted">
          {sub}
        </span>
      </dd>
    </div>
  );
}

function SeasonTableRow({
  row,
  team,
  baseline,
  sleeperLeagueId,
  linkUsername,
  dividerBefore,
  playoffWeekStart,
}: {
  row: SeasonRow;
  team: ScheduleTeam;
  baseline: number | null;
  sleeperLeagueId: string;
  linkUsername: string | null;
  dividerBefore: boolean;
  playoffWeekStart: number;
}) {
  const pair = row.matchup ? sidesFor(row.matchup, team.sleeperRosterId) : null;
  const self = pair?.self ?? null;
  const opponent = pair?.opponent ?? null;
  const winProb = row.matchup ? winProbFor(row.matchup, team.sleeperRosterId) : null;
  const difficulty = classifyDifficulty(opponent?.projectedOptimal ?? null, baseline);
  // The bye is checked FIRST, and it has to be.
  //
  // `won` is false for three different things: a loss, a tie, and a roster with
  // no opponent that week. An odd-team league gives one manager a bye, and the
  // ladder below has no branch for it, so a week nobody played came out as
  // "Tied". Absence of an opponent is unambiguous in the data
  // (`ScheduleMatchup.away` is nullable and `sidesFor` returns null for the
  // opponent), so the answer is to ask that question before the other two.
  //
  // Leg 1 of a two-week playoff round decides nothing yet. An
  // unpaired roster in a playoff week has a bye or is out, not an odd count.
  // "Projected" is the set lineup (the week in play); any later week has no
  // lineup set yet and shows the best lineup, named as such.
  const leg = row.matchup?.leg ?? null;
  const usesSet = self?.projectedSet !== null && self?.projectedSet !== undefined;
  const awaiting = row.awaitingFinal === true;
  const outcome = awaiting
    ? "Final pending"
    : !row.isFinal
    ? usesSet
      ? "Projected"
      : "Best lineup"
    : opponent === null
        ? row.isPlayoffWeek
          ? "No game"
          : "Bye"
        : leg === 1
          ? "Leg 1 of 2"
          : self?.won
            ? "Won"
            : opponent.won
              ? "Lost"
              : "Tied";

  const scored = row.isFinal || awaiting;
  const selfFigure = scored
    ? (self?.actual ?? null)
    : usesSet
      ? (self?.projectedSet ?? null)
      : (self?.projectedOptimal ?? null);
  const oppFigure = scored
    ? (opponent?.actual ?? null)
    : usesSet
      ? (opponent?.projectedSet ?? null)
      : (opponent?.projectedOptimal ?? null);

  const href = leagueHref(
    sleeperLeagueId,
    `/matchups/${row.week}/${team.sleeperRosterId}`,
    linkUsername,
  );

  return (
    <>
      {dividerBefore && (
        <tr>
          {/* A real structural header for the block below it, not a styled
              spacer row. colSpan covers the win probability column too, which
              is display:none below sm rather than absent from the table. */}
          <th
            scope="colgroup"
            colSpan={5}
            className="px-2.5 py-2 text-left text-xs font-bold uppercase tracking-[0.16em] text-violet-ink"
          >
            <span className="flex items-center gap-1.5">
              <Trophy aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              Playoffs begin week {playoffWeekStart}
            </span>
          </th>
        </tr>
      )}
          {/* State is said in words: the week cell carries "This week", "Final",
              "Playoffs" or "Upcoming" underneath the week number, and stateEdgeClass
              adds no class. */}
          <tr className="group/row align-top">
            <th
              scope="row"
              className={`relative ${CELL_PAD} ${BODY_ROW_RULE} ${COL_RULE} text-left font-medium text-ink ${stateEdgeClass(
                {
                  isFinal: row.isFinal,
                  isCurrent: row.isCurrent,
                },
              )}`}
            >
              {opponent !== null && <CellOverlayLink href={href} />}
              {/* THE AFFORDANCE LIVES HERE, not in the opponent cell.
                  It used to be a third line reading "Lineups" under the opponent's
                  record, which pushed that one cell to three lines while every other
                  cell in the row was two, so nothing lined up. The chevron beside
                  the week says the same thing in the space already taken. It is
                  aria-hidden and it is not the link: the named anchor in the
                  opponent cell is, and its own name already says "open the
                  matchup". A bye has no matchup to open, so it gets no chevron. */}
              <span className="flex items-center gap-1 whitespace-nowrap">
                Week {row.week}
                {opponent !== null && (
                  <ChevronRight
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-accent transition-transform motion-safe:group-hover/row:translate-x-0.5"
                  />
                )}
              </span>
              <span className="mt-0.5 block text-xs font-normal text-ink-subtle">
                {row.isCurrent
                  ? "This week"
                  : row.isFinal
                    ? "Final"
                    : awaiting
                      ? "Final pending"
                      : row.isPlayoffWeek
                        ? "Playoffs"
                        : "Upcoming"}
              </span>
            </th>

            {/* Positioned so the opponent link can stretch over the whole cell.
                The link text is one line of about 20px, which is under the 44px
                floor on a phone; the overlay makes the target the full two-line
                cell without padding the row out or lengthening the link name. */}
            <td className={`relative ${CELL_PAD} ${BODY_ROW_RULE} ${COL_RULE}`}>
              {opponent === null ? (
                <>
                  <span className="block text-ink">No opponent</span>
                  <span className="mt-0.5 block text-xs text-ink-subtle">
                    This roster sits out the week
                  </span>
                </>
              ) : (
                <>
                  <Link
                    href={href}
                    className="block font-medium text-ink after:absolute after:inset-0 hover:text-accent focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    <span className="sr-only">
                      Week {row.week}, open the matchup against{" "}
                    </span>
                    {opponent.teamName}
                  </Link>
                  <span className="mt-0.5 block text-xs text-ink-subtle">
                    {recordLabel(opponent.record)}
                    {opponent.pulseRank !== null && `, Pulse #${opponent.pulseRank}`}
                  </span>
                </>
              )}
            </td>

            <td
              className={`relative hidden ${CELL_PAD} ${BODY_ROW_RULE} ${COL_RULE} sm:table-cell`}
            >
              {opponent !== null && <CellOverlayLink href={href} />}
              <ScoreSummary
                selfFigure={selfFigure}
                oppFigure={oppFigure}
                oppOutWeek={opponent?.outWeek ?? null}
                outcome={outcome}
              />
            </td>

            <td
              className={`relative hidden ${CELL_PAD} ${BODY_ROW_RULE} ${COL_RULE} sm:table-cell`}
            >
              {opponent !== null && <CellOverlayLink href={href} />}
              <WinChance isFinal={row.isFinal} awaiting={awaiting} winProb={winProb} />
            </td>

            {/* align-middle rather than the row's align-top: this cell holds one
                pill and nothing else, and pinned to the top of a three-line row it
                floated above its own numbers. */}
            <td className={`relative ${CELL_PAD} ${BODY_ROW_RULE} align-middle`}>
              {opponent !== null && <CellOverlayLink href={href} />}
              <DifficultyChip
                difficulty={difficulty}
                points={opponent?.projectedOptimal ?? null}
              />
            </td>
          </tr>

          {/* RESULT AND WIN CHANCE, ON THEIR OWN LINE BELOW sm.
              Both columns are display:none on a phone, and a fourth column would
              not fit at 360px anyway, so they get a full-width row of their own
              directly under the week they belong to.

              TWO THINGS TIE IT TO THAT WEEK, because a full-width row under a table
              row is otherwise just the next thing down. The two rows touch, and it
              owns the rule that closes the week, which the main row's cells drop
              below sm, so the divider lands after the meter rather than between the
              two halves of one week.

              colSpan is 5, the full width of the table. The two hidden columns are
              display:none rather than absent from the markup, so they still count. */}
          <tr className="sm:hidden">
            <td
              colSpan={5}
              className={`relative ${ROW_RULE} px-2.5 pb-4 pt-2.5 ${stateEdgeClass(
                {
                  isFinal: row.isFinal,
                  isCurrent: row.isCurrent,
                },
              )}`}
            >
              {opponent !== null && <CellOverlayLink href={href} />}
              {/* The result column is display:none at this width, so its figures
                  live here instead. A settled week needs no win chance under it:
                  the outcome word already says how it went. */}
              <ScoreSummary
                selfFigure={selfFigure}
                oppFigure={oppFigure}
                oppOutWeek={opponent?.outWeek ?? null}
                outcome={outcome}
                inline
              />
              {!scored && (
                <div className="mt-2">
                  <WinChance isFinal={row.isFinal} winProb={winProb} inline />
                </div>
              )}
            </td>
          </tr>
    </>
  );
}

/**
 * Makes one more cell of a week open that week's matchup.
 *
 * WHY THIS IS NOT ONE STRETCHED LINK OVER THE ROW
 *   The named link in the opponent cell covers its own cell with
 *   `after:absolute after:inset-0`, and that is as far as it can reach: the
 *   nearest positioned ancestor is the `td`. Stretching it across the row means
 *   making the `tr` the containing block, and if any engine declines to honor
 *   `position: relative` on a table row the overlay does not shrink, it escapes
 *   to the next positioned ancestor, which here is the whole Panel. Every row
 *   would then cover the entire panel and the last one in the markup would win
 *   every click. A failure mode that bad is not worth the tidier markup.
 *
 *   So each remaining cell gets its own overlay instead. Cells are reliable
 *   containing blocks in every engine, and the result is the behavior a reader
 *   expects: anywhere in the week opens the week.
 *
 * WHY THE EXTRA ANCHORS ARE HIDDEN
 *   They are duplicates of a link that already exists, so announcing four more
 *   copies of the same destination would make the row read as five links to one
 *   place, and tabbing through eighteen weeks would take ninety stops instead of
 *   eighteen. `aria-hidden` takes them out of the accessibility tree and
 *   `tabIndex={-1}` takes them out of the tab order, which leaves exactly one
 *   real link per week: the named one in the opponent cell, which is the one
 *   that carries the accessible name and the focus ring. These are for the
 *   mouse and the thumb.
 */
function CellOverlayLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-hidden="true"
      tabIndex={-1}
      className="absolute inset-0"
    />
  );
}

/**
 * The win chance figure and its meter, in both layouts.
 *
 * One component so the desktop column and the phone row cannot drift into
 * quoting the same probability two different ways.
 *
 * The number carries the answer and the meter reinforces it. A 6px two-tone bar
 * on its own could not be read: at that height an 80/20 split and a 60/40 split
 * look about the same, so the reader was doing arithmetic off the caption. The
 * percentage is the large thing, tinted by which side of even it falls on, with
 * a track underneath that fills from the left against a dashed center mark.
 *
 * `inline` is the phone row: the label sits beside the number instead of above
 * the column, because a full-width row has no heading of its own to inherit.
 */
function WinChance({
  isFinal,
  winProb,
  awaiting = false,
  inline = false,
}: {
  isFinal: boolean;
  awaiting?: boolean;
  winProb: number | null;
  inline?: boolean;
}) {
  if (isFinal) {
    return <span className="text-xs text-ink-subtle">Game is final</span>;
  }
  if (awaiting) {
    return <span className="text-xs text-ink-subtle">Games played</span>;
  }
  if (winProb === null) {
    return (
      <span className="text-xs text-ink-subtle">
        {inline ? "Win chance not available" : "Not available"}
      </span>
    );
  }

  const tone = winProb >= 0.5 ? "text-ink" : "text-violet-ink";
  const fill = winProb >= 0.5 ? "bg-ink" : "bg-violet";

  return (
    <>
      {/* One visible text node for the figure. The words the eye gets from
          the column heading are sr-only INSIDE the same element, so pointing
          at the number reads the number rather than going silent. */}
      <span className={inline ? "flex items-baseline gap-1.5" : "block"}>
        <span className={`font-mono text-base font-bold tabular-nums ${tone}`}>
          {pctLabel(winProb)}
          {!inline && <span className="sr-only"> to win</span>}
        </span>
        {inline && (
          <span className="text-xs font-medium text-ink-muted">to win</span>
        )}
      </span>
      <span
        aria-hidden="true"
        className="ss-bar ss-bar-sm relative mt-1 block w-full overflow-hidden"
      >
        <span
          className={`block h-full ${fill}`}
          style={{ width: `${Math.max(3, Math.round(winProb * 100))}%` }}
        />
        <span
          className={`absolute inset-y-0 left-1/2 w-0 -translate-x-1/2 border-l-2 border-dashed ${
            winProb >= 0.5 ? "border-ground" : "border-ink"
          }`}
        />
      </span>
    </>
  );
}

/**
 * The "112.4 to 108.9" pair and the outcome word under it, in both layouts.
 *
 * One component so the desktop column and the phone row cannot quote the same
 * week two different ways. `inline` is the phone row: the outcome word leads,
 * on the same line, because a full-width row has no column heading to explain
 * what the two numbers are.
 */
function ScoreSummary({
  selfFigure,
  oppFigure,
  oppOutWeek,
  outcome,
  inline = false,
}: {
  selfFigure: number | null;
  oppFigure: number | null;
  /** Set when the opponent was chopped before this week. */
  oppOutWeek: number | null;
  outcome: string | null;
  inline?: boolean;
}) {
  const figures =
    selfFigure === null && oppFigure === null && oppOutWeek === null ? (
      <span className="font-sans text-sm font-normal text-ink-subtle">Not available</span>
    ) : (
      /* One side missing and the other present. The missing half says so
         in words, the same words used when both are gone: "N/A" is
         pronounced three different ways by three screen readers and none of
         them is a sentence. */
      <span className="font-mono text-sm font-bold tabular-nums text-ink">
        <SideFigure value={selfFigure} />
        <span className="mx-1 text-ink-subtle">to</span>
        {oppOutWeek === null ? (
          <SideFigure value={oppFigure} />
        ) : (
          <span className="font-sans text-xs font-normal text-ink-subtle">
            Chopped in week {oppOutWeek}
          </span>
        )}
      </span>
    );

  if (inline) {
    return (
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <OutcomeLabel outcome={outcome} inline />
        {figures}
      </span>
    );
  }
  return (
    <>
      <span className="block">{figures}</span>
      <OutcomeLabel outcome={outcome} />
    </>
  );
}

/**
 * Won, Lost, Tied, Bye, or Projected.
 *
 * The word is the label and it is always there. The icon and the tint only
 * repeat it, so the column survives grayscale and a screen reader that sees
 * neither. A win is the one outcome that gets a color, because it is the one a
 * reader is scanning the column for.
 */
function OutcomeLabel({
  outcome,
  inline = false,
}: {
  outcome: string | null;
  inline?: boolean;
}) {
  const word = outcome ?? "Projected";
  const Icon: LucideIcon | null =
    word === "Won"
      ? Trophy
      : word === "Lost"
        ? ArrowDown
        : word === "Tied"
          ? Minus
          : word === "Bye"
            ? CalendarDays
            : null;
  const tone = word === "Won" ? "text-ink" : "text-ink-subtle";

  return (
    <span
      className={`${inline ? "inline-flex" : "mt-1 flex"} items-center gap-1 text-xs font-semibold ${tone}`}
    >
      {Icon && <Icon aria-hidden="true" className="h-3 w-3 shrink-0" />}
      {word}
      {/* A pause between the word and the score that follows it on a phone. */}
      {inline && <span className="sr-only">,</span>}
    </span>
  );
}

/**
 * One half of the "112.4 to 108.9" pair.
 *
 * Drops out of the mono treatment when there is nothing to show, because at
 * that point it is a sentence rather than a measurement.
 */
function SideFigure({ value }: { value: number | null }) {
  if (value === null) {
    return (
      <span className="font-sans text-xs font-normal text-ink-subtle">
        Not available
      </span>
    );
  }
  return <>{fmtPoints(value)}</>;
}

/**
 * Hard, even or easy.
 *
 * The word is the label and the arrow only repeats it, so the column survives
 * grayscale, color blindness, and a screen reader that never sees either.
 *
 * WHY THE PROJECTED FIGURE IS NOT DRAWN
 *   The chip used to carry "121.4 projected" on a second line under it, which
 *   pushed the pill off center in its own cell and repeated a number that is
 *   already the right-hand half of the Result or projection column on every
 *   unplayed week. It is still announced, as part of the chip's own text, so a
 *   screen reader user keeps the baseline the word is measured against on a
 *   settled week, where the visible columns show actual scores instead.
 */
function DifficultyChip({
  difficulty,
  points,
}: {
  difficulty: Difficulty;
  points: number | null;
}) {
  const Icon =
    difficulty === "hard" ? ArrowUp : difficulty === "easy" ? ArrowDown : Minus;
  const tone =
    difficulty === "hard"
      ? "ss-tag-lamp"
      : difficulty === "easy"
        ? "ss-tag-wash"
        : "ss-tag";

  if (difficulty === "unknown") {
    return <span className="text-xs text-ink-subtle">Not available</span>;
  }

  return (
    <span className={`${CHIP} ${tone}`}>
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {DIFFICULTY_WORD[difficulty]}
      {points !== null && (
        <span className="sr-only">
          , this opponent projects {fmtPoints(points)} points
        </span>
      )}
    </span>
  );
}
