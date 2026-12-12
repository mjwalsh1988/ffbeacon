/**
 * The trade activity gauge (plan 9.10). The score is drawn as a plain
 * bar (aria-hidden): the band word and the score beside it are the figure, as real text drawn once,
 * with one line naming the Low, Moderate and High cut points.
 */

import type { BlueprintActivity } from "@/lib/league-blueprint/types";
import { HERO_LABEL, HERO_SUB } from "./bits";

export function Gauge({ activity, bands }: { activity: BlueprintActivity; bands: [number, number] }) {
  const pct = Math.max(0, Math.min(100, activity.score));
  return (
    <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
      <div className="min-w-0 pb-1">
        <p className={HERO_LABEL}>Recommended trade activity</p>
        <p className="ss-display mt-1 text-5xl sm:text-6xl">{activity.band}</p>
        <p className={`mt-1 ${HERO_SUB}`}>{activity.score} of 100</p>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          {`Low is under ${bands[0]}, Moderate is ${bands[0]} to ${bands[1]}, High is over ${bands[1]}.`}
        </p>
      </div>
      <div className="ss-bar w-full max-w-xs" aria-hidden="true">
        <div className="ss-bar-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
