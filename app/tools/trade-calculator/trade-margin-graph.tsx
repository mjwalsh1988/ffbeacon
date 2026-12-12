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
}

export function TradeMarginGraph({
  marginPct,
  winnerSide,
  isNeutral = false,
  sideALabel,
  sideBLabel,
  totalA = null,
  totalB = null,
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

  const rA = Math.round(shareA);
  const rB = Math.round(shareB);

  const summary =
    isNeutral || !winnerSide
      ? `${sideALabel} holds about ${rA} percent of the trade value and ${sideBLabel} holds about ${rB} percent. The two sides are close to even.`
      : `${sideALabel} holds about ${rA} percent of the trade value and ${sideBLabel} holds about ${rB} percent. ${
          winnerSide === "a" ? sideALabel : sideBLabel
        } is favored.`;

  return (
    <div>
      <div role="img" aria-label={summary} className="ss-bar flex" style={{ height: 18 }}>
        <div className="h-full bg-ink" style={{ width: `${shareA}%` }} />
        <div className="h-full bg-violet" style={{ width: `${shareB}%` }} />
      </div>
      <p className="ss-fig mt-1.5 flex justify-between gap-3 text-xs uppercase">
        <span>
          {sideALabel} {haveTotals ? (totalA as number).toLocaleString() : `${rA}%`}
        </span>
        <span>
          {sideBLabel} {haveTotals ? (totalB as number).toLocaleString() : `${rB}%`}
        </span>
      </p>
    </div>
  );
}
