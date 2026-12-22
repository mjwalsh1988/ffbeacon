/**
 * Season, or one settled week. Plain links, so a range is a URL somebody can
 * paste into the league chat and it opens on the same view.
 *
 * One row that scrolls sideways on a phone. A playoff week carries a small
 * "P" for the eye and the word "playoffs" for the ear, inside the same link.
 */

import Link from "next/link";
import type { Route } from "next";
import { leagueHref } from "@/lib/league-links";

const PILL =
  "ss-seg shrink-0 gap-1";

export function leaderboardsHref(
  sleeperLeagueId: string,
  week: number | null,
  linkUsername: string | null,
): string {
  return leagueHref(
    sleeperLeagueId,
    `/leaderboards${week !== null ? `?week=${week}` : ""}`,
    linkUsername,
  );
}

export function RangeNav({
  sleeperLeagueId,
  weeks,
  current,
  playoffWeekStart,
  linkUsername,
}: {
  sleeperLeagueId: string;
  weeks: number[];
  current: number | null;
  playoffWeekStart: number | null;
  linkUsername: string | null;
}) {
  // The visible label is the start of the accessible name (WCAG 2.5.3), so a
  // speech user can say what they see. Only the playoff note is ear-only.
  const items: { week: number | null; label: string; playoff: boolean }[] = [
    { week: null, label: "Season", playoff: false },
    ...weeks.map((w) => ({
      week: w,
      label: `Week ${w}`,
      playoff: playoffWeekStart !== null && w >= playoffWeekStart,
    })),
  ];
  const anyPlayoff = items.some((item) => item.playoff);
  return (
    <nav aria-label="Leaderboard range">
      <ul role="list" className="ss-scroll -mx-1 flex overflow-x-auto px-1 pb-1">
        {items.map((item) => {
          const active = item.week === current;
          return (
            // relative: the screen reader only "playoffs" text is absolutely
            // positioned, and without a positioned ancestor inside the scroller
            // it escapes the clip and widens the whole page.
            <li key={item.week ?? "season"} className="relative [&:not(:first-child)]:-ml-0.5">
              <Link
                href={leaderboardsHref(sleeperLeagueId, item.week, linkUsername) as Route}
                aria-current={active ? "page" : undefined}
                className={PILL}
              >
                {item.label}
                {item.playoff && (
                  <>
                    <span aria-hidden="true" className="ss-tag ss-tag-violet">
                      P
                    </span>
                    <span className="sr-only">, playoffs</span>
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
      {/* The key to the "P", for sighted readers; the ear hears "playoffs". */}
      {anyPlayoff && (
        <p aria-hidden="true" className="mt-1 text-xs text-ink-subtle">
          P marks a playoff week.
        </p>
      )}
    </nav>
  );
}
