import { PlayerNameButton } from "../player-parts";
import { PlanTag } from "../plan-tag";
import { ScoreGauge } from "../visuals/score-gauge";
import { rookieNumbers, seatPlan, shortPickNumber } from "../board/board-helpers";
import { seatName } from "./seat-name";
import { GradeLetter } from "@/components/draft-grading/grade-letter";
import { GradeReview } from "@/components/draft-grading/grade-review";
import { AVERAGE_TEAM_SENTENCE, shownScore } from "@/lib/draft-grading/scale";
import type { StoredSteal } from "@/lib/mock-draft/draft-results";
import { isTied, LINEUP_PARTS, NO_PROJECTIONS, placeOf, teamReview } from "@/lib/mock-draft/grade-words";
import type { RoomPick, Seat } from "@/lib/mock-draft/types";
import type { DraftGrade } from "@/lib/on-the-clock/draft-grade";

/**
 * Every team's grade on the results page (design spec 14, block 3). Each row
 * opens to the review, the parts of the grade and the team's saved picks with the
 * rank and value the grade was worked out from.
 */

export interface GradeListProps {
  /** rosterId is the seat number. Null when the draft could not be graded. */
  grades: readonly DraftGrade[] | null;
  seats: readonly Seat[];
  picks: readonly RoomPick[];
  /** The stored steals, best first, so a review names the same best pick as the headline. */
  steals: readonly StoredSteal[] | null;
  /** The value source's display name, for the saved values. Null when none was stored. */
  sourceName: string | null;
  playerHref?: (playerId: string) => string | null;
  /** The reader's seat, which goes first. Null with no team. */
  mySeat: number | null;
  /** True when the draft had no projections, so lineups are not part of the grades. */
  noProjections?: boolean;
  /** Id of the h2, so "What the grade means" can link to it. */
  headingId: string;
  /** True when the grades could not be loaded, which is not the same as none. */
  failed?: boolean;
  /** True while draft grades are switched off, which is neither of those. */
  off?: boolean;
}

function PicksTable({
  seatNo,
  name,
  picks,
  teams,
  sourceName,
  playerHref,
}: {
  seatNo: number;
  name: string;
  picks: readonly RoomPick[];
  teams: number;
  sourceName: string | null;
  playerHref?: (playerId: string) => string | null;
}) {
  const rookies = rookieNumbers(picks, teams);
  const mine = picks.filter((pick) => pick.seat === seatNo).sort((a, b) => a.pickNo - b.pickNo);
  if (mine.length === 0) return <p className="text-sm text-ink-muted">No picks.</p>;
  return (
    <table className="ss-table w-full">
      <caption className="pb-2 text-left text-sm text-ink-muted">
        {`Picks by ${name}, with ${sourceName ? `${sourceName} ` : ""}rank and value from when the draft started.`}
      </caption>
      <thead>
        <tr>
          <th scope="col" className="text-left">
            Pick
          </th>
          <th scope="col" className="text-left">
            Player
          </th>
          <th scope="col" className="!text-right">
            Rank
          </th>
          <th scope="col" className="!text-right">
            Value
          </th>
        </tr>
      </thead>
      <tbody>
        {mine.map((pick) => (
          <tr key={pick.pickNo}>
            <th scope="row" className="ss-fig text-left font-bold">
              {shortPickNumber(pick.pickNo, teams)}
            </th>
            <td className="text-left [overflow-wrap:anywhere]">
              <PlayerNameButton
                entry={pick}
                number={rookies.get(pick.pickNo)}
                href={
                  pick.kind === "player" ? (playerHref?.(pick.playerId) ?? undefined) : undefined
                }
              />
              {pick.kind === "player" && (
                <span className="block text-ink-muted">
                  {`${pick.position}, ${pick.nflTeam ?? "Free agent"}`}
                </span>
              )}
              {pick.changed && <span className="ss-label block">Changed</span>}
            </td>
            {pick.kind === "rookie_pick" ? (
              <td colSpan={2} className="!text-right text-ink-muted">
                Not saved for rookie picks
              </td>
            ) : (
              <>
                <td className="ss-fig !text-right">{pick.overallRank}</td>
                {pick.value === null ? (
                  <td className="!text-right text-ink-muted">No market value</td>
                ) : (
                  <td className="ss-fig !text-right">
                    {Math.round(pick.value).toLocaleString("en-US")}
                  </td>
                )}
              </>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function GradeList({
  grades,
  seats,
  picks,
  steals,
  sourceName,
  playerHref,
  mySeat,
  noProjections = false,
  headingId,
  failed = false,
  off = false,
}: GradeListProps) {
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  // A mock draft never has trades, and may have had no rookie picks to hold.
  const rookiesDrafted = picks.some((pick) => pick.kind === "rookie_pick");
  const ordered = [...(grades ?? [])].sort(
    (a, b) =>
      Number(b.rosterId === mySeat) - Number(a.rosterId === mySeat) || a.rank - b.rank || a.rosterId - b.rosterId,
  );

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} tabIndex={-1} className="ss-display text-[32px] text-ink sm:text-[40px]">
        Draft grades
      </h2>
      {!off && (
        <div className="mt-2 max-w-3xl space-y-2 text-sm text-ink-muted">
          <p>Each grade compares a team with the others in this room. It does not predict wins.</p>
          <p>
            {"It compares the value of each player with what that pick usually costs by Sleeper ADP, the average spot where a player is drafted." +
              (rookiesDrafted ? " Rookie picks count too." : "") +
              (noProjections
                ? ` ${NO_PROJECTIONS}`
                : " When projections are out, the starting lineup and how often starters beat their projections count too.")}
          </p>
          <p>{`${AVERAGE_TEAM_SENTENCE} That range is marked under each bar.`}</p>
        </div>
      )}
      {ordered.length === 0 ? (
        <p className="mt-4 text-ink-muted">
          {off
            ? `Draft grades are switched off right now.${noProjections ? ` ${NO_PROJECTIONS}` : ""}`
            : failed
              ? "Grades could not be loaded. Refresh the page to try again."
              : "Grades are not available for this draft."}
        </p>
      ) : (
        <ul role="list" className="mt-4 border-t border-line">
          {ordered.map((grade) => {
            const seat = bySeat.get(grade.rosterId);
            const name = seatName(seat, grade.rosterId);
            const omitted = grade.omitted.filter(
              (part) =>
                part.key !== "trades" &&
                (part.key !== "future" || rookiesDrafted) &&
                // Said once for every team, above the list.
                !(noProjections && LINEUP_PARTS.includes(part.key)),
            );
            const plan = seat ? seatPlan(seat) : null;
            const mine = grade.rosterId === mySeat;
            return (
              <li key={grade.rosterId} className="border-b border-line-soft">
                <details className="group">
                  <summary className={`flex min-h-11 cursor-pointer list-none items-center gap-4 px-3 py-3 ${mine ? "ss-row-mine" : ""}`}>
                    <span className="ss-display w-16 shrink-0 text-5xl text-ink">
                      <GradeLetter letter={grade.letter} />
                      <span className="sr-only"> grade</span>
                    </span>{" "}
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="break-words font-bold text-ink">{`${name}${mine ? " (You)" : ""}`}</span>{" "}
                        {plan && <PlanTag plan={plan} />}{" "}
                        <span className="text-sm text-ink-muted">
                          {`${placeOf(grade.rank, ordered.length, isTied(grade, ordered))}, ${shownScore(grade.score)} out of 100`}
                        </span>
                      </span>
                      <ScoreGauge score={grade.score} lamp={mine} className="mt-2" />
                    </span>{" "}
                    <span className="ss-label shrink-0 text-ink-subtle group-open:hidden">
                      Details
                    </span>
                  </summary>
                  <div className="space-y-4 px-3 py-4">
                    <p className="leading-relaxed text-ink"><GradeReview review={teamReview(grade, picks, steals)} /></p>
                    <ul role="list" aria-label="What went into the grade">
                      {grade.components.map((part) => (
                        <li key={part.key} className="border-t border-line-soft py-2">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                            <span className="font-bold text-ink">{part.label}</span>{" "}
                            <span className="ss-fig text-ink">
                              {`${shownScore(part.score)} out of 100, ${Math.round(part.weight * 100)}% of the grade`}
                            </span>
                          </div>
                          {/* Decorative: the score above is the data. */}
                          <div aria-hidden="true" className="ss-bar ss-bar-sm mt-1.5">
                            <div
                              className="ss-bar-fill"
                              style={{ width: `${Math.max(2, Math.min(100, shownScore(part.score)))}%` }}
                            />
                          </div>
                          {part.evidence && (
                            <p className="mt-1.5 text-sm text-ink-muted">{part.evidence}</p>
                          )}
                        </li>
                      ))}
                    </ul>
                    {omitted.length > 0 && (
                      <ul role="list" aria-label="Left out of this grade" className="space-y-1">
                        {omitted.map((part) => (
                          <li key={part.key} className="text-sm text-ink-subtle">
                            {`Left out: ${part.label}. ${part.why}`}
                          </li>
                        ))}
                      </ul>
                    )}
                    <PicksTable
                      seatNo={grade.rosterId}
                      name={name}
                      picks={picks}
                      teams={seats.length}
                      sourceName={sourceName}
                      playerHref={playerHref}
                    />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
