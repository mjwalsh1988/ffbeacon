/**
 * The site layout an admin edits at /admin/site-layout, and what it falls back
 * to when nothing is stored.
 *
 * Four things, each its own list:
 *
 *   menu.sectionOrder    the top level of the navigation rail and mobile drawer
 *   menu.toolOrder       the Tools submenu, and the footer Tools column with it
 *   toolsPage.toolOrder  the sections on /tools
 *   homepage.cards       the tool cards on the homepage, in order, each with a
 *                        width, an optional tag and an optional highlight
 *
 * The defaults are the layout the site carried when this became editable
 * (2026-09-14), and migration 0282 seeds the stored row with exactly the same
 * values, so turning the feature on changed nothing a reader could see.
 *
 * Client-safe on purpose: the admin form imports the catalogs below to draw its
 * selects. Nothing here touches the database.
 */

import { TOOL_CATALOG, type ToolHref } from "@/lib/tools-catalog";

/** Every tool, in the catalog's own order. */
export const TOOL_HREFS: readonly ToolHref[] = TOOL_CATALOG.map((tool) => tool.href);

/** A tool's full name, for the admin form. */
export const TOOL_TITLES: Record<ToolHref, string> = Object.fromEntries(
  TOOL_CATALOG.map((tool) => [tool.href, tool.title]),
) as Record<ToolHref, string>;

/**
 * The top-level sections of the navigation, by the ids `lib/nav-tree.ts` gives
 * them. `lib/site-layout/parse.test.ts` fails if the two ever disagree.
 */
export const NAV_SECTION_IDS = [
  "home",
  "tools",
  "rankings",
  "waiver-wire",
  "season",
  "games",
  "brief",
  "guides",
  "my-beacon",
  "about",
  "admin",
] as const;

export type NavSectionId = (typeof NAV_SECTION_IDS)[number];

/**
 * What the admin form calls each section. The two gated sections say who sees
 * them, because an admin reordering the menu sees all nine and a signed-out
 * reader sees seven.
 */
export const NAV_SECTION_LABELS: Record<NavSectionId, string> = {
  home: "Home",
  tools: "Tools",
  rankings: "Rankings",
  "waiver-wire": "Waiver Wire",
  season: "Season Pulse",
  games: "Games",
  brief: "The Beacon Brief",
  guides: "Guides",
  "my-beacon": "My Beacon (signed-in readers only)",
  about: "About",
  admin: "Admin (admins only)",
};

/** The color a tag's pill is filled with. */
export type ToolBadgeTone = "beacon" | "cyan" | "green" | "amber";

/** The icon inside a tag's pill. Resolved to a component in components/tool-badge.tsx. */
export type ToolBadgeIcon =
  | "flame"
  | "sparkles"
  | "zap"
  | "refresh"
  | "flask"
  | "alarm"
  | "trophy"
  | "graduation"
  | "star";

export type ToolBadgeDefinition = {
  label: string;
  tone: ToolBadgeTone;
  icon: ToolBadgeIcon;
  /** When an admin would reach for it. Shown in the form, never on the site. */
  use: string;
};

/**
 * Every tag a homepage card can carry. The first three are the ones the site
 * has used; the rest follow the football calendar. Adding one is a new entry
 * here and nothing else.
 */
export const TOOL_BADGES = {
  "new-tool": {
    label: "New tool",
    tone: "cyan",
    icon: "sparkles",
    use: "A tool that has just launched.",
  },
  "new-features": {
    label: "New features",
    tone: "green",
    icon: "zap",
    use: "An existing tool that has grown.",
  },
  "draft-season": {
    label: "Draft season",
    tone: "beacon",
    icon: "flame",
    use: "The seasonal push for the draft room, July to early September.",
  },
  "rookie-drafts": {
    label: "Rookie drafts",
    tone: "cyan",
    icon: "graduation",
    use: "Dynasty rookie draft season, spring into summer.",
  },
  "trade-deadline": {
    label: "Trade deadline",
    tone: "amber",
    icon: "alarm",
    use: "The weeks before most leagues lock trades.",
  },
  "playoff-push": {
    label: "Playoff push",
    tone: "beacon",
    icon: "trophy",
    use: "The last weeks of the regular season and the fantasy playoffs.",
  },
  updated: {
    label: "Updated",
    tone: "green",
    icon: "refresh",
    use: "A smaller change than New features: a fix or a refresh.",
  },
  beta: {
    label: "Beta",
    tone: "amber",
    icon: "flask",
    use: "Live, but still being tuned.",
  },
  popular: {
    label: "Popular",
    tone: "beacon",
    icon: "star",
    use: "Whatever readers are opening most right now.",
  },
} as const satisfies Record<string, ToolBadgeDefinition>;

export type ToolBadgeKey = keyof typeof TOOL_BADGES;

export const TOOL_BADGE_KEYS = Object.keys(TOOL_BADGES) as ToolBadgeKey[];

/** The stored name of a highlighted tile's accent. The keys are saved values and stay as they are. */
export const HIGHLIGHT_COLORS = ["purple", "cyan", "green", "amber"] as const;

export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export const HIGHLIGHT_LABELS: Record<HighlightColor, string> = {
  purple: "Purple",
  cyan: "Cyan",
  green: "Green",
  amber: "Amber",
};

/**
 * The highlight a tag suggests when an admin switches the highlight on. Only a
 * suggestion: the color is still its own choice afterwards.
 */
export const TONE_TO_HIGHLIGHT: Record<ToolBadgeTone, HighlightColor> = {
  beacon: "purple",
  cyan: "cyan",
  green: "green",
  amber: "amber",
};

/**
 * How much of a homepage row a card takes, in thirds of the row: 1 is one of
 * three columns, 1.5 is HALF the row (two cards side by side), 2 is two of
 * three columns, 3 is the full row. From `md` the grid runs on six tracks so a
 * half is exact (a third spans 2, a half 3, two thirds 4, the row 6). From
 * `sm` it is two columns, where a third or a half takes one and anything wider
 * takes both, and every card is full width on a phone.
 */
export const CARD_WIDTHS = [1, 1.5, 2, 3] as const;

export type CardWidth = (typeof CARD_WIDTHS)[number];

export const CARD_WIDTH_LABELS: Record<CardWidth, string> = {
  1: "One column (a third)",
  1.5: "Half row",
  2: "Two columns",
  3: "Full row",
};

export type HomepageToolCard = {
  href: ToolHref;
  width: CardWidth;
  badge: ToolBadgeKey | null;
  highlight: HighlightColor | null;
};

export type SiteLayoutSettings = {
  menu: {
    sectionOrder: NavSectionId[];
    toolOrder: ToolHref[];
  };
  toolsPage: {
    toolOrder: ToolHref[];
  };
  homepage: {
    cards: HomepageToolCard[];
    /**
     * The Team Blueprint feature strip under the homepage hero (Team
     * Blueprint plan 20.2). Switchable here so it can be retired without a
     * deploy.
     */
    blueprintStrip: { enabled: boolean };
  };
  /**
   * The cockpit switches (docs/cockpit/cockpit-build-spec.md, D10). Each stage
   * of the cockpit ships dark behind one of these and an admin turns it on at
   * /admin/site-layout. All five default to off, and a stored row written
   * before a switch existed reads it as off.
   */
  cockpit: CockpitSwitches;
};

/** The cockpit switches by key, so the form and the parser share one list. */
export const COCKPIT_SWITCH_KEYS = [
  "memberHome",
  "leagueJobs",
  "draftTab",
  "oneBuilder",
  "attentionList",
] as const;

export type CockpitSwitchKey = (typeof COCKPIT_SWITCH_KEYS)[number];

export type CockpitSwitches = Record<CockpitSwitchKey, boolean>;

/** What the admin form calls each switch, and what turning it on does. */
export const COCKPIT_SWITCH_LABELS: Record<CockpitSwitchKey, { label: string; note: string }> = {
  memberHome: {
    label: "Member home",
    note: "A signed-in reader who opens the home page sees their leagues in place of the marketing page.",
  },
  leagueJobs: {
    label: "League jobs",
    note: "A league's sections are grouped under This week, Waivers, Trade Builder, League and My team.",
  },
  draftTab: {
    label: "Draft tab",
    note: "A league that is waiting to draft or drafting shows a Draft job that opens the draft room. It has no menu link while League jobs is off.",
  },
  oneBuilder: {
    label: "One trade builder",
    note: "The trade calculator and the Trade Ideas build mode use the shared builder. Off: both pages are what they were before.",
  },
  attentionList: {
    label: "Attention list",
    note: "The member home shows a Needs your attention list above the leagues. It has no effect while Member home is off.",
  },
};

const IN_SEASON_TOOL_ORDER: ToolHref[] = [
  "/tools/league-pulse",
  "/tools/trade-calculator",
  "/tools/who-should-i-start",
  "/tools/faab",
  "/tools/manager-pulse",
  "/tools/on-the-clock",
  "/tools/custom-rankings",
  "/tools/free-agent-finder",
];

export const DEFAULT_SITE_LAYOUT: SiteLayoutSettings = {
  menu: {
    sectionOrder: [...NAV_SECTION_IDS],
    toolOrder: [...IN_SEASON_TOOL_ORDER],
  },
  toolsPage: {
    toolOrder: [...IN_SEASON_TOOL_ORDER],
  },
  homepage: {
    blueprintStrip: { enabled: true },
    cards: [
      { href: "/tools/league-pulse", width: 1, badge: "new-features", highlight: "green" },
      { href: "/tools/trade-calculator", width: 1, badge: null, highlight: null },
      { href: "/tools/who-should-i-start", width: 1, badge: "new-features", highlight: "green" },
      { href: "/tools/faab", width: 1, badge: null, highlight: null },
      { href: "/tools/manager-pulse", width: 1, badge: "new-tool", highlight: "cyan" },
      { href: "/tools/on-the-clock", width: 1, badge: null, highlight: null },
      { href: "/tools/custom-rankings", width: 1, badge: "new-tool", highlight: "cyan" },
      { href: "/tools/free-agent-finder", width: 1, badge: null, highlight: null },
    ],
  },
  cockpit: {
    memberHome: false,
    leagueJobs: false,
    draftTab: false,
    oneBuilder: false,
    attentionList: false,
  },
};

/** A card for a tool the stored row has never heard of: plain, one column. */
export function plainCard(href: ToolHref): HomepageToolCard {
  return { href, width: 1, badge: null, highlight: null };
}
