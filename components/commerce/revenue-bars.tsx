/**
 * Twelve weeks of revenue. The bars are decoration on a named image; the table in
 * the disclosure under them is the data, because a week label at this size is not
 * readable by anyone. The best week is a solid ink bar and the rest are a lighter ink, flat fills, and the words name the best week too.
 */

import { formatEasternDate } from "@/lib/datetime";
import { formatMoney } from "@/lib/commerce/constants";
import type { WeekBucket } from "@/lib/commerce/figures";

const WIDTH = 240;
const HEIGHT = 64;

/** Noon UTC, so the Eastern date prints the calendar day it names. */
function weekLabel(weekStart: string): string {
  return formatEasternDate(`${weekStart}T12:00:00Z`);
}

export function RevenueBars({ weeks }: { weeks: WeekBucket[] }) {
  const total = weeks.reduce((sum, w) => sum + w.revenueCents, 0);
  const best = weeks.reduce((top, w) => (w.revenueCents > top.revenueCents ? w : top), weeks[0]);
  const peak = Math.max(1, best.revenueCents);
  const gap = 4;
  const barWidth = (WIDTH - gap * (weeks.length - 1)) / weeks.length;
  const summary =
    total > 0
      ? `Revenue over twelve weeks: ${formatMoney(total)}. Best week started ${weekLabel(best.weekStart)} at ${formatMoney(best.revenueCents)}.`
      : "No revenue in the last twelve weeks.";

  return (
    <div>
      <svg
        role="img"
        aria-label={summary}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-16 w-full"
        preserveAspectRatio="none"
      >
        <line x1="0" y1={HEIGHT - 0.5} x2={WIDTH} y2={HEIGHT - 0.5} stroke="currentColor" className="text-line" />
        {weeks.map((week, i) => {
          const height = week.revenueCents > 0 ? Math.max(2, (week.revenueCents / peak) * (HEIGHT - 4)) : 0;
          return (
            <rect
              key={week.weekStart}
              x={i * (barWidth + gap)}
              y={HEIGHT - 1 - height}
              width={barWidth}
              height={height}
              className={week === best && total > 0 ? "fill-ink" : "fill-ink-subtle"}
            />
          );
        })}
      </svg>
      <details className="mt-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink-muted hover:text-ink">
          Revenue by week
        </summary>
        <table className="ss-table mt-1">
          <caption className="sr-only">Orders, revenue and refunds by week, Monday to Sunday Eastern</caption>
          <thead>
            <tr>
              <th scope="col" className="font-semibold">
                Week of
              </th>
              <th scope="col" className="text-right font-semibold">
                Orders
              </th>
              <th scope="col" className="text-right font-semibold">
                Revenue
              </th>
              <th scope="col" className="text-right font-semibold">
                Refunded
              </th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.weekStart}>
                <th scope="row" className="text-sm font-normal text-ink">
                  {weekLabel(week.weekStart)}
                </th>
                <td className="ss-fig text-right text-sm text-ink">{week.orders}</td>
                <td className="ss-fig text-right text-sm text-ink">
                  {formatMoney(week.revenueCents)}
                </td>
                <td className="ss-fig text-right text-sm text-ink-muted">
                  {formatMoney(week.refundedCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
