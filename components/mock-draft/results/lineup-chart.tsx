import { useId } from "react";
import { Bar } from "@/components/league-blueprint/sheet";
import type { LineupRank } from "@/lib/mock-draft/draft-results";
import { NO_PROJECTIONS } from "@/lib/mock-draft/grade-words";
import { TableDisclosure } from "../visuals/table-disclosure";
import { seatName } from "./seat-name";
import type { Seat } from "@/lib/mock-draft/types";
import { positionNounMap } from "@/lib/site";

/**
 * The starting lineup ranking and its table (design spec 14, block 4). Left off the page
 * when the draft had no projections, which the grade text says.
 */

export interface LineupChartProps {
  /** Null when there are no projections at all. */
  lineups: readonly LineupRank[] | null;
  seats: readonly Seat[];
  /** True when the ranking could not be loaded, which is not the same as none. */
  failed?: boolean;
  /** The reader's seat. Null with no team. */
  mySeat?: number | null;
}

const SPOT_WORDS: Record<string, string> = {
  ...positionNounMap(["QB", "RB", "WR", "TE", "K", "DEF"] as const, { heading: true }),
  FLEX: "Flex",
  SUPER_FLEX: "Superflex",
};

export function LineupChart({ lineups, seats, failed = false, mySeat = null }: LineupChartProps) {
  const headingId = useId();
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  const name = (seatNo: number) => seatName(bySeat.get(seatNo), seatNo);
  // The engine's rank, which it takes before rounding. A team with none goes last.
  const rows = [...(lineups ?? [])].sort(
    (a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.seat - b.seat,
  );
  const ranked = rows.flatMap((row) =>
    row.points === null ? [] : [{ seat: row.seat, points: row.points }],
  );
  const best = ranked[0];
  const last = ranked[ranked.length - 1];

  return (
    <section aria-labelledby={headingId}>
      <h2 id={headingId} className="ss-display text-[32px] text-ink sm:text-[40px]">
        Best starting lineups
      </h2>
      <p className="mt-2 text-sm text-ink-muted">
        Points a week each team&apos;s best lineup is projected to score. An empty spot counts the best
        player nobody drafted.
      </p>
      {!best ? (
        <p className="mt-4 text-ink-muted">
          {failed
            ? "Lineup rankings could not be loaded. Refresh the page to try again."
            : NO_PROJECTIONS}
        </p>
      ) : (
        <>
          <div
            role="img"
            aria-label={
              `${name(best.seat)} leads with ${best.points.toFixed(1)} points a week.` +
              (ranked.length > 1 ? ` ${name(last.seat)} is last with ${last.points.toFixed(1)}.` : "")
            }
            className="mt-4"
          >
            <div aria-hidden="true">
              {ranked.map((row) => (
                <div key={row.seat} className={`border-b border-line-soft px-2 py-2 ${row.seat === mySeat ? "ss-row-mine" : ""}`}>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 break-words text-ink">{`${name(row.seat)}${row.seat === mySeat ? " (You)" : ""}`}</span>
                    <span className="ss-fig text-sm font-bold text-ink">
                      {row.points.toFixed(1)}
                    </span>
                  </div>
                  <Bar fraction={best.points > 0 ? row.points / best.points : 0} className="mt-1" />
                </div>
              ))}
            </div>
          </div>
          <TableDisclosure label="best starting lineups">
            <table className="ss-table w-full">
              <caption className="sr-only">Best starting lineups, points a week</caption>
              <thead>
                <tr>
                  <th scope="col" className="text-left">
                    Rank
                  </th>
                  <th scope="col" className="text-left">
                    Team
                  </th>
                  <th scope="col" className="!text-right">
                    Points a week
                  </th>
                  <th scope="col" className="text-left">
                    Lowest scoring spot
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.seat} className={row.seat === mySeat ? "ss-row-mine" : undefined}>
                    <td className={row.rank === null ? "text-ink-muted" : "ss-fig"}>
                      {row.rank ?? "Not ranked"}
                    </td>
                    <th scope="row" className="font-bold [overflow-wrap:anywhere]">
                      {`${name(row.seat)}${row.seat === mySeat ? " (You)" : ""}`}
                    </th>
                    <td className={`!text-right ${row.points === null ? "text-ink-muted" : "ss-fig"}`}>
                      {row.points === null ? "No projection" : row.points.toFixed(1)}
                    </td>
                    <td className="text-left">
                      {row.lowestSpot === null
                        ? "Not available"
                        : (SPOT_WORDS[row.lowestSpot] ?? row.lowestSpot)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableDisclosure>
        </>
      )}
    </section>
  );
}
