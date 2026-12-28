/**
 * The trade activity gauge (plan 9.10): the same speedometer as the overall
 * grade, with the band word as its figure, the score under it, and one line
 * naming the Low, Moderate and High cut points its sections stand for.
 */

import { activityTicks } from "@/lib/league-blueprint/heat";
import type { BlueprintActivity } from "@/lib/league-blueprint/types";
import { HeatMeter } from "./heat-meter";

export function Gauge({ activity, bands }: { activity: BlueprintActivity; bands: [number, number] }) {
  return (
    <div>
      <HeatMeter
        fraction={activity.score / 100}
        ticks={activityTicks(bands)}
        label="Recommended trade activity"
        figure={activity.band}
        unit={`${activity.score} of 100`}
        word
      />
      <p className="mt-3 text-center text-sm leading-relaxed text-ink-muted">
        {`Low is under ${bands[0]}, Moderate is ${bands[0]} to ${bands[1]}, High is over ${bands[1]}.`}
      </p>
    </div>
  );
}
