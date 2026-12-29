/**
 * What an unconfirmed status does to the comparison, said above the meter.
 *
 * This week: the condition the comparison rests on, and that two rows are left
 * out of it. Every lens: how the totals in the table count that player's week.
 * Renders nothing when every compared player's status is settled
 * (lib/start-sit/week-status.ts).
 *
 * Server component.
 */

import { unconfirmedCondition, type MetricSide } from "@/lib/breakdown/metrics";
import type { LensId } from "@/lib/breakdown/types";
import { totalsNote } from "@/lib/start-sit/week-status";

export function UnconfirmedStatusNote({ sides, lens }: { sides: MetricSide[]; lens: LensId }) {
  const condition = unconfirmedCondition(sides, lens);
  // This week shows the per game figure as if active, so only the total differs.
  const figures = lens === "this-week" ? "rest of season figure counts" : undefined;
  const lines = [
    condition &&
      `${condition} Health and Opportunity do not count toward this composite while a status is not confirmed.`,
    ...sides.map((s) => totalsNote(s.player.name, s.extras.projection, figures)),
  ].filter((line): line is string => Boolean(line));
  if (lines.length === 0) return null;
  return (
    <div className="space-y-2 text-sm leading-relaxed text-ink-muted">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}
