import { gapShortText, ordinal, type RankGap } from "@/lib/ranking-boards/compare";

/**
 * The "vs FF Beacon" (or "vs community") figure on a board row: "4 higher"
 * with an up arrow, "2 lower" with a down one, "Same", or the words for a
 * player the ranking does not cover.
 *
 * Every visible word is one real text node, and only the MISSING words are
 * appended sr-only inside the same element ("4" + " spots" + " higher" + " than
 * FF Beacon, who has him 18th"). Nothing is drawn twice, so a screen reader
 * following the pointer lands on text rather than on a hidden twin. The
 * triangle is drawn by CSS (.ss-up / .ss-down), so nothing is aria-hidden.
 *
 * Deliberately not components/trend-chip.tsx: that chip describes a VALUE
 * trend over a time window, and its accessible name says so.
 */
export function RankGapChip({
  gap,
  subject,
  className = "",
}: {
  gap: RankGap;
  subject: string;
  className?: string;
}) {
  if (gap.kind !== "gap") {
    return (
      <span className={`inline-flex items-center text-sm text-ink-muted ${className}`}>
        {gapShortText(gap, subject)}
      </span>
    );
  }
  // The triangle comes from the shared .ss-up / .ss-down classes; the words
  // say the direction too, so color is never the only signal.
  const tone =
    gap.direction === "higher"
      ? "ss-up"
      : gap.direction === "lower"
        ? "ss-down"
        : "text-ink-muted";
  const theirs = ordinal(gap.theirRank);
  return (
    <span
      className={`ss-fig inline-flex items-center gap-1 text-sm font-semibold ${tone} ${className}`}
    >
      {gap.direction === "same" ? (
        <span>
          Same<span className="sr-only"> spot as {subject}, {theirs}</span>
        </span>
      ) : (
        <span>
          {gap.spots}
          <span className="sr-only"> spot{gap.spots === 1 ? "" : "s"}</span> {gap.direction}
          <span className="sr-only">
            {" "}
            than {subject}, who has him {theirs}
          </span>
        </span>
      )}
    </span>
  );
}
