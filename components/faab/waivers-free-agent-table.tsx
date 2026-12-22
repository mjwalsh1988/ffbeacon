"use client";

import { useId } from "react";
import { injuryWords } from "@/lib/injury-reserve";
import { AlsoFreeAnswer, type AlsoFreeState } from "./also-free-answer";
import type { FaabPlayer } from "./player-combobox";

export const WAIVER_TABLE_ROWS = 10;

const COLUMNS = ["Player", "Position and team", "Rank", "Bid", "Also free in"];

// On a phone each row stacks into a block. The "!" beats .ss-table's cell rules.
const CELL = "align-top max-sm:block max-sm:!border-0 max-sm:!py-1 max-sm:!pr-0";

/**
 * The first ten free agents the FAAB action returns, in its order (CK-T420).
 * A bid is priced only when asked for: each one is a full evaluation.
 *
 * The roles repeat what the elements already say because the phone layout sets
 * display: block, which drops table semantics in some browsers.
 */
export function WaiversFreeAgentTable({
  players,
  headlines,
  failedId,
  alsoFree,
  pricing,
  onPrice,
  shownBidId,
  week = null,
}: {
  players: FaabPlayer[];
  /** The week the list was built for, used in the status words. */
  week?: number | null;
  /** The report's headline for each player priced so far, by Sleeper id. */
  headlines: Readonly<Record<string, string>>;
  /** The player whose last pricing failed. */
  failedId: string | null;
  alsoFree: Readonly<Record<string, AlsoFreeState>>;
  pricing: boolean;
  onPrice: (player: FaabPlayer) => void;
  /**
   * The player whose full bid is on screen above the table, or null for none.
   * Left out, every priced row points up to it.
   */
  shownBidId?: string | null;
}) {
  const headingId = `${useId()}-free-agents`;
  const rows = players.slice(0, WAIVER_TABLE_ROWS);
  if (rows.length === 0) return null;

  return (
    <section aria-labelledby={headingId} className="border-t border-line pt-6">
      <h3 id={headingId} className="ss-display text-[28px] text-ink">
        Top free agents
      </h3>
      <table role="table" className="ss-table mt-3 max-sm:block">
        <caption className="sr-only">
          The first {rows.length} free agents in this league, in board rank order.
        </caption>
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- stated so the stacked phone layout keeps its table semantics */}
        <thead role="rowgroup" className="max-sm:sr-only">
          <tr role="row">
            {COLUMNS.map((column) => (
              <th key={column} role="columnheader" scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        {/* eslint-disable-next-line jsx-a11y/no-redundant-roles -- stated so the stacked phone layout keeps its table semantics */}
        <tbody role="rowgroup" className="max-sm:block">
          {rows.map((p) => {
            const id = p.sleeper_id;
            const headline = id ? headlines[id] : undefined;
            const state = id ? alsoFree[id] : undefined;
            // A reserve player in the list has a projection for the week.
            const injury = injuryWords(p.injury_status, week ?? 0, week !== null);
            // One per column after the player, in COLUMNS order.
            const cells = [
              {
                tone: "text-ink-muted",
                content: `${p.position}, ${p.team ?? "no team"}`,
              },
              {
                tone: "ss-fig text-ink-muted",
                content: (
                  <>
                    {p.unranked ? (
                      "Not ranked"
                    ) : (
                      <>
                        <span className="sm:hidden">Rank </span>
                        {p.overall_rank}
                      </>
                    )}
                  </>
                ),
              },
              {
                tone: "",
                content: (
                  <>
                    {id ? (
                      // aria-disabled, so the button keeps focus while it prices.
                      <button
                        type="button"
                        aria-disabled={pricing}
                        onClick={() => onPrice(p)}
                        className="ss-btn ss-btn-sm min-h-11"
                      >
                        Price a bid for {p.name}
                      </button>
                    ) : (
                      <span className="text-ink-muted">No Sleeper match, so no bid</span>
                    )}
                    {headline && <p className="mt-2 text-ink">{headline}</p>}
                    {headline && (shownBidId === undefined || shownBidId === id) && (
                      <p className="mt-1 text-ink-muted">The full bid is above this table.</p>
                    )}
                    {id && failedId === id && (
                      <p className="mt-2 text-signal-danger">
                        Not priced. The reason is above this table.
                      </p>
                    )}
                  </>
                ),
              },
              {
                tone: "text-ink-muted",
                content: state ? (
                  <AlsoFreeAnswer state={state} playerName={p.name} />
                ) : id ? (
                  "Price a bid to check your other leagues"
                ) : (
                  "Not checked"
                ),
              },
            ];
            return (
              <tr
                key={p.slug}
                role="row"
                className="max-sm:block max-sm:border-b max-sm:border-line-soft max-sm:py-3"
              >
                <th role="rowheader" scope="row" className={`${CELL} font-bold text-ink`}>
                  {p.name}
                  {injury && (
                    <span className="block text-sm font-normal text-ink-muted">{injury}</span>
                  )}
                </th>
                {cells.map((cell, column) => (
                  // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role -- stated so the stacked phone layout keeps its table semantics
                  <td key={COLUMNS[column + 1]} role="cell" className={`${CELL} ${cell.tone}`}>
                    {cell.content}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
