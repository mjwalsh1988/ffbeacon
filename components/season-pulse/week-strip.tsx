/**
 * Links to every week that has a page, and the way between the Season Pulse
 * pages themselves.
 *
 * WeekStrip is a named nav of plain links drawn as a joined .ss-seg row. The
 * week being viewed carries aria-current="page" (filled ink) and the live week
 * says so in words, so the current week is never a color-only distinction.
 *
 * PulsePages is the small set of sibling pages, drawn as link tiles.
 *
 * Server components.
 */

import Link from "next/link";
import type { Route } from "next";
import { BarChart3, CloudSun, Radio, Trophy, type LucideIcon } from "lucide-react";
import { LinkTile } from "@/components/link-tile";
import { publishedWeeks, weekPath } from "@/lib/season-pulse/weeks";

export function WeekStrip({ currentWeek, activeWeek }: { currentWeek: number; activeWeek?: number }) {
  const weeks = publishedWeeks(currentWeek).reverse();
  if (weeks.length === 0) return null;
  return (
    <nav aria-label="Weeks of the season">
      <ul role="list" className="flex flex-wrap pl-0.5">
        {weeks.map((week) => {
          const active = week === activeWeek;
          const live = week === currentWeek;
          return (
            <li key={week} className="-ml-0.5 -mt-0.5">
              <Link
                href={weekPath(week) as Route}
                aria-current={active ? "page" : undefined}
                className="ss-seg"
              >
                Week {week}
                {live && <span className="ml-1 font-normal">, live</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

type PageKey = "hub" | "leaders" | "stats" | "weather";

const PAGES: { key: PageKey; href: string; icon: LucideIcon; title: string; body: string; accent?: "purple" }[] = [
  {
    key: "hub",
    href: "/season",
    icon: Radio,
    title: "Season Pulse",
    body: "The whole season on one page.",
  },
  {
    key: "leaders",
    href: "/season/leaders",
    icon: Trophy,
    title: "Fantasy leaders and ranks",
    body: "Every player's rank at his position, searchable.",
    accent: "purple",
  },
  {
    key: "stats",
    href: "/season/stats",
    icon: BarChart3,
    title: "Season stat leaders",
    body: "Passing, rushing, receiving, usage and team records.",
  },
  {
    key: "weather",
    href: "/season/weather",
    icon: CloudSun,
    title: "Game day weather this week",
    body: "Every game's forecast and what it means for a lineup.",
    accent: "purple",
  },
];

/** The other Season Pulse pages, as tiles. The page being viewed is left out. */
export function PulsePages({ current }: { current: PageKey | "week" }) {
  return (
    <div className="grid gap-2">
      {PAGES.filter((p) => p.key !== current).map((p) => (
        <LinkTile key={p.key} href={p.href} icon={p.icon} title={p.title} body={p.body} accent={p.accent} />
      ))}
    </div>
  );
}
