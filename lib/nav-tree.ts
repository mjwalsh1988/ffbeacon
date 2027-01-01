import "server-only";

/**
 * The site-wide navigation tree, in one place.
 *
 * This is the shape the app-shell rail reads on every page: a list of sections,
 * each of which may carry a list of children. A section with children opens a
 * second level in the rail rather than a dropdown, and that second level always
 * begins with a row pointing at the section's own index page, so `/tools` is
 * never stranded behind its own submenu.
 *
 * The tools and the games come from `lib/site.ts` (TOOLS_NAV, GAMES_NAV), so
 * the footer and the rail cannot drift on those. The top-level section labels
 * are written here, because the rail is now the only thing that renders them.
 * What this file adds is the icon name and the one-line hint, neither of which
 * the flat nav list carries.
 *
 * SERVER ONLY, and that is the point. This file lists every admin route on the
 * site. Filtering it in the browser would still have shipped the list to
 * everyone, which hands an anonymous visitor a map of the admin surface for the
 * cost of one request for the layout chunk. `buildNavTree` runs on the server
 * and the rail receives a tree already cut down to what the viewer can reach.
 * The types and the active-route lookup live in `lib/nav-types.ts`, which is
 * safe to import anywhere.
 *
 * Nodes name their icon rather than carrying the component, because a component
 * cannot cross the server-to-client boundary. See
 * `components/app-shell/nav-icons.ts`.
 */

import { cache } from "react";
import type { Route } from "next";
import { TOOLS_NAV, GAMES_NAV } from "@/lib/site";
import { applyOrder } from "@/lib/site-layout/order";
import { listedTools } from "@/lib/listed-tools";
import { homeNavLabel } from "@/lib/cockpit/home-label";
import type { SiteLayoutSettings } from "@/lib/site-layout/default-settings";
import type { NavNode, NavViewer, SiteNavNode } from "@/lib/nav-types";
import type { NavIconName } from "@/components/app-shell/nav-icons";

export type { NavNode, NavViewer, NavAudience } from "@/lib/nav-types";
export { findActiveTrail } from "@/lib/nav-types";

/** Icons for the tools, keyed by href so `lib/site.ts` stays presentation-free. */
const TOOL_ICONS: Record<string, NavIconName> = {
  "/tools/league-pulse": "workflow",
  "/tools/on-the-clock": "timer",
  "/tools/mock-draft": "users",
  "/tools/manager-pulse": "users",
  "/tools/trade-calculator": "scale",
  "/tools/who-should-i-start": "swords",
  "/tools/faab": "calculator",
  "/tools/free-agent-finder": "target",
  "/tools/custom-rankings": "listChecks",
};

const GAME_ICONS: Record<string, NavIconName> = {
  "/games/signal-scout": "radar",
  "/games/would-you-rather": "scale",
  "/games/long-shot": "crosshair",
};

const toolChildren: SiteNavNode[] = TOOLS_NAV.map((tool) => ({
  id: tool.href,
  label: tool.label,
  href: tool.href as Route,
  hint: tool.description,
  icon: TOOL_ICONS[tool.href] ?? "wrench",
}));

const gameChildren: SiteNavNode[] = GAMES_NAV.map((game) => ({
  id: game.href,
  label: game.label,
  href: game.href as Route,
  hint: game.description,
  icon: GAME_ICONS[game.href] ?? "gamepad",
}));

/**
 * Every section the rail can show, before the audience filter. This is the
 * DEFAULT order; the rail paints them in the order stored at
 * /admin/site-layout (`layout.menu.sectionOrder`), and the Tools children in
 * `layout.menu.toolOrder`.
 */
const ALL_SECTIONS: SiteNavNode[] = [
  {
    id: "home",
    label: "Home",
    href: "/",
    hint: "The front page",
    icon: "home",
  },
  {
    id: "tools",
    label: "Tools",
    href: "/tools",
    hint: "Every tool on the site",
    icon: "wrench",
    indexLabel: "All tools",
    children: toolChildren,
  },
  {
    id: "rankings",
    label: "Rankings",
    href: "/rankings",
    hint: "Player and pick values",
    icon: "listOrdered",
  },
  {
    // Its own top-level section rather than a child of Tools, because it is a
    // content area with eighteen weekly pages under it rather than one thing
    // you run against your league. The hub is the head term the section exists
    // for; the weekly boards are reached from it and from each other.
    id: "waiver-wire",
    label: "Waiver Wire",
    href: "/waiver-wire",
    hint: "Who to pick up this week",
    icon: "listChecks",
  },
  {
    // The current season as a fantasy manager sees it: a content area with a
    // hub, three pages under it and one page per week, so a top-level section
    // like Waiver Wire rather than a child of Tools. The weekly pages are
    // reached from the hub and from each other.
    id: "season",
    label: "Season Pulse",
    href: "/season",
    hint: "How this season is going",
    icon: "activity",
    indexLabel: "Season overview",
    children: [
      {
        id: "/season/leaders",
        label: "Fantasy Leaders",
        href: "/season/leaders",
        hint: "Top players at each position",
        icon: "trophy",
      },
      {
        id: "/season/stats",
        label: "Season Stat Leaders",
        href: "/season/stats",
        hint: "Leaders in the main stats",
        icon: "barChart",
      },
      {
        id: "/season/weather",
        label: "Game Day Weather",
        href: "/season/weather",
        hint: "Forecasts for this week's games",
        icon: "cloudSun",
      },
    ],
  },
  {
    id: "games",
    label: "Games",
    href: "/games",
    hint: "Free games built on real data",
    icon: "gamepad",
    indexLabel: "All games",
    children: gameChildren,
  },
  {
    id: "brief",
    label: "The Beacon Brief",
    href: "/brief",
    hint: "The latest player news",
    icon: "newspaper",
  },
  {
    id: "guides",
    label: "Guides",
    href: "/guides",
    hint: "Plain-English explainers",
    icon: "book",
    indexLabel: "All guides",
    children: [
      {
        id: "/guides/fantasy-football-terms",
        label: "Fantasy Football Terms",
        href: "/guides/fantasy-football-terms",
        hint: "Every term, in plain English",
        icon: "book",
      },
      {
        id: "/guides/fantasy-football-draft-guide",
        label: "Draft Guide",
        href: "/guides/fantasy-football-draft-guide",
        hint: "How to draft, start to finish",
        icon: "layers",
      },
      {
        id: "/guides/positional-war-explained",
        label: "Positional WAR Explained",
        href: "/guides/positional-war-explained",
        hint: "Positional WAR, for beginners",
        icon: "barChart",
      },
      {
        id: "/guides/faab-strategy",
        label: "FAAB Strategy",
        href: "/guides/faab-strategy",
        hint: "How much to bid on waivers",
        icon: "calculator",
      },
      {
        id: "/guides/faab-settings-by-platform",
        label: "FAAB Settings",
        href: "/guides/faab-settings-by-platform",
        hint: "Waiver settings on every platform",
        icon: "settings",
      },
      {
        id: "/guides/idp-fantasy-football",
        label: "IDP Leagues",
        href: "/guides/idp-fantasy-football",
        hint: "Playing with individual defenders",
        icon: "shield",
      },
      {
        id: "/guides/chopped-league-strategy",
        label: "Chopped Leagues",
        href: "/guides/chopped-league-strategy",
        hint: "How to survive each week",
        icon: "swords",
      },
      {
        id: "/guides/fantasy-football-trade-guide",
        label: "Trade Guide",
        href: "/guides/fantasy-football-trade-guide",
        hint: "How to judge any trade",
        icon: "scale",
      },
      {
        id: "/guides/superflex-strategy",
        label: "Superflex Strategy",
        href: "/guides/superflex-strategy",
        hint: "Quarterbacks when everyone needs two",
        icon: "layers",
      },
      {
        id: "/guides/dynasty-strategy",
        label: "Dynasty Strategy",
        href: "/guides/dynasty-strategy",
        hint: "When to contend, when to rebuild",
        icon: "hourglass",
      },
      {
        id: "/guides/dynasty-rookie-draft",
        label: "Rookie Draft Guide",
        href: "/guides/dynasty-rookie-draft",
        hint: "What rookie picks are worth",
        icon: "graduationCap",
      },
      {
        id: "/guides/fantasy-football-playoffs",
        label: "Playoff Guide",
        href: "/guides/fantasy-football-playoffs",
        hint: "Getting ready for the title run",
        icon: "trophy",
      },
    ],
  },
  {
    id: "my-beacon",
    label: "My Beacon",
    href: "/my-beacon",
    hint: "Your saved leagues and boards",
    icon: "userCircle",
    requires: "authenticated",
    indexLabel: "Dashboard",
    children: [
      {
        id: "/my-beacon/sleeper-leagues",
        label: "Sleeper Leagues",
        href: "/my-beacon/sleeper-leagues",
        hint: "Leagues saved to your account",
        icon: "users",
      },
      {
        id: "/my-beacon/bookmarks",
        label: "Bookmarks",
        href: "/my-beacon/bookmarks",
        hint: "Pages you saved",
        icon: "bookmark",
      },
      {
        id: "/my-beacon/rankings",
        label: "My Rankings",
        href: "/my-beacon/rankings",
        hint: "Your own player order",
        icon: "layers",
      },
      {
        id: "/my-beacon/orders",
        label: "Orders",
        href: "/my-beacon/orders",
        hint: "Your reviews and receipts",
        icon: "receipt",
      },
      {
        id: "/my-beacon/membership",
        label: "Membership",
        href: "/my-beacon/membership",
        hint: "Your plan, dates and payments",
        icon: "badgeCheck",
      },
      {
        id: "/my-beacon/draft-tracker",
        label: "Draft Tracker",
        href: "/my-beacon/draft-tracker",
        hint: "Track a draft we cannot see",
        icon: "listChecks",
      },
      {
        id: "/my-beacon/profile",
        label: "Profile",
        href: "/my-beacon/profile",
        hint: "Your name and site defaults",
        icon: "badgeCheck",
      },
      {
        id: "/my-beacon/account",
        label: "Account",
        href: "/my-beacon/account",
        hint: "Sign-in details",
        icon: "settings",
      },
    ],
  },
  {
    id: "about",
    label: "About",
    href: "/about",
    hint: "Who builds FF Beacon and why",
    icon: "info",
  },
  {
    id: "admin",
    label: "Admin",
    href: "/admin",
    hint: "Run the site",
    icon: "shield",
    requires: "admin",
    indexLabel: "Overview",
    // The whole section is admin-gated above, so the children carry no
    // `requires` of their own. Order matches the old horizontal admin strip.
    children: [
      {
        id: "/admin/beacon",
        label: "Values, Rankings, & Sources",
        href: "/admin/beacon",
        hint: "Where player values come from",
        icon: "sliders",
      },
      {
        // One entry for the whole desk. The curation pages keep their
        // /admin/beacon-brief URLs (alert emails link to them), and
        // alsoActiveUnder keeps this row current while one is open.
        id: "/admin/brief-desk",
        label: "Beacon Desk",
        href: "/admin/brief-desk",
        hint: "Run the news desk",
        icon: "newspaper",
        alsoActiveUnder: ["/admin/beacon-brief"],
      },
      {
        id: "/admin/signal-check",
        label: "Signal Check",
        href: "/admin/signal-check",
        hint: "Trade grading settings",
        icon: "scale",
      },
      {
        id: "/admin/faab",
        label: "FAAB Calculator",
        href: "/admin/faab",
        hint: "Bid settings and copy",
        icon: "coins",
      },
      {
        id: "/admin/power-pulse",
        label: "Power Pulse Model",
        href: "/admin/power-pulse",
        hint: "Season forecast settings",
        icon: "activity",
      },
      {
        id: "/admin/league-blueprint",
        label: "Game Plan",
        href: "/admin/league-blueprint",
        hint: "Team grading settings",
        icon: "listChecks",
      },
      {
        id: "/admin/orders",
        label: "Orders",
        href: "/admin/orders",
        hint: "Purchases and products",
        icon: "coins",
        alsoActiveUnder: [
          "/admin/orders/products",
          "/admin/orders/coupons",
          "/admin/orders/settings",
          "/admin/orders/new",
        ],
      },
      {
        // Members, Settings and Analytics are linked inside the section.
        id: "/admin/membership",
        label: "Membership",
        href: "/admin/membership",
        hint: "Beacon Plus members",
        icon: "badgeCheck",
      },
      {
        id: "/admin/market-signals",
        label: "Market Signals",
        href: "/admin/market-signals",
        hint: "Value bands and nightly runs",
        icon: "trendingDown",
      },
      {
        id: "/admin/manager-pulse",
        label: "Manager Pulse",
        href: "/admin/manager-pulse",
        hint: "Report limits and saved reports",
        icon: "gauge",
      },
      {
        id: "/admin/draft-value",
        label: "Beacon Steals Model",
        href: "/admin/draft-value",
        hint: "Draft board settings",
        icon: "target",
      },
      {
        id: "/admin/projections",
        label: "Projection Scoreboard",
        href: "/admin/projections",
        hint: "How accurate each source is",
        icon: "barChart",
      },
      {
        id: "/admin/on-the-clock",
        label: "On The Clock Settings",
        href: "/admin/on-the-clock",
        hint: "Live draft helper settings",
        icon: "timer",
      },
      {
        id: "/admin/mock-draft",
        label: "Mock Draft Settings",
        href: "/admin/mock-draft",
        hint: "Rooms, computer picks and chat",
        icon: "users",
      },
      {
        id: "/admin/mock-draft/reports",
        label: "Mock Draft Chat Reports",
        href: "/admin/mock-draft/reports",
        hint: "Reported chat messages",
        icon: "users",
      },
      {
        id: "/admin/mock-draft/rooms",
        label: "Mock Draft Rooms",
        href: "/admin/mock-draft/rooms",
        hint: "Every room, and deleting one",
        icon: "users",
      },
      {
        id: "/admin/signal-scout",
        label: "Signal Scout",
        href: "/admin/signal-scout",
        hint: "Game activity and settings",
        icon: "radar",
      },
      {
        id: "/admin/would-you-rather",
        label: "Would You Rather",
        href: "/admin/would-you-rather",
        hint: "Trade voting game and poll",
        icon: "scale",
      },
      {
        id: "/admin/long-shot",
        label: "Long Shot",
        href: "/admin/long-shot",
        hint: "Daily puzzles and settings",
        icon: "crosshair",
      },
      {
        id: "/admin/beacon-ranker",
        label: "Beacon Ranker",
        href: "/admin/beacon-ranker",
        hint: "Rankings builder settings",
        icon: "listChecks",
      },
      {
        id: "/admin/league-relay",
        label: "League Relay",
        href: "/admin/league-relay",
        hint: "League posts to Discord",
        icon: "radio",
      },
      {
        id: "/admin/site-layout",
        label: "Site Layout",
        href: "/admin/site-layout",
        hint: "Menu and homepage order",
        icon: "listOrdered",
      },
      {
        id: "/admin/system",
        label: "System Settings",
        href: "/admin/system",
        hint: "Site-wide configuration",
        icon: "settings",
      },
      {
        id: "/admin/signal-guide",
        label: "Signal Guide",
        href: "/admin/signal-guide",
        hint: "Per-page help content",
        icon: "help",
      },
      {
        id: "/admin/crons",
        label: "Cron Logs",
        href: "/admin/crons",
        hint: "Every scheduled job run",
        icon: "history",
      },
    ],
  },
];

/**
 * Every top-level section id, in code order. `lib/site-layout/parse.test.ts`
 * holds the admin form's list of sections to this one.
 */
export const NAV_TREE_SECTION_IDS: string[] = ALL_SECTIONS.map(
  (section) => section.id,
);

/**
 * The sections one viewer can reach, in display order.
 *
 * React-cached on its arguments. The rail and the mobile drawer both need this
 * in the same render, and both are client components, so two calls means the
 * tree is serialized into the payload twice. Called with the object
 * `getNavViewer()` returns and the layout `loadSiteLayout()` returns (both
 * cached, so the same references both times) this returns the same array, and
 * the payload carries it once.
 *
 * The order is applied before the audience filter, so hiding a section from a
 * reader never shifts where the others sit relative to each other.
 */
export const buildNavTree = cache(
  (
    { isAuthenticated, isAdmin }: NavViewer,
    layout: SiteLayoutSettings,
    mockDraftOn = false,
  ): NavNode[] =>
    applyOrder(ALL_SECTIONS, layout.menu.sectionOrder, (section) => section.id)
      .filter((section) => {
        if (section.requires === "admin") return isAdmin;
        if (section.requires === "authenticated") return isAuthenticated;
        return true;
      })
      .map((section) =>
        section.id === "tools" && section.children
          ? {
              ...section,
              children: listedTools(
                applyOrder(section.children, layout.menu.toolOrder, (tool) => tool.id),
                mockDraftOn,
              ),
            }
          : section,
      )
      // The home entry reads "My Signal" for a signed-in reader while the
      // member home switch is on (CK-T134). A COPY of the node: ALL_SECTIONS
      // is a module constant shared by every request, so it is never changed.
      // The id stays "home", so the admin order and NAV_TREE_SECTION_IDS are
      // untouched.
      .map((section) => {
        if (section.id !== "home") return section;
        const label = homeNavLabel(isAuthenticated, layout.cockpit.memberHome);
        return label === section.label ? section : { ...section, label };
      }),
);
