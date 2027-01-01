import { trendWords } from "@/lib/mock-draft/market-words";
import type { ValueTrend } from "@/lib/mock-draft/types";

const LOOK = { up: "ss-up text-ink", down: "ss-down", flat: "text-ink", unknown: "text-ink-muted" } as const;

/**
 * His 30 day value change in words, with the site's own movement triangle, which is drawn
 * by CSS and is never read out. Nothing at all in a room that has no trends.
 */
export function ValueTrendLine({
  trend,
  className = "",
}: {
  trend: ValueTrend | null | undefined;
  className?: string;
}) {
  const found = trendWords(trend);
  if (!found) return null;
  return (
    <p data-trend={found.way} className={`text-sm font-semibold ${LOOK[found.way]} ${className}`}>
      {found.words}
    </p>
  );
}
