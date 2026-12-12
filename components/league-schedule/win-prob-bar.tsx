/**
 * Win probability, drawn so the split is readable at a glance.
 *
 * The numbers are the headline: two large percentages, one at each end, each
 * above its own team name. The leading side carries a "Favored" tag, so the
 * answer does not depend on color. Below them a flat two-part bar (ink for the
 * home side, violet for the away side) is split by a hard edge, with a dashed
 * line at 50 as a fixed reference.
 *
 * ACCESSIBILITY. Each percentage is ONE real text node, with the team named in
 * an sr-only clause inside the same element, so a reader pointing at the number
 * hears the number. Only the bar is aria-hidden, because it is a picture of the
 * two numbers already read.
 *
 * Presentational. No state, no fetching, safe in a server component.
 */

/** Neither side is called the favorite inside this band. */
const EVEN_BAND = 0.02;

export function WinProbBar({
  homeName,
  awayName,
  homeProb,
  size = "full",
}: {
  homeName: string;
  awayName: string;
  /** Probability the home side wins, 0 to 1. */
  homeProb: number;
  /**
   * "full" for the matchup page, where there is room for the tall treatment.
   * "compact" for a list of matchups, which keeps every signal and less padding.
   */
  size?: "full" | "compact";
}) {
  const awayProb = 1 - homeProb;
  const homePct = Math.round(homeProb * 100);
  // Derived from the same rounding, so the two always total 100 on screen.
  const awayPct = 100 - homePct;

  const even = Math.abs(homeProb - 0.5) < EVEN_BAND;
  const homeFavored = !even && homeProb > 0.5;
  const awayFavored = !even && awayProb > 0.5;

  // The hero on the matchup page, a secondary figure on a board row
  // (docs/completed/team-blueprint/team-blueprint-plan.md section 10).
  const numberSize =
    size === "full" ? "text-4xl font-bold leading-none sm:text-5xl" : "text-2xl font-bold";
  const trackHeight = size === "full" ? "h-5" : "h-4";

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <EndLabel
          name={homeName}
          pct={homePct}
          favored={homeFavored}
          tone="home"
          numberSize={numberSize}
          align="start"
        />
        <EndLabel
          name={awayName}
          pct={awayPct}
          favored={awayFavored}
          tone="away"
          numberSize={numberSize}
          align="end"
        />
      </div>

      <div aria-hidden="true" className="relative mt-2">
        <span className={`ss-bar flex ${trackHeight} w-full overflow-hidden`}>
          <span className="h-full bg-ink" style={{ width: `${Math.max(2, homePct)}%` }} />
          {/* The remainder rather than a second width, so the two fills always
              total the track even when the first is clamped to stay visible. */}
          <span className="h-full flex-1 bg-violet" />
        </span>

        {/* Even, marked. A split reads far more precisely against a fixed
            reference than on its own. */}
        <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 border-l-2 border-dashed border-ground" />
      </div>

      <p className="mt-1.5 text-[11px] text-ink-subtle">
        {even ? "Close to even. " : ""}
        <span aria-hidden="true">Dashed line marks an even matchup.</span>
      </p>
    </div>
  );
}

/**
 * One end of the bar: the percentage, the team, and whether it is winning.
 *
 * The number is the largest thing in the component on purpose. It is what the
 * reader came for, and it is the part that does not need decoding.
 */
function EndLabel({
  name,
  pct,
  favored,
  tone,
  numberSize,
  align,
}: {
  name: string;
  pct: number;
  favored: boolean;
  tone: "home" | "away";
  numberSize: string;
  align: "start" | "end";
}) {
  const color = tone === "home" ? "text-ink" : "text-violet-ink";

  return (
    <div className={`min-w-0 flex-1 ${align === "end" ? "text-right" : "text-left"}`}>
      <div
        className={`flex items-center gap-2 ${
          align === "end" ? "justify-end" : "justify-start"
        }`}
      >
        <span className={`font-mono tabular-nums ${numberSize} ${color}`}>
          {pct}
          <span className="text-base">%</span>
          <span className="sr-only"> win chance,</span>
        </span>
        {favored && <span className="ss-tag">Favored</span>}
      </div>
      <p className="mt-0.5 truncate text-xs font-medium text-ink-muted">{name}</p>
    </div>
  );
}
