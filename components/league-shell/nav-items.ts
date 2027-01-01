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
  // The two sections the cockpit adds (cockpit spec, Stage 2). "waivers" is a
  // new route. "trade" is not a route: it is the build mode of Trade Ideas
  // (decision D14). They are sections of a job
  // (components/league-shell/jobs.ts) and are NOT in the flat list below,
  // which is the menu a league has while the league jobs switch is off.
  | "waivers"
  | "trade"
  // The league's draft room (Stage 3). Which job it is in depends on the league
  // (components/league-shell/draft-job.ts), so it is not in the list below.
  | "draft"
  // The bracket view of Matchups, not a route of its own. It joins the This
  // Week job once a league has one to show (./read-playoff-bracket.ts).
  | "bracket";

/** Every section id that is in the same job for every league. */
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
    hint: "Standings and the latest moves",
    icon: "dashboard",
  },
  {
    // Directly after Overview (Team Blueprint plan 4.3, decision 18.13).
    id: "blueprint",
    label: "Game Plans",
    hint: "Grades and next steps for any team",
    icon: "target",
  },
  {
    id: "teams",
    label: "Teams",
    hint: "Every team's roster",
    icon: "users",
  },
  {
    id: "matchups",
    label: "Matchups",
    hint: "Every game, week by week",
    icon: "calendar",
  },
  {
    id: "lineups",
    label: "Lineups",
    hint: "Your best lineup this week",
    icon: "layers",
  },
  {
    id: "power-pulse",
    label: "Power Pulse",
    hint: "How many games each team should win",
    icon: "activity",
  },
  {
    id: "leaderboards",
    label: "Leaderboards",
    hint: "Top scorers and biggest games",
    icon: "trophy",
  },
  {
    id: "trade-ideas",
    label: "Trade Ideas",
    hint: "Trades worth offering",
    icon: "handshake",
  },
  {
    id: "transactions",
    label: "Trades & Transactions",
    hint: "Every move in the league",
    icon: "swap",
  },
  {
    id: "decisions",
    label: "Decisions",
    hint: "How well managers set lineups",
    icon: "listChecks",
  },
  {
    id: "positional-war",
    label: "Positional WAR",
    hint: "Which positions matter most here",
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
    hint: "Players to add and suggested bids",
    icon: "coins",
  },
  {
    id: "trade",
    label: "Build a trade",
    hint: "See how any trade grades",
    icon: "scale",
  },
];

/** The Draft section. Kept out of both lists: no league always has it. */
const LEAGUE_DRAFT_ITEM: LeagueNavItem = {
  id: "draft",
  label: "Draft",
  hint: "Your draft board and results",
  icon: "timer",
};

/** The bracket entry. Kept out of both lists: a league earns it. */
const LEAGUE_BRACKET_ITEM: LeagueNavItem = {
  id: "bracket",
  label: "Playoff Brackets",
  hint: "Who played whom in the playoffs",
  icon: "trophy",
};

/** The nav item for any section id, cockpit sections included. */
export function leagueNavItem(tabId: LeagueTabId): LeagueNavItem {
  if (tabId === "draft") return LEAGUE_DRAFT_ITEM;
  if (tabId === "bracket") return LEAGUE_BRACKET_ITEM;
  const item =
    LEAGUE_NAV_ITEMS.find((entry) => entry.id === tabId) ??
    LEAGUE_COCKPIT_ITEMS.find((entry) => entry.id === tabId);
  // Every other id is in one of the two lists; jobs.test.ts pins that.
  return item as LeagueNavItem;
}

/**
 * The href for one section of a league.
 *
 * `?username=` is forwarded only for a viewer whose source is "url", per
 * `viewerLinkUsername`. See the file header for why. It lives with every other
 * league link builder in lib/league-links.ts and is re-exported here so its
 * callers did not have to move.
 */
export { leagueTabHref } from "@/lib/league-links";
