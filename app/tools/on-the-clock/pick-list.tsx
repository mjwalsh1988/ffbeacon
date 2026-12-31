"use client";

/**
 * Chronological pick list: a full a11y peer of the visual board, rendered as a
 * semantic <table> in pick order. Unmapped picks still render from cached name
 * fields (no value chip).
 *
 * Carries a "Value vs ADP" column: the same good-value / reach signal as the
 * board icons, but written out in plain English ("Great value: taken 14 picks
 * after ADP", "Reach: taken 11 picks before ADP", "Near ADP") with the raw ADP
 * beneath it so the WHY is readable per pick.
 *
 * The leading pick/round number column is kept as narrow as possible
 * (whitespace-nowrap, shrink-to-fit) so the player name sits right next to it
 * instead of being pushed far across the row.
 */

import type { ShapedDraftCache, ShapedPick } from "@/lib/on-the-clock/types";
import {
  classifyPickValue,
  describePickValue,
  adpNaming,
  pickValueDelta,
} from "@/lib/on-the-clock/adp";
import { isMyPick } from "@/lib/on-the-clock/my-pick";
import { positionColorKey, POSITION_ROW } from "@/lib/on-the-clock/position-colors";
import { isDefender } from "@/lib/site";
import { EmptyCard } from "./states";

function fullName(pick: ShapedPick): string {
  const name = `${pick.firstName ?? ""} ${pick.lastName ?? ""}`.trim();
  return name || "Unknown player";
}

export function PickList({
  picks,
  users,
  draft,
  teamNameByRosterId,
  connectedUserId,
  connectedUserRosterId,
  connectedUserSlot,
  adpBySleeperId = {},
  adpThreshold = 6,
  adpKey = null,
}: {
  picks: ShapedPick[];
  users: ShapedDraftCache["users"];
  draft: ShapedDraftCache["draft"];
  /** roster_id -> owner username (Sleeper display_name). */
  teamNameByRosterId: Record<number, string>;
  connectedUserId: string;
  /** The reader's roster, owned or co-owned. null when undetected. */
  connectedUserRosterId: number | null;
  connectedUserSlot: number;
  /** Sleeper player id -> ADP, for the value-vs-ADP column. */
  adpBySleeperId?: Record<string, number>;
  /** Neutral band (picks) before a pick is called good value / reach. */
  adpThreshold?: number;
  /** The ADP market the board used, which decides what the column is called. */
  adpKey?: string | null;
}) {
  const adpName = adpNaming(adpKey);
  if (picks.length === 0) {
    return (
      <EmptyCard
        title="No picks yet."
        body="Picks appear here as the draft happens."
      />
    );
  }

  const teams = draft.settings.teams ?? 0;
  const ordered = [...picks].sort((a, b) => a.pickNo - b.pickNo);
  // Owner username of the roster that actually holds the pick (the NEW owner for a
  // traded pick, since rosterId/pickedBy reflect the team that drafted). Resolve by
  // roster first (authoritative), then the picking user, then a seat fallback.
  const teamName = (pick: ShapedPick) =>
    (pick.rosterId != null ? teamNameByRosterId[pick.rosterId] : undefined) ??
    users.find((u) => u.userId === pick.pickedBy)?.displayName ??
    (pick.draftSlot ? `Team ${pick.draftSlot}` : "Unknown team");

  return (
    <div className="ss-scroll overflow-x-auto">
      {/* On mobile the table keeps its natural width (min 100%) and the wrapper
          scrolls horizontally, so columns stay readable instead of squishing.
          On desktop it fills the container as before. */}
      <table className="ss-table w-max min-w-full sm:w-full">
        <caption className="sr-only">All draft picks in order.</caption>
        <thead>
          <tr>
            <th scope="col" className="w-px whitespace-nowrap">
              Pick
            </th>
            <th scope="col">
              Player
            </th>
            <th scope="col">
              Team
            </th>
            <th scope="col">
              {adpName.rookie ? (
                <>
                  <span aria-hidden="true">Value vs rookie rank</span>
                  <span className="sr-only">Value vs {adpName.full}</span>
                </>
              ) : (
                "Value vs ADP"
              )}
            </th>
          </tr>
        </thead>
        <tbody>
          {ordered.map((p) => {
            const pickInRound = teams ? ((p.pickNo - 1) % teams) + 1 : p.pickNo;
            const yours = isMyPick(p, connectedUserRosterId, connectedUserId, connectedUserSlot);
            const defender = isDefender(p.position);
            const adp =
              !p.isKeeper && p.sleeperPlayerId && !defender
                ? (adpBySleeperId[p.sleeperPlayerId] ?? null)
                : null;
            const delta = pickValueDelta(p.pickNo, adp);
            const verdict = classifyPickValue(delta, adpThreshold);
            const verdictText = p.isKeeper
              ? "Keeper"
              : defender
                ? "Defensive pick, not graded"
                : adp === null
                ? describePickValue(null, null, adpKey)
                : describePickValue(delta, verdict, adpKey);
            const verdictClass =
              verdict === "value"
                ? "font-medium text-ink"
                : verdict === "reach"
                  ? "font-medium text-ink"
                  : "text-ink-muted";
            // Rows are flat; the position shows in the text beside the name.
            const posKey = positionColorKey(p.position);
            const rowTint = posKey ? POSITION_ROW[posKey] : "";
            return (
              <tr key={p.pickNo}>
                <th
                  scope="row"
                  className={`w-px whitespace-nowrap align-middle font-normal ${rowTint}`}
                >
                  <span className="ss-fig text-base font-bold text-ink">
                    {p.pickNo}
                  </span>
                  <span className="ss-fig ml-1.5 text-xs text-ink-subtle">
                    R{p.round}.{pickInRound}
                  </span>
                </th>
                <td className={rowTint}>
                  <span className="font-semibold text-ink">{fullName(p)}</span>
                  <span className="ml-2 text-sm text-ink-muted">
                    {p.position ?? ""}
                    {p.team ? `, ${p.team}` : ""}
                  </span>
                  {!p.playerId && (
                    <span className="ml-2 text-xs text-ink-subtle">(not in our database)</span>
                  )}
                </td>
                <td className={`text-ink-muted ${rowTint}`}>
                  {teamName(p)}
                  {yours && (
                    <span className="ml-1 text-sm font-bold text-violet-ink">(You)</span>
                  )}
                  {p.isKeeper && (
                    <span className="ss-tag ml-1">
                      Keeper
                    </span>
                  )}
                </td>
                <td className={`text-sm ${rowTint}`}>
                  <span className={`block ${verdictClass}`}>{verdictText}</span>
                  {adp !== null && (
                    <span className="ss-fig block text-xs text-ink-subtle">
                      {adpName.short} {adp.toFixed(1)}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
