import type { ReactNode } from "react";
import { ordinal } from "@/lib/league-team-status";
import { bestPicks, markWords, rankGapWords } from "@/lib/mock-draft/pick-value";
import { TableDisclosure } from "./table-disclosure";

/**
 * A team's picks as columns on a center line (design spec 3, P10): up is a player who
 * lasted past his rank, down is one taken before it. Only a steal is filled in the lamp
 * color: most picks are a few places late. The same figures are in the table under it.
 */

export interface ValueColumn {
  /** "10.01" */
  pick: string;
  round: number;
  /** Null for a rookie pick. */
  playerId: string | null;
  /** In plain words, for the summary. */
  name: string;
  /** What the table shows for the name, such as a link. The name when left out. */
  label?: ReactNode;
  /** Players drafted before him, plus one. Null for a pick that is not measured. */
  place: number | null;
  /** Places after his rank, or before it when below 0. Null for a pick that is not measured. */
  gap: number | null;
  /** Why there is no gap. */
  note?: string;
}

/** Every fifth round is numbered under the chart, and the first. */
const isNumbered = (round: number) => round === 1 || round % 5 === 0;

export function ValueColumns({
  columns,
  steals,
  scale,
  whose,
  caption,
}: {
  columns: readonly ValueColumn[];
  /** The team's steals, best first. Null when they could not be worked out. */
  steals: readonly { playerId: string; times: number }[] | null;
  /** The gap a full height column stands for. */
  scale: number;
  /** "Your", or "Team 4:" before "best pick". */
  whose: string;
  caption: string;
}) {
  const measured = columns.flatMap(({ name, playerId, place, gap }, index) =>
    gap === null ? [] : [{ name, playerId, place, gap, index }],
  );
  // The same best pick as in the headline and the list of steals.
  const [best] = bestPicks(measured, steals ?? []);
  if (!best) return <p className="mt-4 text-ink-muted">This team has no picks that can be measured.</p>;
  const stolen = new Map(steals?.map((steal) => [steal.playerId, steal.times]));
  const isSteal = (playerId: string | null) => playerId !== null && stolen.has(playerId);
  /** ", 2.4 times the steal mark", and nothing for a pick that is not a steal. */
  const markOf = (playerId: string | null) => {
    const times = playerId === null ? undefined : stolen.get(playerId);
    return times === undefined ? "" : `, ${markWords(times)}`;
  };
  const names = measured.flatMap(({ playerId, name }) => (isSteal(playerId) ? [name] : []));
  const stealSummary =
    steals === null ? "" : names.length === 0 ? " None of them was a steal." : ` Steals: ${names.join(", ")}.`;
  const worst = measured.reduce((low, one) => (one.gap < low.gap ? one : low));
  return (
    <>
      {steals !== null && (
        <p className="mt-3 max-w-3xl text-sm text-ink-muted">
          A yellow column is a steal. Any other column going up lasted past his rank, but was not a steal.
          {stolen.size > 0 &&
            " The player named is the best pick. Places early in a draft count for more, so a taller column later on can rank under it."}
        </p>
      )}
      <div
        role="img"
        aria-label={`${whose} best pick ${isSteal(best.playerId) ? "" : "by rank "}was ${best.name}, ${rankGapWords(best.gap)}${markOf(best.playerId)}. ${whose} earliest was ${worst.name}, ${rankGapWords(worst.gap)}.${stealSummary}`}
        className="mt-6"
      >
        <div aria-hidden="true">
          <p className="ss-label text-ink-muted">Lasted past his rank</p>
          <div className="relative mt-8">
            <span
              className="absolute -top-6 max-w-[60%] truncate text-sm font-bold text-ink"
              style={
                best.index < columns.length / 2
                  ? { left: `${(best.index / columns.length) * 100}%` }
                  : { right: `${((columns.length - 1 - best.index) / columns.length) * 100}%` }
              }
            >
              {best.name}
            </span>
            <div className="flex gap-0.5 sm:gap-1.5">
              {columns.map(({ pick, round, gap, playerId }) => {
                const height = gap === null ? undefined : `${Math.min(1, Math.abs(gap) / scale) * 100}%`;
                return (
                  <span key={pick} className="min-w-0 flex-1">
                    <span className="flex h-28 items-end border-b border-line-strong">
                      {gap === null && <span className="block h-2 w-full border border-b-0 border-dotted border-line" />}
                      {gap !== null && gap > 0 && (
                        <span
                          className={`block w-full border border-b-0 border-ink ${isSteal(playerId) ? "bg-lamp" : "bg-wash"}`}
                          style={{ height }}
                        />
                      )}
                    </span>
                    <span className="block h-28">
                      {gap !== null && gap < 0 && (
                        <span className="block w-full border border-t-0 border-dashed border-ink" style={{ height }} />
                      )}
                    </span>
                    <span className="ss-fig block h-5 whitespace-nowrap text-center text-[11px] text-ink-muted">
                      {isNumbered(round) ? round : ""}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
          <p className="ss-label flex flex-wrap justify-between gap-x-4 text-ink-muted">
            <span>Taken before his rank</span>
            <span>Round</span>
          </p>
        </div>
      </div>
      <TableDisclosure label="value by pick">
        <table className="ss-table w-full">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Pick</th>
              <th scope="col">Player</th>
              <th scope="col" className="!text-right">
                Rank
              </th>
              <th scope="col" className="!text-right">
                Taken
              </th>
              <th scope="col">Difference</th>
            </tr>
          </thead>
          <tbody>
            {columns.map(({ pick, playerId, name, label, place, gap, note }) => (
              <tr key={pick}>
                <th scope="row" className="ss-fig font-bold">
                  {pick}
                </th>
                <td className="[overflow-wrap:anywhere]">{label ?? name}</td>
                {place !== null && gap !== null ? (
                  <>
                    <td className="ss-fig !text-right">{ordinal(place - gap)}</td>
                    <td className="ss-fig !text-right">{ordinal(place)}</td>
                    <td>
                      {`${rankGapWords(gap)}${markOf(playerId)}`}
                      {isSteal(playerId) && (
                        <>
                          {" "}
                          <span className="ss-tag ss-tag-lamp">Steal</span>
                        </>
                      )}
                    </td>
                  </>
                ) : (
                  <td colSpan={3} className="text-ink-muted">
                    {note ?? "Not measured"}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </TableDisclosure>
    </>
  );
}
