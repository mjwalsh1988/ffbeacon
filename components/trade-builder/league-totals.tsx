import {
  asSideSum,
  fmtValue,
  hasNoPrice,
  notCountedNote,
  type SideSum,
} from "./league-trade-assets";

/**
 * Both side totals and the gap between them. The gap's label says who gains, so
 * its figure can be one plain number.
 */
export function LeagueTotals({
  valueIn,
  valueOut,
}: {
  valueIn: number | SideSum;
  valueOut: number | SideSum;
}) {
  const incoming = asSideSum(valueIn);
  const outgoing = asSideSum(valueOut);
  const shown = (sum: SideSum) => (hasNoPrice(sum) ? "No market value" : fmtValue(sum.total));
  const comparable = !hasNoPrice(incoming) && !hasNoPrice(outgoing);
  const gap = incoming.total - outgoing.total;
  const note = notCountedNote(incoming, outgoing);
  const totals = [
    // Send first, as in the builder above it.
    { label: "You send", value: shown(outgoing), color: "text-violet-ink" },
    { label: "You receive", value: shown(incoming), color: "text-ink" },
    {
      label: !comparable
        ? "Value gap"
        : Math.abs(gap) < 1
          ? "Value gap, level"
          : gap > 0
            ? "Value gap, you gain"
            : "Value gap, they gain",
      value: comparable ? fmtValue(Math.abs(gap)) : "Not compared",
      color: "text-ink",
    },
  ];

  return (
    <div className="ss-section">
      <dl className="grid grid-cols-3 gap-2">
        {totals.map(({ label, value, color }) => (
          <div key={label}>
            <dt className="ss-label text-ink-subtle">{label}</dt>
            {/* Smaller on a phone so three totals fit one row at 320 px. */}
            <dd className={`ss-fig mt-0.5 text-sm font-bold sm:text-base ${color}`}>{value}</dd>
          </div>
        ))}
      </dl>
      {note && <p className="mt-2 text-xs text-ink-muted">{note}</p>}
    </div>
  );
}
