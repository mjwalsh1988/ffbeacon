import { fmtValue } from "./league-trade-assets";

/**
 * Both side totals and the gap between them. The gap's label says who gains, so
 * its figure can be one plain number.
 */
export function LeagueTotals({ valueIn, valueOut }: { valueIn: number; valueOut: number }) {
  const gap = valueIn - valueOut;
  const totals = [
    { label: "You receive", value: valueIn, color: "text-ink" },
    { label: "You send", value: valueOut, color: "text-violet-ink" },
    {
      label:
        Math.abs(gap) < 1
          ? "Value gap, level"
          : gap > 0
            ? "Value gap, you gain"
            : "Value gap, they gain",
      value: Math.abs(gap),
      color: "text-ink",
    },
  ];

  return (
    <dl className="ss-section grid grid-cols-3 gap-2">
      {totals.map(({ label, value, color }) => (
        <div key={label}>
          <dt className="ss-label text-ink-subtle">{label}</dt>
          {/* Smaller on a phone so three totals fit one row at 320 px. */}
          <dd className={`ss-fig mt-0.5 text-sm font-bold sm:text-base ${color}`}>
            {fmtValue(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
