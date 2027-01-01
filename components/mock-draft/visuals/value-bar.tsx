import { NO_MARKET_VALUE } from "@/lib/mock-draft/stat-words";

/**
 * A player's FF Beacon value over a bar as long as it is beside the best player left. The
 * figure is the text. With no value there is no bar.
 */
export function ValueBar({
  value,
  top,
  className = "",
  label,
}: {
  value: number | null;
  /** The highest value among the players left. */
  top: number;
  className?: string;
  /** Says what the figure is, where no column heading does. */
  label?: string;
}) {
  if (value === null) return <span className={`text-xs text-ink-muted ${className}`}>{NO_MARKET_VALUE}</span>;
  const share = top > 0 ? Math.min(1, value / top) : 0;
  return (
    <span className={`inline-block w-24 ${className}`}>
      <span className="ss-fig block text-sm font-bold text-ink">
        {Math.round(value).toLocaleString("en-US")}
      </span>
      {label && <span className="block text-xs text-ink-muted">{label}</span>}
      <span aria-hidden="true" className="mt-1 block h-1.5 w-full border-b border-line-soft">
        <span
          className="block h-full origin-left bg-violet-ink duration-200 motion-safe:transition-transform"
          style={{ transform: `scaleX(${share.toFixed(3)})` }}
        />
      </span>
    </span>
  );
}
