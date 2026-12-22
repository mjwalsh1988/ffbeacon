/**
 * Season, or one settled week. Plain links, so a range is a URL somebody can
 * paste into the league chat and it opens on the same view.
 *
 * One row that scrolls sideways on a phone. It lists finished weeks only, and a
 * line above it says so and names the latest, so the last week here is not read
 * as the week now being played. A playoff week carries a "Playoffs" tag inside
 * the same link.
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
  // The accessible name is the visible text (WCAG 2.5.3), so a speech user can
  // say what they see.
  const items: { week: number | null; label: string; playoff: boolean }[] = [
    { week: null, label: "Season", playoff: false },
    ...weeks.map((w) => ({
      week: w,
      label: `Week ${w}`,
      playoff: playoffWeekStart !== null && w >= playoffWeekStart,
    })),
  ];
  return (
    <nav aria-label="Season or a finished week">
      {weeks.length > 0 && (
        <p className="mb-1 text-sm text-ink-muted">
          {`Finished weeks only. Week ${Math.max(...weeks)} is the latest.`}
        </p>
      )}
      <ul role="list" className="ss-scroll -mx-1 flex overflow-x-auto px-1 pb-1">
        {items.map((item) => {
          const active = item.week === current;
          return (
            // relative: anything absolutely positioned inside an item needs a
            // positioned ancestor inside the scroller, or it escapes the clip
            // and widens the whole page.
            <li key={item.week ?? "season"} className="relative [&:not(:first-child)]:-ml-0.5">
              <Link
                href={leaderboardsHref(sleeperLeagueId, item.week, linkUsername) as Route}
                aria-current={active ? "page" : undefined}
                className={PILL}
              >
                {item.label}
                {item.playoff && (
                  <>
                    {" "}
                    <span className="ss-tag ss-tag-violet">Playoffs</span>
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
