/**
 * Minimal trade card for the overview sidebar: a bare what-for-what view of a
 * trade involving the player, with no grade, verdict, or Signal Check. Sides
 * carry the numbered label the feed assigns them, and the card is headed by the
 * league's format, not the league or team names. Every asset is its own condensed tag so
 * it is obvious where one player or pick ends and the next begins; picks have a
 * dashed border and the focus player is a filled ink tag. The full graded
 * view lives on the Trades tab. Server component.
 */

import { ArrowDown } from "lucide-react";
import { formatRelative } from "@/lib/datetime";
import type { PlayerTrade } from "@/lib/player-trades";
import { PickOutcomeBlock } from "@/components/pick-outcome-block";
import { pickOutcomeKey, type TradePickOutcomes } from "@/lib/pick-outcomes";

export function MiniTrade({
  trade,
  focusSleeperId,
  nowMs,
  pickOutcomes,
}: {
  trade: PlayerTrade;
  focusSleeperId: string;
  nowMs: number;
  /** What this trade's used picks became. */
  pickOutcomes?: TradePickOutcomes;
}) {
  return (
    <article>
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-ink-subtle">
        <span className="break-words">{trade.formatDisplay ?? "Unmatched format"}</span>
        {trade.createdAtSleeper && (
          <span className="shrink-0">{formatRelative(trade.createdAtSleeper, nowMs)}</span>
        )}
      </div>

      <ul className="space-y-1.5">
        {trade.sides.map((side, idx) => (
          <li key={side.rosterId}>
            {idx > 0 && (
              <div className="my-1 flex justify-center" aria-hidden="true">
                <ArrowDown className="h-3.5 w-3.5 text-ink-subtle" />
              </div>
            )}
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-subtle">
                {side.sideLabel}
              </p>
              <ul className="flex flex-wrap gap-1">
                {side.players.length === 0 && side.picks.length === 0 && (
                  <li className="text-xs italic text-ink-subtle">nothing</li>
                )}
                {side.players.map((p) => {
                  const isFocus = p.sleeperPlayerId === focusSleeperId;
                  return (
                    <li
                      key={`p-${p.sleeperPlayerId}`}
                      className={`ss-tag whitespace-normal ${isFocus ? "ss-tag-ink" : ""}`}
                    >
                      {p.name}
                    </li>
                  );
                })}
                {side.picks.map((pick, i) => {
                  const outcome =
                    pick.originalRosterId == null
                      ? undefined
                      : pickOutcomes?.get(
                          pickOutcomeKey(pick.season, pick.round, pick.originalRosterId, side.rosterId),
                        );
                  return outcome ? (
                    <li key={`k-${i}`} className="w-full space-y-1.5">
                      <span className="ss-tag ss-tag-dashed inline-block whitespace-normal">
                        {pick.label}
                      </span>
                      <PickOutcomeBlock outcome={outcome} noLinks />
                    </li>
                  ) : (
                    <li key={`k-${i}`} className="ss-tag ss-tag-dashed whitespace-normal">
                      {pick.label}
                    </li>
                  );
                })}
              </ul>
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}
