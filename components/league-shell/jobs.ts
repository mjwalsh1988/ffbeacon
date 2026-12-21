/**
 * The league jobs: the cockpit's navigation layer over the league's sections
 * (cockpit spec D2, D3, D4, CK-T201).
 *
 * A job is a group of existing routes, named for what a manager is trying to
 * do. No league URL changes: each section keeps its address and its directory,
 * and a job is only a link to its default section plus the row of its sections.
 * This file is the single source for the site menu, the phone bottom bar, the
 * section row and the tests. Pure: no React, no reads.
 *
 * The Draft job from D3 is not in the table yet. Its route arrives in Stage 3
 * (CK-T305), and a job with no route would be a link to a 404. Until then a
 * league that is waiting to draft or drafting lands on the League job, whose
 * overview already carries the pre-draft notice.
 */

import type { NavIconName } from "@/components/app-shell/nav-icons";
import { LOCKED_LEAGUE_ROUTES } from "@/lib/league-locked-pages";
import type { LeagueTabId } from "./nav-items";

export type LeagueJobId = "week" | "waivers" | "trades" | "league" | "team";

export type LeagueJob = {
  id: LeagueJobId;
  /** Exactly the label the spec fixes (Part 12). */
  label: string;
  /** One plain line for the menu row. */
  hint: string;
  icon: NavIconName;
  /** Where the job's link goes. Always one of `sections`. */
  defaultSection: LeagueTabId;
  /** The job's sections, in the order the section row shows them. */
  sections: readonly LeagueTabId[];
};

export const LEAGUE_JOBS: readonly LeagueJob[] = [
  {
    id: "week",
    label: "This week",
    hint: "Your matchup and the lineup to set",
    icon: "calendar",
    defaultSection: "matchups",
    sections: ["matchups", "lineups"],
  },
  {
    id: "waivers",
    label: "Waivers",
    hint: "Free agents in this league, with a bid for each",
    icon: "coins",
    defaultSection: "waivers",
    sections: ["waivers"],
  },
  {
    id: "trades",
    label: "Trades",
    hint: "Deals worth offering, and a builder for your own",
    icon: "handshake",
    defaultSection: "trade-ideas",
    sections: ["trade-ideas", "trade"],
  },
  {
    id: "league",
    label: "League",
    hint: "Standings, every roster and how the league is playing",
    icon: "league",
    defaultSection: "overview",
    sections: [
      "overview",
      "teams",
      "power-pulse",
      "leaderboards",
      "positional-war",
      "decisions",
      "transactions",
    ],
  },
  {
    id: "team",
    label: "My team",
    hint: "One team's plan: grades, calls and the moves that help",
    icon: "target",
    defaultSection: "blueprint",
    sections: ["blueprint"],
  },
];

/** The job a section belongs to. Every section belongs to exactly one. */
export function jobForTab(tabId: LeagueTabId): LeagueJobId {
  const job = LEAGUE_JOBS.find((entry) => entry.sections.includes(tabId));
  // jobs.test.ts pins that every LeagueTabId is in exactly one job.
  return (job ?? LEAGUE_JOBS[3]).id;
}

export function leagueJob(jobId: LeagueJobId): LeagueJob {
  return LEAGUE_JOBS.find((entry) => entry.id === jobId) as LeagueJob;
}

export function sectionsForJob(jobId: LeagueJobId): readonly LeagueTabId[] {
  return leagueJob(jobId).sections;
}

export function defaultSectionFor(jobId: LeagueJobId): LeagueTabId {
  return leagueJob(jobId).defaultSection;
}

/** What `defaultJobFor` reads: the Sleeper league object, or the stored row's
 *  status with the same settings. Every field is optional but the status. */
export type JobLeagueInput = {
  status: string | null | undefined;
  settings?: { leg?: unknown; type?: unknown } | null;
};

/**
 * The job a member lands on for a league, by time of year (D4). Used only to
 * pick the target of an Open link. It is never a redirect.
 *
 *   pre_draft, drafting   League (Draft, once Stage 3 adds the route)
 *   in_season, no week    My team: the draft is done and nothing has been played
 *   in_season with a week This week
 *   post_season           This week: the playoffs are still games to set
 *   complete, dynasty     Trades: the offseason is the trading season
 *   anything else         League
 *
 * "No week" is Sleeper's `settings.leg` not yet a whole number of 1 or more,
 * the same reading lib/cockpit/league-phase.ts uses for its week label.
 * Dynasty is Sleeper's `settings.type` of 2.
 */
export function defaultJobFor(league: JobLeagueInput): LeagueJobId {
  const week = league.settings?.leg;
  const hasWeek = typeof week === "number" && Number.isInteger(week) && week >= 1;
  switch (league.status) {
    case "in_season":
      return hasWeek ? "week" : "team";
    case "post_season":
      return "week";
    case "complete":
      return league.settings?.type === 2 ? "trades" : "league";
    default:
      return "league";
  }
}

/**
 * The job a league PATH is in, for the phone bottom bar, which sits in the
 * root layout and knows only the address (CK-T205).
 *
 * `pathname` is the full path. Returns null when it is not inside a league.
 * The league root serves two sections, Overview and Teams (`?tab=teams`), and
 * both belong to the League job, so `searchParams` decides between two answers
 * that are the same today. It is still read, so a root tab that moves to
 * another job later is one line here and not a silent wrong highlight.
 */
export function jobForLeaguePath(
  pathname: string,
  searchParams?: { get(name: string): string | null } | null,
): LeagueJobId | null {
  const section = sectionForLeaguePath(pathname, searchParams);
  if (section) return jobForTab(section);
  return /^\/leagues\/[^/]+/.test(pathname) ? "league" : null;
}

/**
 * The section a league PATH is showing, or null when the path is not a league
 * section this table knows.
 *
 * Two sections are not routes of their own and are told apart by the query:
 * Teams is the league root with `?tab=teams`, and "Build a trade" is Trade
 * Ideas with `?mode=build` (decision D14: one league trade builder, at the
 * address it already had).
 */
export function sectionForLeaguePath(
  pathname: string,
  searchParams?: { get(name: string): string | null } | null,
): LeagueTabId | null {
  const match = /^\/leagues\/[^/]+(?:\/([^/]+))?(?:\/.*)?$/.exec(pathname);
  if (!match) return null;
  const segment = match[1];
  if (!segment) return searchParams?.get("tab") === "teams" ? "teams" : "overview";
  // Routes that are not sections of their own sit under the section that
  // links to them: one team's roster under Teams, the review checkout under
  // Blueprint. A matchup page is under /matchups already.
  if (segment === "teams") return "teams";
  if (segment === "review") return "blueprint";
  if (segment === "trade-ideas") {
    return searchParams?.get("mode") === "build" ? "trade" : "trade-ideas";
  }
  // "trade" is a section with no route of its own, so a path segment never
  // names it.
  if (segment === "trade") return null;
  return LEAGUE_JOBS.flatMap((job) => job.sections).find((id) => id === segment) ?? null;
}

/**
 * Whether a signed-out reader gets the sign-in notice on a job's landing
 * section. Read from the one list of locked routes
 * (lib/league-locked-pages.ts), so a route that becomes locked or public
 * changes the menu with no second edit. Overview and Teams are views of the
 * league root, which is public.
 */
export function jobNeedsAccount(jobId: LeagueJobId): boolean {
  return LOCKED_LEAGUE_ROUTES.includes(defaultSectionFor(jobId));
}

/**
 * A job's link text for this reader (CK-T203, spec Part 11). A guest sees
 * "free account" on a job that opens on a locked page. It is ordinary visible
 * text and so part of the link's accessible name, never an icon alone.
 */
export function jobLinkLabel(job: LeagueJob, guest: boolean): string {
  return guest && jobNeedsAccount(job.id) ? `${job.label}, free account` : job.label;
}
