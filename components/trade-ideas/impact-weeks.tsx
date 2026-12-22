import { lineupChangeLabel, roundsToZero } from "@/lib/trade-finder/points-label";
import type { WeekImpact } from "@/lib/trade-impact/types";

/**
 * What the trade does to each remaining week, before and after.
 *
 * THE CHART HAD TO SAY WHAT IT WAS DRAWING
 *   The first version was a row of bars over a hairline with a week number under
 *   each one, and nothing anywhere on it named the quantity, the direction, or
 *   the scale. A reader could see that week 11 was taller than week 12 and had
 *   no way to learn what "taller" meant. It now carries a title, a one line
 *   explanation, a color key in words, a labeled zero line with "Better" above
 *   it and "Worse" below, the tallest bar's value called out so the scale is
 *   fixed to something, and the change printed on every bar. Nothing about the
 *   drawing has to be inferred any more.
 *
 * THE TABLE IS STILL THE DATA
 *   The chart is `aria-hidden` and carries no number a reader could act on that
 *   is not also in the table underneath it, at full precision, at every
 *   breakpoint, never behind a disclosure. The table was written first and the
 *   chart was added to it, because a sighted reader can spot the shape of eleven
 *   weeks faster than they can read eleven rows. Removing the table to save
 *   vertical space would delete the feature for the reader this site is built
 *   for.
 *
 * WHY THE CHART SCROLLS INSIDE ITS OWN BOX
 *   A dozen fixed-width columns is wider than a phone. Left to grow, it drags
 *   the whole document sideways and every other surface on the page inherits a
 *   horizontal scrollbar. The bars own an `overflow-x-auto` container so the
 *   overflow stops at its own edge. The axis gutter sits OUTSIDE that container,
 *   so "Better" and "Worse" stay pinned while the weeks scroll past them.
 *
 * MOBILE KEEPS EVERY FIGURE
 *   The two win-probability columns merge into one cell reading "41% to 58%"
 *   below `sm` instead of one of them being dropped. Same numbers, fewer
 *   columns.
 *
 * Server component: no state, no handlers.
 */

/** Bar chart geometry. Half above the zero line, half below. */
const HALF_HEIGHT_PX = 44;

/** Shortest bar we will draw, as a share of the half height. Keeps a tiny change visible. */
const MIN_BAR_PCT = 6;

function fmtPoints(value: number): string {
  return value.toFixed(1);
}

/** A week's lineup total. A lineup that projects nothing is said, not drawn as 0.0. */
function fmtTotal(value: number): string {
  return roundsToZero(value) ? "No points projected" : fmtPoints(value);
}

function fmtSigned(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "-" : "";
  return `${sign}${Math.abs(rounded).toFixed(digits)}`;
}

function fmtProb(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Not available";
  return `${Math.round(value * 100)}%`;
}

/** "41% to 58%", or a stated absence when either half is missing. */
function fmtProbPair(before: number | null, after: number | null): string {
  if (before === null || after === null) return "Not available";
  return `${Math.round(before * 100)}% to ${Math.round(after * 100)}%`;
}

/** Which side of even money the week lands on after the trade, if it moved. */
function flipLabel(week: WeekImpact): string | null {
  const { winProbBefore: before, winProbAfter: after } = week;
  if (before === null || after === null) return null;
  if (before < 0.5 && after >= 0.5) return "Now favored";
  if (before >= 0.5 && after < 0.5) return "Now underdog";
  return null;
}

export function ImpactWeeks({
  weeks,
  teamName,
}: {
  weeks: WeekImpact[];
  teamName: string;
}) {
  if (weeks.length === 0) {
    return (
      <p className="text-sm leading-relaxed text-ink-muted">
        There are no regular season games left for {teamName}, so there is no
        week-by-week impact to show.
      </p>
    );
  }

  const peak = weeks.reduce((max, w) => Math.max(max, Math.abs(w.delta)), 0);
  const better = weeks.filter((w) => w.delta > 0 && !roundsToZero(w.delta)).length;
  const worse = weeks.filter((w) => w.delta < 0 && !roundsToZero(w.delta)).length;

  return (
    <div>
      <section
        aria-hidden="true"
        className="border-t border-line-soft pt-3"
      >
        <p className="ss-display text-2xl text-ink">
          Points gained or lost, week by week
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
          One bar per week left. Up is more points than you would have scored
          without the trade, down is fewer. The same numbers are in the table
          below.
        </p>

        {/* The key, in words as well as color. */}
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 bg-accent" />
            Better ({better} {better === 1 ? "week" : "weeks"})
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 bg-violet" />
            Worse ({worse} {worse === 1 ? "week" : "weeks"})
          </span>
          {!roundsToZero(peak) && (
            <span>Tallest bar = {fmtPoints(peak)} points</span>
          )}
        </p>

        <div className="mt-3 flex gap-2">
          {/* The axis gutter. Fixed, outside the scroller, so the three labels
              stay put while the weeks move past them. Heights match the bar
              geometry exactly so "0 pts" lands on the zero line. */}
          <div className="ss-label shrink-0 text-ink-subtle">
            <div
              className="flex items-start justify-end pr-1"
              style={{ height: `${HALF_HEIGHT_PX}px` }}
            >
              Better
            </div>
            <div className="flex h-px items-center justify-end pr-1 text-ink-muted">
              <span className="-translate-y-1/2">0 pts</span>
            </div>
            <div
              className="flex items-end justify-end pr-1"
              style={{ height: `${HALF_HEIGHT_PX}px` }}
            >
              Worse
            </div>
            {/* Spacer matching the week-number row under the bars. */}
            <div className="mt-1 h-4" />
          </div>

          <div className="min-w-0 flex-1 overflow-x-auto">
            <div className="flex min-w-max gap-1.5 pb-1">
              {weeks.map((week) => {
                // A week that does not move draws no bar.
                const flat = roundsToZero(week.delta);
                const gain = !flat && week.delta > 0;
                const pct =
                  peak > 0
                    ? Math.max(MIN_BAR_PCT, Math.round((Math.abs(week.delta) / peak) * 100))
                    : MIN_BAR_PCT;
                return (
                  <div key={week.week} className="flex w-11 shrink-0 flex-col">
                    <div
                      className="flex flex-col justify-end"
                      style={{ height: `${HALF_HEIGHT_PX}px` }}
                    >
                      {gain && (
                        <>
                          {/* The value on the bar. Without it the chart says
                              "bigger than that one" and nothing else. */}
                          <span className="mb-0.5 text-center ss-fig text-[11px] leading-none text-accent">
                            {fmtSigned(week.delta)}
                          </span>
                          <span
                            className="w-full bg-accent"
                            style={{ height: `${pct}%` }}
                          />
                        </>
                      )}
                    </div>
                    <span className="block h-px w-full bg-line-accent" />
                    <div
                      className="flex flex-col justify-start"
                      style={{ height: `${HALF_HEIGHT_PX}px` }}
                    >
                      {flat && (
                        <span className="mt-0.5 text-center ss-fig text-[11px] leading-none text-ink-subtle">
                          Same
                        </span>
                      )}
                      {!flat && !gain && (
                        <>
                          <span
                            className="w-full bg-violet"
                            style={{ height: `${pct}%` }}
                          />
                          <span className="mt-0.5 text-center ss-fig text-[11px] leading-none text-violet-ink">
                            {fmtSigned(week.delta)}
                          </span>
                        </>
                      )}
                    </div>
                    <span className="mt-1 block h-4 text-center ss-fig text-[11px] leading-4 text-ink-subtle">
                      W{week.week}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      <div className="ss-scroll mt-3 overflow-x-auto">
        <table className="ss-table min-w-full">
          <caption className="sr-only">
            {teamName}: projected points and win chance for each remaining week,
            before and after this trade.
          </caption>
          <thead>
            <tr>
              <th scope="col">Week</th>
              <th scope="col">Opponent</th>
              <th scope="col">Before</th>
              <th scope="col">After</th>
              <th scope="col">Change</th>
              {/* One merged column on a phone, two from sm up. Same numbers. */}
              <th scope="col" className="sm:hidden">
                Win %
              </th>
              <th scope="col" className="hidden sm:table-cell">
                Win % before
              </th>
              <th scope="col" className="hidden sm:table-cell">
                Win % after
              </th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => {
              const flip = flipLabel(week);
              return (
                <tr key={week.week} className="align-top">
                  <th scope="row" className="ss-fig text-ink">
                    {week.week}
                  </th>
                  <td className="text-ink-muted">
                    {week.opponentName ?? "No opponent"}
                    {/* The flip sits with the matchup because that is what
                        changed hands. It is a word, not a color. */}
                    {flip && (
                      <span className="ss-tag ss-tag-dashed mt-1">
                        {flip}
                      </span>
                    )}
                  </td>
                  <td className="ss-fig text-ink-muted">
                    {fmtTotal(week.beforeMean)}
                  </td>
                  <td className="ss-fig text-ink">
                    {fmtTotal(week.afterMean)}
                  </td>
                  <td className="ss-fig font-semibold text-ink">
                    {lineupChangeLabel(week.delta)}
                  </td>
                  <td className="ss-fig text-ink-muted sm:hidden">
                    {fmtProbPair(week.winProbBefore, week.winProbAfter)}
                  </td>
                  <td className="ss-fig hidden text-ink-muted sm:table-cell">
                    {fmtProb(week.winProbBefore)}
                  </td>
                  <td className="ss-fig hidden text-ink sm:table-cell">
                    {fmtProb(week.winProbAfter)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-ink-subtle">
        Points are your best possible lineup that week. Change is after minus
        before.
      </p>
    </div>
  );
}
