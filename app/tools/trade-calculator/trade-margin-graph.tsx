import { capitalizeFirst } from "@/lib/signal-check/reader-sides";
import type { SideKey } from "@/lib/signal-check/types";

/**
 * Pure, presentational value-balance visual (no hooks, no "use client") so it
 * can render in the client builder AND the server-rendered share page.
 *
 * It is the two-part share bar: one 18 px outlined bar split between the sides
 * (ink for Side A, violet for Side B) with each share written as real text under
 * it. It works even when raw point totals are hidden (the default): the per-side
 * share of total value is recoverable from the margin alone. If margin = m and
 * side X wins, then X holds (1 + m) / 2 of the combined value and the other
 * side holds (1 - m) / 2. When raw totals are available we use them directly
 * for exactness.
 */
interface TradeMarginGraphProps {
  marginPct: number;
  winnerSide: SideKey | null;
  isNeutral?: boolean;
  sideALabel: string;
  sideBLabel: string;
  totalA?: number | null;
  totalB?: number | null;
  /** Which side comes first in the bar, the text under it and the summary. A
   *  side keeps its color wherever it sits. */
  order?: readonly [SideKey, SideKey];
  /** Lower-case names for the spoken summary, where the labels do not read as
   *  the subject of a sentence. */
  spokenNames?: Record<SideKey, string>;
}

const FILL: Record<SideKey, string> = { a: "bg-ink", b: "bg-violet" };

export function TradeMarginGraph({
  marginPct,
  winnerSide,
  isNeutral = false,
  sideALabel,
  sideBLabel,
  totalA = null,
  totalB = null,
  order = ["a", "b"],
  spokenNames,
}: TradeMarginGraphProps) {
  const haveTotals =
    typeof totalA === "number" && typeof totalB === "number" && totalA + totalB > 0;

  let shareA: number;
  let shareB: number;
  if (haveTotals) {
    const sum = (totalA as number) + (totalB as number);
    shareA = ((totalA as number) / sum) * 100;
    shareB = 100 - shareA;
  } else if (isNeutral || !winnerSide) {
    shareA = 50;
    shareB = 50;
  } else {
    const m = Math.min(Math.max(marginPct / 100, 0), 1);
    const winnerShare = ((1 + m) / 2) * 100;
    shareA = winnerSide === "a" ? winnerShare : 100 - winnerShare;
    shareB = 100 - shareA;
  }

  const label: Record<SideKey, string> = { a: sideALabel, b: sideBLabel };
  const share: Record<SideKey, number> = { a: shareA, b: shareB };
  const total: Record<SideKey, number | null> = { a: totalA, b: totalB };
  const inSentence = (side: SideKey) => spokenNames?.[side] ?? label[side];
  const atStart = (side: SideKey) =>
    spokenNames ? capitalizeFirst(spokenNames[side]) : label[side];

  const [first, second] = order;
  const summary = `${atStart(first)} holds about ${Math.round(share[first])} percent of the trade value and ${inSentence(second)} holds about ${Math.round(share[second])} percent. ${
    isNeutral || !winnerSide
      ? "The two sides are close to even."
      : `${atStart(winnerSide)} is favored.`
  }`;

  return (
    <div>
      <div role="img" aria-label={summary} className="ss-bar flex" style={{ height: 18 }}>
        {order.map((side) => (
          <div key={side} className={`h-full ${FILL[side]}`} style={{ width: `${share[side]}%` }} />
        ))}
      </div>
      <p className="ss-fig mt-2 flex justify-between gap-3 text-xs uppercase">
        {order.map((side) => (
          <span key={side}>
            {label[side]}{" "}
            {haveTotals ? (total[side] as number).toLocaleString() : `${Math.round(share[side])}%`}
          </span>
        ))}
      </p>
    </div>
  );
}
