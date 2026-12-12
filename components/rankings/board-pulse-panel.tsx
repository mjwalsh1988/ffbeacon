/**
 * The state of the board in four figures, above the table.
 *
 * A 500-row table answers "where does this player rank" and nothing else. A
 * reader arriving cold cannot see whether the market moved over the last
 * month, which way, or where the board's one real cliff is, and all three are
 * in the rows already. This strip says them.
 *
 * The window is 30 days because that is what the table's movement columns
 * are. A week above a month would be two periods on one screen with nothing
 * saying they differ.
 *
 * Every figure is derived, not fetched: `lib/rankings/insights.ts boardPulse`
 * reads the same rows the table renders. Nothing here can disagree with the
 * table, because it is the table's own data counted up.
 *
 * Presentational server component. A ruled section: a 3 px rule, then the
 * counts as a `<dl>` with the figures set in the display face, so a screen
 * reader gets term and definition rather than four loose numbers, and each
 * figure's unit is in its own text rather than implied by a neighboring label.
 */

import Link from "next/link";
import type { BoardPulse } from "@/lib/rankings/insights";

function Tile({
  label,
  children,
  detail,
}: {
  label: string;
  children: React.ReactNode;
  detail?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="ss-label text-ink-muted">{label}</dt>
      <dd className="mt-1 text-base font-semibold leading-snug text-ink">
        {children}
        {detail && (
          <span className="mt-0.5 block text-sm font-normal leading-snug text-ink-muted">
            {detail}
          </span>
        )}
      </dd>
    </div>
  );
}

export function BoardPulsePanel({ pulse }: { pulse: BoardPulse }) {
  // With no readable window there is nothing honest to put here. An empty
  // strip of zeroes would read as "nothing moved", which is a claim about the
  // market rather than about our history.
  if (pulse.withWindow === 0 && !pulse.cliff) return null;

  return (
    <dl className="ss-rule-section mb-6 grid grid-cols-2 gap-x-6 gap-y-5 pt-3 lg:grid-cols-4">
      {pulse.withWindow > 0 && (
        <>
          <Tile
            label="Gained value, 30d"
            detail={`of ${pulse.withWindow.toLocaleString("en-US")} with a full 30 days`}
          >
            <span className="ss-display inline-flex items-baseline gap-2 text-[56px]">
              <span className="ss-up">
                {pulse.rising.toLocaleString("en-US")}
              </span>
              <span className="sr-only">players</span>
            </span>
          </Tile>
          <Tile
            label="Lost value, 30d"
            detail={`${pulse.holding.toLocaleString("en-US")} held roughly steady`}
          >
            <span className="ss-display inline-flex items-baseline gap-2 text-[56px] text-flare-ink">
              <span className="ss-down">
                {pulse.falling.toLocaleString("en-US")}
              </span>
              <span className="sr-only">players</span>
            </span>
          </Tile>
        </>
      )}

      {pulse.biggestRiser ? (
        <Tile
          label="Biggest climber, 30d"
          detail={`${pulse.biggestRiser.position}${pulse.biggestRiser.team ? `, ${pulse.biggestRiser.team}` : ""}`}
        >
          <Link
            href={`/players/${pulse.biggestRiser.slug}`}
            className="ss-link"
          >
            {pulse.biggestRiser.name}
          </Link>{" "}
          <span className="ss-mark ss-fig text-sm">
            +{pulse.biggestRiser.pct.toFixed(1)}%
          </span>
        </Tile>
      ) : (
        pulse.withWindow > 0 && (
          <Tile
            label="Biggest climber, 30d"
            detail="No player gained value over the last 30 days"
          >
            <span className="text-ink-muted">None</span>
          </Tile>
        )
      )}

      {pulse.cliff && (
        <Tile
          label="Steepest cliff"
          detail={`Tier ${pulse.cliff.tier} down to tier ${pulse.cliff.tier + 1}`}
        >
          <span className="inline-flex items-baseline gap-2">
            <span>{pulse.cliff.position}</span>
            <span className="ss-fig text-sm text-ink-muted">
              -{Math.round(pulse.cliff.drop).toLocaleString("en-US")}
            </span>
          </span>
        </Tile>
      )}
    </dl>
  );
}
