/**
 * Starting lineup (plan 9.5): one row per startable slot in the league's own
 * order, from Sleeper's positional starters, an empty slot reading "Empty".
 * Under every value a thin bar drawn to the roster's top starter, so the
 * table also reads as a chart of where this lineup's value sits.
 *
 * The row header is the slot, and its accessible name is the spelled-out slot
 * only (CLAUDE.md, Lineups): the abbreviation is aria-hidden and its spelled
 * form is sr-only inside the same th, so table navigation echoes "Superflex"
 * and nothing more onto every cell of the row.
 *
 * Below body-md every piece of data stays in three columns: the slot (SF for
 * superflex, the one label too wide for a phone), the player with team,
 * position and any call note under the name, and one cell stacking value,
 * position rank and the call. The separate columns return from there up.
 */

import { PositionChip } from "@/components/position-chip";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import { CallTag, NoMarketValue } from "./call-tag";
import { fmtValue, posRank } from "./bits";
import { PlayerPhoto, TeamLine } from "./player-cell";
import { Bar, SheetSection } from "./sheet";

const TH = "px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-ink-subtle";

export function LineupTable({ view, number }: { view: BlueprintView; number: string }) {
  const starters = view.lineup.map((s) => (s.playerId ? view.players[s.playerId] : null));
  const top = starters.reduce((m, p) => Math.max(m, p?.value ?? 0), 0);
  const priced = starters.filter((p) => p && p.value !== null).length;
  return (
    <SheetSection
      id="bp-lineup"
      number={number}
      title="Starting lineup"
      helper={`This week's starters as set on Sleeper. ${priced} of ${view.lineup.length} slots hold a priced player; the bar under each value is drawn to the top starter.`}
    >
      <div
        role="region"
        aria-label="Starting lineup table, scrolls sideways on a narrow screen"
        tabIndex={0}
        className="overflow-x-auto focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">
            Starting lineup for {view.header.teamName}: slot, player, value, position rank and call
          </caption>
          <thead className="border-b border-line-soft">
            <tr>
              <th scope="col" className={`${TH} !pl-0`}>Slot</th>
              <th scope="col" className={TH}>Player</th>
              <th scope="col" className={`${TH} hidden text-right body-md:table-cell`}>Value</th>
              <th scope="col" className={`${TH} hidden text-right body-md:table-cell`}>Pos rank</th>
              <th scope="col" className={`${TH} !pr-0 text-right body-md:hidden`}>Value, rank, call</th>
              <th scope="col" className={`${TH} hidden body-md:table-cell`}>Call</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {view.lineup.map((slot, i) => {
              const p = slot.playerId ? view.players[slot.playerId] : null;
              const call = p ? view.calls[p.id] : undefined;
              const rank = p ? posRank(p) : null;
              const fraction = p?.value != null && top > 0 ? p.value / top : 0;
              return (
                <tr key={`${slot.slot}-${i}`}>
                  <th scope="row" className="w-9 py-3 pr-1 text-left align-middle body-md:w-14 body-md:pr-3">
                    <span aria-hidden="true" className="font-mono text-xs font-bold text-ink-subtle">
                      <span className="body-md:hidden">{slot.slotLabel === "SUPERFLEX" ? "SF" : slot.slotLabel}</span>
                      <span className="hidden body-md:inline">{slot.slotLabel}</span>
                    </span>
                    <span className="sr-only">{slot.slotDescription}</span>
                  </th>
                  <td className="min-w-0 px-2 py-3 align-middle body-md:px-3">
                    {p ? (
                      <div className="flex items-start gap-3">
                        <PlayerPhoto p={p} />
                        <div className="min-w-0">
                        <p className="break-words text-base font-semibold leading-snug text-ink">{p.name}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-subtle">
                          <PositionChip position={p.position} className="!border-line" />
                          <TeamLine p={p} />
                        </p>
                        {call?.note && <p className="mt-1 text-xs leading-relaxed text-ink-muted body-md:hidden">{call.note}</p>}
                        </div>
                      </div>
                    ) : (
                      <span className="text-ink-subtle">Empty</span>
                    )}
                  </td>
                  <td className="hidden w-40 px-3 py-3 text-right align-middle body-md:table-cell">
                    {p ? (
                      p.value === null ? (
                        <NoMarketValue />
                      ) : (
                        <>
                          <span className="block whitespace-nowrap font-mono text-base font-extrabold tabular-nums text-ink">
                            {fmtValue(p.value)}
                            <span className="sr-only"> value</span>
                          </span>
                          <Bar fraction={fraction} className="mt-1.5" />
                        </>
                      )
                    ) : (
                      <span className="text-ink-subtle">None</span>
                    )}
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-3 text-right align-middle font-mono text-xs tabular-nums text-ink-muted body-md:table-cell">
                    {rank ?? "None"}
                  </td>
                  <td className="w-24 py-3 pl-1 body-sm:w-40 text-right align-middle body-md:hidden">
                    {p ? (
                      p.value === null ? (
                        <NoMarketValue />
                      ) : (
                        <>
                          <span className="block whitespace-nowrap font-mono text-sm font-extrabold tabular-nums text-ink">
                            {fmtValue(p.value)}
                            <span className="sr-only"> value</span>
                          </span>
                          <Bar fraction={fraction} className="mt-1" />
                          <span className="mt-1 block whitespace-nowrap font-mono text-xs tabular-nums text-ink-subtle">
                            <span className="sr-only">position rank </span>
                            {rank ?? "unranked"}
                          </span>
                        </>
                      )
                    ) : (
                      <span className="font-mono text-xs text-ink-subtle">None</span>
                    )}
                    {call ? (
                      <span className="mt-1 block">
                        <CallTag call={call} />
                      </span>
                    ) : (
                      p && <span className="mt-1 block text-xs font-medium text-ink-subtle">No call</span>
                    )}
                  </td>
                  <td className="hidden px-3 py-3 align-middle body-md:table-cell">
                    {call ? (
                      <CallTag call={call} />
                    ) : p ? (
                      <span className="text-xs font-medium text-ink-subtle">No call</span>
                    ) : null}
                    {call?.note && <p className="mt-1 max-w-[16rem] text-xs leading-relaxed text-ink-muted">{call.note}</p>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </SheetSection>
  );
}
