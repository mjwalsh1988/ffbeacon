import { useId } from "react";
import { ordinal } from "@/lib/league-team-status";
import { positionStrengths, type PositionStrength } from "@/lib/mock-draft/position-strength";
import type { LineupSlots, RoomPick, Seat } from "@/lib/mock-draft/types";
import { positionNounMap } from "@/lib/site";
import { TableDisclosure } from "../visuals/table-disclosure";
import { seatName } from "./seat-name";

/**
 * Each position as one bar for each team, weakest to strongest, with one team picked out
 * (design spec 3, P21). By market value, never by points.
 */

export interface StrengthsProps {
  seats: readonly Seat[];
  picks: readonly RoomPick[];
  lineup: LineupSlots;
  mySeat: number | null;
  /** The team picked out: the reader's, or the winner for a watcher. Null for none. */
  focusSeat: number | null;
  /** The value source's display name. Null when none was stored. */
  sourceName: string | null;
}

const NOUNS = positionNounMap(["QB", "RB", "WR", "TE"] as const, { form: "plural", heading: true });
const NO_VALUE = "No market value";
const words = (value: number) => Math.round(value).toLocaleString("en-US");

export function Strengths({ seats, picks, lineup, mySeat, focusSeat, sourceName }: StrengthsProps) {
  const id = useId();
  const bySeat = new Map(seats.map((seat) => [seat.seat, seat]));
  const name = (seatNo: number) => seatName(bySeat.get(seatNo), seatNo);
  const rows = positionStrengths(picks, lineup, seats.length);
  const unpriced = rows.reduce((sum, row) => sum + row.unpriced, 0);
  const focus = focusSeat === null ? null : focusSeat === mySeat ? "Your team" : name(focusSeat);
  const standing = (row: PositionStrength, seatNo: number) => row.teams.find((team) => team.seat === seatNo);

  const summary = (row: PositionStrength) => {
    const top = row.teams[row.teams.length - 1];
    const mine = focusSeat === null ? undefined : standing(row, focusSeat);
    const strongest =
      !top || top.value === null ? "No priced players." : `${name(top.seat)} is strongest with ${words(top.value)}.`;
    if (!focus || !mine) return strongest;
    if (mine.value === null) return `${focus} has no priced player here. ${strongest}`;
    const tied = row.teams.filter((team) => team.rank === mine.rank).length > 1;
    if (mine.rank === 1) return `${focus} is ${tied ? "tied for " : ""}strongest with ${words(mine.value)}.`;
    return `${focus} is ${tied ? "tied for " : ""}${ordinal(mine.rank!)} of ${seats.length} with ${words(mine.value)}. ${strongest}`;
  };

  return (
    <section aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="ss-display text-[32px] text-ink sm:text-[40px]">
        Strength by position
      </h2>
      <p className="mt-2 max-w-3xl text-sm text-ink-muted">
        {`By ${sourceName ?? "market"} value, not by points. Each team counts its best players at a position, as many as the lineup starts there plus two.`}
        {unpriced > 0 &&
          ` ${unpriced} ${unpriced === 1 ? "player with no market value is" : "players with no market value are"} left out.`}
      </p>
      <div className="mt-4 grid gap-x-10 gap-y-6 md:grid-cols-2">
        {rows.map((row) => {
          const most = row.teams[row.teams.length - 1]?.value ?? 0;
          return (
            <div key={row.position} className="min-w-0 border-t border-line pt-3">
              <h3 className="ss-display text-2xl text-ink">{NOUNS[row.position]}</h3>
              <p className="mt-1 break-words text-sm text-ink">{summary(row)}</p>
              <div
                role="img"
                // The sentence above has the figures, so the name does not say them again.
                aria-label={
                  `${NOUNS[row.position]}: one bar for each of the ${seats.length} teams, from weakest to strongest.` +
                  (focus ? ` The bar for ${focus === "Your team" ? "your team" : focus} is marked.` : "")
                }
                className="mt-3"
              >
                <div aria-hidden="true" className="flex h-20 items-end gap-1 border-b border-line-strong">
                  {row.teams.map((team) => (
                    <span
                      key={team.seat}
                      className={`block min-w-0 flex-1 ${
                        team.value === null
                          ? "h-2 border border-b-0 border-dotted border-line"
                          : team.seat === focusSeat
                            ? "border border-b-0 border-ink bg-lamp"
                            : "border border-b-0 border-line bg-wash"
                      }`}
                      style={
                        team.value === null || most <= 0
                          ? undefined
                          : { height: `${Math.max(4, (team.value / most) * 100)}%` }
                      }
                    />
                  ))}
                </div>
                <div aria-hidden="true" className="ss-label mt-1 flex justify-between text-ink-muted">
                  <span>Weakest</span>
                  <span>Strongest</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <TableDisclosure label="strength by position">
        {/* A position to a row of its own on a phone would hide the comparison, so it scrolls. */}
        <div
          tabIndex={0}
          role="region"
          aria-label="Value and place by team, scrolls sideways"
          className="ss-scroll overflow-x-auto focus-visible:outline focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-focus"
        >
          <table className="ss-table w-full">
            <caption className="sr-only">Value and place at each position, by team</caption>
            <thead>
              <tr>
                <th scope="col">Team</th>
                {rows.map((row) => (
                  <th key={row.position} scope="col" className="!text-right">
                    {NOUNS[row.position]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...seats]
                .sort((a, b) => Number(b.seat === mySeat) - Number(a.seat === mySeat) || a.seat - b.seat)
                .map((seat) => (
                  <tr key={seat.seat} className={seat.seat === mySeat ? "ss-row-mine" : undefined}>
                    <th scope="row" className="font-bold [overflow-wrap:anywhere]">
                      {`${name(seat.seat)}${seat.seat === mySeat ? " (You)" : ""}`}
                    </th>
                    {rows.map((row) => {
                      const team = standing(row, seat.seat);
                      return team?.value == null ? (
                        <td key={row.position} className="!text-right text-ink-muted">
                          {NO_VALUE}
                        </td>
                      ) : (
                        <td key={row.position} className="ss-fig !text-right">
                          {`${words(team.value)}, ${ordinal(team.rank!)}`}
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </TableDisclosure>
    </section>
  );
}
