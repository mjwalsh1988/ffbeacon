/**
 * The League Pulse section list, in one place. The section sub menu (the
 * sticky sidebar at lg and up, the sticky row below it) reads from here, so a
 * section can never appear in one place and go missing from another.
 *
 * Overview and Teams are inline views on `/leagues/[id]`; Matchups, Lineups,
 * Power Pulse, Leaderboards, Trade Ideas, Transactions, Decisions, and
 * Positional WAR are full routes of their own.
 *
 * `leagueTabHref` knows which is which, and forwards the Sleeper handle ONLY
 * when the reader arrived on a `?username=` link. A reader on their own saved
 * identity navigates between tabs on clean URLs, so a link they copy resolves
 * to the RECIPIENT's saved handle, which is the correct reading of "your team".
 * Their own team still highlights on every hop, because the deep views match on
 * the Sleeper user id the saved identity carries (D3).
 *
 * There is deliberately no Activity entry. The activity log was a full route
 * for a while and it rendered the same panel, from the same loader, that the
 * overview already carries; the only thing the page added was a team filter,
 * which now lives on the panel itself. A whole section for one filter is a
 * section a reader has to learn about before they can use it.
 */

import type { NavIconName } from "@/components/app-shell/nav-icons";
import {
  viewerLinkUsername,
  type SleeperViewer,
} from "@/lib/sleeper-handle/types";

export type LeagueTabId =
  | "overview"
  | "blueprint"
  | "teams"
  | "lineups"
  | "matchups"
  | "power-pulse"
  | "leaderboards"
  | "positional-war"
  | "decisions"
  | "trade-ideas"
  | "transactions"
  // The two routes the cockpit adds (cockpit spec, Stage 2). They are sections
  // of a job (components/league-shell/jobs.ts) and are NOT in the flat list
  // below, which is the menu a league has while the league jobs switch is off.
  | "waivers"
  | "trade";

/** Every section id, for tests and lookups that must cover all of them. */
export const LEAGUE_TAB_IDS: readonly LeagueTabId[] = [
  "overview",
  "blueprint",
  "teams",
  "lineups",
  "matchups",
  "power-pulse",
  "leaderboards",
  "positional-war",
  "decisions",
  "trade-ideas",
  "transactions",
  "waivers",
  "trade",
];

export type LeagueNavItem = {
  id: LeagueTabId;
  label: string;
  /** One line of plain description. Painted under the label in the navigation
   *  drawer, and carried in the accessible name of the rail link at both
   *  sizes. */
  hint: string;
  /** Name of the icon, resolved by components/app-shell/nav-icons.ts. The rail
   *  takes its tree across the server-to-client boundary, where a component
   *  reference cannot travel. */
  icon: NavIconName;
};

export const LEAGUE_NAV_ITEMS: LeagueNavItem[] = [
  {
    id: "overview",
    label: "Overview",
    hint: "Rankings and league snapshot",
    icon: "dashboard",
  },
  {
    // Directly after Overview (Team Blueprint plan 4.3, decision 18.13).
    id: "blueprint",
    label: "Blueprint",
    hint: "One team's plan: grades, calls, trade shapes and partners",
    icon: "target",
  },
  {
    id: "teams",
    label: "Teams",
    hint: "Every roster side by side",
    icon: "users",
  },
  {
    id: "matchups",
    label: "Matchups",
    hint: "Every week, every matchup, both lineups",
    icon: "calendar",
  },
  {
    id: "lineups",
    label: "Lineups",
    hint: "Who you are starting this week, and what to change",
    icon: "layers",
  },
  {
    id: "power-pulse",
    label: "Power Pulse",
    hint: "What each roster should win from here",
    icon: "activity",
  },
  {
    id: "leaderboards",
    label: "Leaderboards",
    hint: "Top scorers, best weeks, biggest games",
    icon: "trophy",
  },
  {
    id: "trade-ideas",
    label: "Trade Ideas",
    hint: "Deals worth offering, and any deal you want checked",
    icon: "handshake",
  },
  {
    id: "transactions",
    label: "Transactions",
    hint: "Trades, waivers, and FAAB moves",
    icon: "swap",
  },
  {
    id: "decisions",
    label: "Decisions",
    hint: "How well each manager has played the roster they have",
    icon: "listChecks",
  },
  {
    id: "positional-war",
    label: "Positional WAR",
    hint: "Which positions are scarce in this league",
    icon: "trendingDown",
  },
];

/**
 * The two sections the cockpit adds. Kept apart from LEAGUE_NAV_ITEMS so the
 * flat menu a league shows with the league jobs switch off is exactly the
 * eleven items it has always been.
 */
export const LEAGUE_COCKPIT_ITEMS: LeagueNavItem[] = [
  {
    id: "waivers",
    label: "Waivers",
    hint: "Free agents in this league, with a bid for each",
    icon: "coins",
  },
  {
    id: "trade",
    label: "Build a trade",
    hint: "Grade any deal with both rosters loaded",
    icon: "scale",
  },
];

/** The nav item for any section id, cockpit sections included. */
export function leagueNavItem(tabId: LeagueTabId): LeagueNavItem {
  const item =
    LEAGUE_NAV_ITEMS.find((entry) => entry.id === tabId) ??
    LEAGUE_COCKPIT_ITEMS.find((entry) => entry.id === tabId);
  // Every id is in one of the two lists; jobs.test.ts pins that.
  return item as LeagueNavItem;
}

/**
 * The href for one section of a league.
 *
 * `?username=` is forwarded only for a viewer whose source is "url", per
 * `viewerLinkUsername`. See the file header for why.
 */
export function leagueTabHref(
  sleeperLeagueId: string,
  tabId: LeagueTabId,
  viewer: SleeperViewer | null,
): string {
  const qs = new URLSearchParams();
  const linkUsername = viewerLinkUsername(viewer);
  if (linkUsername) qs.set("username", linkUsername);

  if (
    tabId === "blueprint" ||
    tabId === "lineups" ||
    tabId === "transactions" ||
    tabId === "power-pulse" ||
    tabId === "leaderboards" ||
    tabId === "positional-war" ||
    tabId === "decisions" ||
    tabId === "trade-ideas" ||
    tabId === "matchups" ||
    tabId === "waivers" ||
    tabId === "trade"
  ) {
    const s = qs.toString();
    return `/leagues/${sleeperLeagueId}/${tabId}${s ? `?${s}` : ""}`;
  }

  qs.set("tab", tabId);
  return `/leagues/${sleeperLeagueId}?${qs.toString()}`;
}
