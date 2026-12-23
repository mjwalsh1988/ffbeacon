import type { ReactNode } from "react";
import type { LeagueTabId }from "@/components/league-shell/nav-items";

/**
 * The league pages that need a free account.
 *
 * WHY
 *   A league page is reachable by anyone with a league id, and the pages listed
 *   here are the ones that compute something: projections, rankings, trade
 *   values, the Blueprint. Scrapers were loading them thousands of times a day
 *   (2026-11-26 to 28) without ever signing in. A signed-out request to one of
 *   these now gets a short notice and does no league work at all.
 *
 * WHAT STAYS PUBLIC
 *   The overview (league identity, standings, activity log, season result),
 *   the Teams tab and each team's roster, Transactions, and the Personal Team
 *   Review checkout. Those are Sleeper's own facts or a sales page, and they
 *   are what a first-time visitor from the League Pulse tool lands on.
 *
 * WHAT STILL WORKS SIGNED OUT ON A LOCKED PAGE
 *   The page's title and share image (generateMetadata still answers with the
 *   Open Graph card, read from the stored league row, with no sync), so a
 *   pasted link still unfurls with its picture. The notice shows that same
 *   picture when the page has one of its own.
 *
 * "Signed in" means any verified account. It is not a claim about being a
 * member of the league.
 */
export type LockedLeaguePageId =
  | "game-plan"
  | "decisions"
  | "draft"
  | "leaderboards"
  | "lineups"
  | "matchups"
  | "matchup"
  | "positional-war"
  | "power-pulse"
  | "trade-ideas"
  | "waivers";

export type LockedLeaguePage = {
  id: LockedLeaguePageId;
  /** The rail section to mark current while the notice is showing. */
  tab: LeagueTabId;
  /** What the page is called, as the navigation calls it. */
  label: string;
  /** One sentence on what a signed-in reader finds there. */
  summary: string;
  /** Three short lines on what a signed-in reader finds there, shown as rows in the notice. */
  highlights: readonly [string, string, string];
  /** Path after /leagues/[id]. The notice sends a reader back here after sign in. */
  path: string;
  /** The page's own share image for a league, when it has one. */
  shareImagePath?: (sleeperLeagueId: string) => string;
  /** The line over the title, when "Free account needed" is not the whole story. */
  kicker?: string;
  /** The line under the two buttons, in place of the shared one. */
  footnote?: string;
  /** Fixed content under the notice. Never anything read from the league. */
  after?: ReactNode;
};

const PAGES: Record<Exclude<LockedLeaguePageId, "matchup">, LockedLeaguePage> = {
  "game-plan": {
    id: "game-plan",
    tab: "blueprint",
    label: "Game Plan",
    summary: "A plan for one team: where it stands, what it needs and which moves get it there.",
    highlights: ["A one-page report card for one team, with its grade", "Where the roster stands and what it needs", "Moves that would help the team"],
    path: "/game-plan",
  },
  decisions: {
    id: "decisions",
    tab: "decisions",
    label: "Manager Decisions",
    summary: "How well each manager has played the roster they have, from lineups to waivers and trades.",
    highlights: ["A leaderboard of manager decisions", "League leaders in the standouts section", "Your own team, when you have one in this league"],
    path: "/decisions",
    shareImagePath: (id) => `/api/og/decisions/${id}`,
  },
  draft: {
    id: "draft",
    tab: "draft",
    label: "Draft",
    summary: "Live help with this league's Sleeper draft while it runs, and grades after it ends.",
    highlights: ["Pick suggestions for your team while you are on the clock", "The draft board and every roster as picks come in", "Grades for every team when the draft ends"],
    path: "/draft",
  },
  leaderboards: {
    id: "leaderboards",
    tab: "leaderboards",
    label: "Leaderboards",
    summary: "Top scorers, best weeks and the biggest games of the season.",
    highlights: ["Points leaders and the best player games", "Bench heroes and the best players nobody owns", "Highest and lowest team scores and weekly high scores"],
    path: "/leaderboards",
    shareImagePath: (id) => `/api/og/leaderboards/${id}`,
  },
  lineups: {
    id: "lineups",
    tab: "lineups",
    label: "Lineups",
    summary: "The best lineup each team can set this week, with projections for every slot.",
    highlights: ["The best lineup each team can set this week", "A projection for every lineup slot", "Your own roster, when you have one in this league"],
    path: "/lineups",
  },
  matchups: {
    id: "matchups",
    tab: "matchups",
    label: "Matchups",
    summary: "Every week and every matchup, with both lineups and projected scores.",
    highlights: ["Every week and every matchup in the league", "Strength of schedule and the luck index", "Games to watch this week"],
    path: "/matchups",
  },
  "positional-war": {
    id: "positional-war",
    tab: "positional-war",
    label: "Positional WAR",
    summary: "Which positions are hard to replace in this league, and what an upgrade is worth.",
    highlights: ["Which positions are hard to replace in this league", "What an upgrade at each position is worth", "The players worth the most extra wins at each position"],
    path: "/positional-war",
    shareImagePath: (id) => `/api/og/war/${id}`,
  },
  "power-pulse": {
    id: "power-pulse",
    tab: "power-pulse",
    label: "Power Pulse",
    summary: "Projected standings, playoff odds and expected performance for every team.",
    highlights: ["The Power Pulse rankings for every team", "Projected standings and playoff odds", "Season awards and outlooks"],
    path: "/power-pulse",
    shareImagePath: (id) => `/api/og/power-pulse/${id}`,
  },
  "trade-ideas": {
    id: "trade-ideas",
    tab: "trade-ideas",
    label: "Trade Ideas",
    summary: "Deals worth offering in this league, and a check on any deal you are weighing.",
    highlights: ["Trade ideas worth offering in this league", "A check on any deal you are weighing", "A builder for your own trade, with both rosters loaded"],
    path: "/trade-ideas",
  },
  waivers: {
    id: "waivers",
    tab: "waivers",
    label: "Waivers",
    summary: "This league's free agents, and a FAAB bid priced against your own roster.",
    highlights: ["Every free agent in the positions this league starts", "A FAAB bid priced against your own roster", "Your chance to win the player and when to walk away"],
    path: "/waivers",
  },
};

export function lockedLeaguePage(id: Exclude<LockedLeaguePageId, "matchup">): LockedLeaguePage {
  return PAGES[id];
}

/** One matchup. The path carries the week and the roster, so it is built per page. */
export function lockedMatchupPage(week: string, rosterId: string): LockedLeaguePage {
  // The segments are whatever somebody typed. Only a plain week and roster
  // number gets a share image; the page itself answers 404 for anything else
  // once the reader is signed in.
  const plain = /^\d{1,2}$/.test(week) && /^\d{1,3}$/.test(rosterId);
  if (!plain) {
    return {
      id: "matchup",
      tab: "matchups",
      label: "This matchup",
      summary: "Both lineups, projected scores and the win probability for this game.",
      highlights: ["Both lineups, slot by slot", "Projected scores and the win probability", "The season series and each team over its last three weeks"],
      path: "/matchups",
    };
  }
  return {
    id: "matchup",
    tab: "matchups",
    label: "This matchup",
    summary: "Both lineups, projected scores and the win probability for this game.",
      highlights: ["Both lineups, slot by slot", "Projected scores and the win probability", "The season series and each team over its last three weeks"],
    path: `/matchups/${encodeURIComponent(week)}/${encodeURIComponent(rosterId)}`,
    // No share image on this notice, on purpose. The matchup card is drawn per
    // league, week and roster, so showing it here would let a crawl of locked
    // matchup pages run that work once per page. The link preview still
    // carries it (generateMetadata), which is the case a person shares.
  };
}

/** The directory a section lives in. Only Game Plan differs from its id. */
export function leagueRouteSegment(tabId: string): string {
  return tabId === "blueprint" ? "game-plan" : tabId;
}

/** The directory names under app/leagues/[league_id] that are locked. */
export const LOCKED_LEAGUE_ROUTES: readonly string[] = [
  "game-plan",
  "decisions",
  "draft",
  "leaderboards",
  "lineups",
  "matchups",
  "positional-war",
  "power-pulse",
  "trade-ideas",
  "waivers",
];
