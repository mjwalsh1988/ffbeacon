export const SITE = {
  name: "FF Beacon",
  shortName: "Beacon",
  tagline: "Your signal through the fantasy noise.",
  /** Brand mission blurb for the footer About column. Focuses on the community
   * and the welcome, not on specific tools. Keep it under ~30 words so it sits
   * comfortably alongside the other footer columns. */
  about:
    "Fantasy football for everyone. We're building a welcoming, supportive community where every manager belongs, whether you're new to the game, a lifelong veteran, or playing by ear.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://ffbeacon.com",
  author: {
    name: "Michael",
    /**
     * The full legal name, used ONLY where a contract or a privacy notice has to
     * name a real party: the Terms of Service and the Privacy Policy. Everywhere
     * else on the site the byline is the first name, which is the voice the
     * product is written in. A binding agreement with a first name in it is
     * harder to enforce, so the two are kept apart rather than one being
     * promoted over the other.
     */
    legalName: "Michael Walsh",
    bylineHref: "/author/michael",
  },
  /** Where legal notices, privacy requests and data-deletion requests land. */
  legalContactEmail: "michael@ffbeacon.com",
  /** Whose law governs the Terms, and where a dispute is heard. */
  governingState: "Indiana",
};

import type { Route } from "next";

/** A second-level navigation entry rendered inside a parent's dropdown
 * (desktop) and as an indented sub-link (mobile). */
export type NavChild = {
  label: string;
  href: Route;
  /** Short plain-language summary shown under the label in the dropdown. */
  description: string;
};

/** A top-level navigation entry. When `children` is present the desktop
 * header renders it as an accessible disclosure dropdown and the mobile
 * menu surfaces the children as indented sub-links. */
export type NavItem = {
  label: string;
  href: Route;
  children?: NavChild[];
  /** Label for the dropdown's index-page entry (the row that links to
   * `href` itself, above the children). Defaults to "All tools" in
   * NavDropdown for backward compatibility when omitted. */
  overviewLabel?: string;
  /** Description line for the dropdown's index-page entry. Defaults to
   * "See every tool on one page" in NavDropdown when omitted. */
  overviewDescription?: string;
};

/** Every tool on the site, in display order. Single source of truth shared
 * by the navigation rail (via lib/nav-tree.ts) and the footer Tools column.
 * Keep descriptions short and jargon-free. */
// This is the DEFAULT order, and the labels. The live order is edited at
// /admin/site-layout (lib/site-layout), which reorders these entries in the
// rail, the mobile drawer and the footer Tools column; the code order is what
// renders if that setting cannot be read, and lib/site-layout/parse.test.ts
// holds it equal to the stored default. Rankings Board is intentionally not
// listed here (it is its own top-level nav item).
export const TOOLS_NAV: NavChild[] = [
  {
    label: "Sleeper League Pulse",
    href: "/tools/league-pulse",
    description: "Rosters, rankings and trades for your leagues",
  },
  {
    // The menu label is the job, not the product name: nobody looking for a
    // trade calculator searches for "Signal Check". The brand name stays in the
    // hint under it, and on the tool's own page.
    label: "Trade Calculator",
    href: "/tools/trade-calculator",
    description: "Signal Check grades any trade",
  },
  {
    label: "Start / Sit",
    href: "/tools/who-should-i-start",
    description: "Lineup help from Beacon Breakdown",
  },
  {
    label: "FAAB Calculator",
    href: "/tools/faab",
    description: "How much to bid on waivers",
  },
  {
    label: "Manager Pulse",
    href: "/tools/manager-pulse",
    description: "Scout any manager before you offer",
  },
  {
    label: "On The Clock",
    href: "/tools/on-the-clock",
    description: "Live Sleeper draft helper",
  },
  {
    // Every reader drops this while the mock draft switch is off (lib/listed-tools.ts).
    label: "Mock Draft",
    href: "/tools/mock-draft",
    description: "Live dynasty startup drafts",
  },
  {
    // The job in the label, the brand in the hint, the Trade Calculator split.
    label: "Rankings Builder",
    href: "/tools/custom-rankings",
    description: "Make your own with Beacon Ranker",
  },
  {
    label: "Free Agent Finder",
    href: "/tools/free-agent-finder",
    description: "See where a player is available",
  },
];

/** Every game on the site, in display order. Single source of truth shared
 * by the navigation rail (via lib/nav-tree.ts) and the footer Games column.
 * Keep descriptions short and jargon-free. */
export const GAMES_NAV: NavChild[] = [
  {
    label: "Signal Scout",
    href: "/games/signal-scout",
    description: "Guess the mystery player",
  },
  {
    label: "Would You Rather?",
    href: "/games/would-you-rather",
    description: "Vote on real trades",
  },
  {
    label: "Long Shot",
    href: "/games/long-shot",
    description: "Daily game where rare answers win",
  },
];

/** A destination the site search can match on the client. Tools and top-level
 * pages are a tiny fixed set, so the header search filters this list locally
 * instead of hitting the DB for them. `keywords` broadens what a label matches
 * (for example "trade" -> Signal Check). Keep keywords lowercase. */
export type SearchableTool = {
  label: string;
  href: Route;
  description: string;
  keywords: string[];
};

/** Tools + primary destinations, in the order the search palette lists them.
 * Descriptions track TOOLS_NAV closely but are not required to match it: the
 * nav hint carries the brand name for a reader who only sees "Trade Calculator"
 * in the menu, and a search result already shows the fuller label. */
export const SEARCHABLE_TOOLS: SearchableTool[] = [
  {
    label: "Rankings Board",
    href: "/rankings",
    description: "Full player and pick rankings for every format",
    keywords: ["rankings", "board", "values", "tiers", "adp"],
  },
  {
    label: "Signal Check Trade Calculator",
    href: "/tools/trade-calculator",
    description: "Grade any trade with the Beacon Verdict",
    keywords: [
      "trade",
      "grade",
      "calculator",
      "trade calculator",
      "fantasy football trade calculator",
      "analyzer",
      "trade analyzer",
      "verdict",
      "signal check",
    ],
  },
  {
    label: "Start / Sit (Beacon Breakdown)",
    href: "/tools/who-should-i-start",
    description: "Beacon Breakdown: who should I start this week",
    keywords: [
      "start",
      "sit",
      "who should i start",
      "who do i start",
      "start sit",
      "start or sit",
      "lineup",
      "compare",
      "comparison",
      "versus",
      "vs",
      "player",
      "breakdown",
      "head to head",
    ],
  },
  {
    label: "On The Clock",
    href: "/tools/on-the-clock",
    description: "Live Sleeper draft helper",
    keywords: ["draft", "sleeper", "board", "pick", "live"],
  },
  {
    label: "Mock Draft",
    href: "/tools/mock-draft",
    description: "Live dynasty startup drafts",
    keywords: ["mock", "mock draft", "startup", "practice draft"],
  },
  {
    label: "Rankings Builder (Beacon Ranker)",
    href: "/tools/custom-rankings",
    description: "Build your own rankings two players at a time",
    keywords: [
      "custom rankings",
      "rankings builder",
      "tier list",
      "cheat sheet",
      "draft board",
      "rank players",
      "make your own rankings",
      "my rankings",
      "beacon ranker",
    ],
  },
  {
    label: "Sleeper League Pulse",
    href: "/tools/league-pulse",
    description: "Sync and analyze your Sleeper leagues",
    keywords: ["league", "sleeper", "sync", "power rankings", "transactions"],
  },
  {
    label: "Manager Pulse",
    href: "/tools/manager-pulse",
    description: "Scout any manager before you offer",
    keywords: [
      "manager",
      "owner",
      "scout",
      "history",
      "tendencies",
      "who",
      "opponent",
      "trade partner",
    ],
  },
  {
    label: "FAAB Calculator",
    href: "/tools/faab",
    description: "Recommended waiver bid ranges",
    keywords: ["faab", "waiver", "bid", "budget", "add"],
  },
  {
    label: "Guillotine FAAB Calculator",
    href: "/tools/faab/guillotine",
    description: "What to bid in a chopped or guillotine league",
    keywords: ["guillotine", "chopped", "chop", "death league", "knockout", "survive"],
  },
  {
    label: "Waiver Wire",
    href: "/waiver-wire",
    description: "Who to add this week, and what to bid",
    keywords: [
      "waiver",
      "waivers",
      "waiver wire",
      "wire",
      "adds",
      "pickups",
      "free agents",
      "claim",
      "priority",
    ],
  },
  {
    label: "Season Pulse",
    href: "/season",
    description: "This season in fantasy: leaders, ranks, results and weather",
    keywords: ["season", "stats", "leaders", "points", "positional rank", "results", "scores", "recap", "pulse"],
  },
  {
    label: "Fantasy Leaders",
    href: "/season/leaders",
    description: "Every player's fantasy points and rank at his position",
    keywords: ["leaders", "points leaders", "rank", "positional rank", "top scorers", "scoring leaders"],
  },
  {
    label: "IDP Rankings",
    href: "/rankings/idp",
    description: "Every defender ranked for the rest of the season",
    keywords: ["idp", "defender", "defenders", "linebacker", "defensive back", "defensive line", "dl", "lb", "db", "tackles", "sacks"],
  },
  {
    label: "Season Stat Leaders",
    href: "/season/stats",
    description: "Yards, touchdowns, targets, carries and snap share",
    keywords: ["stats", "stat leaders", "targets", "carries", "snaps", "snap share", "target share", "yards", "touchdowns", "points allowed"],
  },
  {
    label: "Game Day Weather",
    href: "/season/weather",
    description: "This week's forecast for every game, read for fantasy",
    keywords: ["weather", "forecast", "wind", "rain", "snow", "dome", "roof"],
  },
  {
    label: "Free Agent Finder",
    href: "/tools/free-agent-finder",
    description: "Is he free in any of your leagues?",
    keywords: ["free agent", "finder", "available", "unowned", "leagues", "search"],
  },
  {
    label: "Signal Scout",
    href: "/games/signal-scout",
    description: "Decode the profile. Find the player.",
    keywords: [
      "game",
      "games",
      "guess",
      "mystery",
      "player",
      "scout",
      "clues",
      "trivia",
    ],
  },
  {
    label: "Would You Rather?",
    href: "/games/would-you-rather",
    description: "Two sides of a real trade. One vote.",
    keywords: [
      "game",
      "games",
      "would you rather",
      "vote",
      "poll",
      "trade",
      "trades",
      "who won",
      "wyr",
    ],
  },
  {
    label: "Long Shot",
    href: "/games/long-shot",
    description: "Five prompts. Rare answers win.",
    keywords: ["game", "games", "daily", "trivia", "long shot", "rare", "prompts"],
  },
  {
    label: "Games",
    href: "/games",
    description: "Free fantasy football games built on real data",
    keywords: ["games", "play", "fun", "arcade"],
  },
  {
    label: "The Beacon Brief",
    href: "/brief",
    description: "Fantasy football news, injuries, and transactions",
    keywords: ["news", "brief", "articles", "injuries", "transactions", "blog"],
  },
  {
    label: "Guides",
    href: "/guides",
    description: "Plain-English fantasy football explainers",
    keywords: ["guides", "learn", "help", "how to", "strategy"],
  },
  {
    label: "Fantasy Football Terms",
    href: "/guides/fantasy-football-terms",
    description: "Glossary of every fantasy term, in plain English",
    keywords: [
      "terms",
      "glossary",
      "definitions",
      "jargon",
      "abbreviations",
      "ppr",
      "superflex",
      "faab",
      "adp",
      "what does",
      "meaning",
    ],
  },
  {
    label: "Positional WAR Explained",
    href: "/guides/positional-war-explained",
    description:
      "What Positional WAR means in fantasy football, in plain English",
    keywords: [
      "war",
      "positional war",
      "wins above replacement",
      "scarcity",
      "positional scarcity",
      "replacement level",
      "value over replacement",
    ],
  },
  {
    label: "FAAB Strategy",
    href: "/guides/faab-strategy",
    description: "How much to bid on the waiver wire, and when to spend it all",
    keywords: [
      "faab",
      "faab strategy",
      "waiver wire",
      "waivers",
      "bidding",
      "how much to bid",
      "budget",
      "free agent",
    ],
  },
  {
    label: "Chopped Leagues",
    href: "/guides/chopped-league-strategy",
    description:
      "Chopped, guillotine, death and knockout leagues: drafting, surviving and bidding",
    keywords: [
      "chopped",
      "chopped league",
      "chopped league strategy",
      "guillotine",
      "guillotine league",
      "guillotine league strategy",
      "death league",
      "knockout league",
      "eliminator",
      "chop classic",
      "elimination league",
      "lowest score eliminated",
    ],
  },
  {
    label: "IDP Leagues",
    href: "/guides/idp-fantasy-football",
    description: "IDP scoring, positions and strategy for leagues that start real defenders",
    keywords: [
      "idp",
      "idp fantasy football",
      "idp scoring",
      "individual defensive player",
      "defensive player",
      "linebacker",
      "linebackers",
      "defensive lineman",
      "defensive back",
    ],
  },
  {
    label: "Trade Guide",
    href: "/guides/fantasy-football-trade-guide",
    description: "How to judge any fantasy football trade before you send it",
    keywords: [
      "trade",
      "trades",
      "trade guide",
      "trade tips",
      "trade advice",
      "trade strategy",
      "buy low",
      "sell high",
      "2 for 1",
      "consolidation",
      "trade deadline",
      "is this trade fair",
    ],
  },
  {
    label: "Superflex Strategy",
    href: "/guides/superflex-strategy",
    description:
      "How to draft, roster and trade quarterbacks in a superflex league",
    keywords: [
      "superflex",
      "superflex strategy",
      "2qb",
      "two quarterback",
      "how many qbs",
      "quarterback",
      "qb",
      "te premium",
      "tep",
      "superflex draft",
    ],
  },
  {
    label: "Dynasty Strategy",
    href: "/guides/dynasty-strategy",
    description: "When to contend and when to rebuild in a dynasty league",
    keywords: [
      "dynasty",
      "dynasty strategy",
      "rebuild",
      "contend",
      "contender",
      "win now",
      "age curve",
      "rookie picks",
      "rookie draft",
      "startup",
      "taxi squad",
    ],
  },
  {
    label: "Rookie Draft Guide",
    href: "/guides/dynasty-rookie-draft",
    description: "How dynasty rookie drafts work, and what every rookie pick is worth",
    keywords: [
      "rookie draft",
      "dynasty rookie draft",
      "rookie draft strategy",
      "rookie picks",
      "rookie pick value",
      "pick values",
      "hit rate",
      "draft capital",
      "landing spot",
      "offseason",
      "linear draft",
      "trade picks",
    ],
  },
  {
    label: "Playoff Guide",
    href: "/guides/fantasy-football-playoffs",
    description:
      "Playoff odds, the trade deadline, playoff schedules and lineups",
    keywords: [
      "playoffs",
      "playoff",
      "playoff odds",
      "fantasy playoffs",
      "playoff schedule",
      "tiebreaker",
      "points for",
      "all-play",
      "all play",
      "luck",
      "league median",
      "bye",
      "seeding",
      "trade deadline",
      "buy or sell",
      "toilet bowl",
      "consolation",
    ],
  },
];

/** Footer-link shape. `disabled` links render as a non-interactive
 * placeholder (the destination doesn't exist yet) so we don't ship broken
 * navigation. Swap to `disabled: false` (or drop the flag) once the page lands. */
export type FooterLink = {
  label: string;
  href: string;
  disabled?: boolean;
};

export const FOOTER_COLUMNS: Array<{
  heading: string;
  links: FooterLink[];
  /** Reordered to the main menu's tool order from /admin/site-layout. */
  followsMenuToolOrder?: true;
  /** Where the footer inserts the published guide links, as an index into `links`. */
  guidesAt?: number;
}> = [
  {
    heading: "Tools",
    // The same entries as TOOLS_NAV, so the footer cannot list a tool the menu
    // does not, and in the menu's admin-edited order (components/site-footer.tsx).
    // Rankings Board used to be appended here; it is a reference board rather
    // than something you operate on your own league, so it now sits under Learn
    // beside the guides.
    links: TOOLS_NAV.map(({ label, href }) => ({ label, href })),
    followsMenuToolOrder: true,
  },
  {
    heading: "Games",
    links: [
      { label: "All Games", href: "/games" },
      { label: "Signal Scout", href: "/games/signal-scout" },
      { label: "Would You Rather?", href: "/games/would-you-rather" },
      { label: "Long Shot", href: "/games/long-shot" },
    ],
  },
  {
    heading: "Learn",
    // The guides are NOT listed here. components/site-footer.tsx splices in
    // footerGuideLinks() from lib/guides/published.ts at `guidesAt`: the
    // glossary, the newest few guides and an "All N guides" link, so a new
    // guide reaches the footer by being registered and never needs an edit
    // here. It is read in the footer rather than imported into this file
    // because this module ships to the client and the register pulls in the
    // whole glossary for its term count.
    links: [
      { label: "The Beacon Brief", href: "/brief" },
      { label: "How FF Beacon Works", href: "/guides/how-ff-beacon-works" },
      // Rankings Board moved here from Tools: it is something you read rather
      // than something you run against your own league.
      { label: "Rankings Board", href: "/rankings" },
      { label: "Players", href: "/players" },
      // The season hub and its weather page: both are read, not run.
      { label: "Season Pulse", href: "/season" },
      { label: "Game Day Weather", href: "/season/weather" },
    ],
    guidesAt: 1,
  },
  {
    heading: "Site",
    links: [
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
      { label: "Author", href: "/author/michael" },
      { label: "Editorial Policy", href: "/editorial-policy" },
      // The header's Donate button is the fast path; this is the one people can
      // find again later, and the one that survives being pasted into a message.
      { label: "Donate", href: "/donate" },
      { label: "Terms of Service", href: "/terms" },
      { label: "Privacy Policy", href: "/privacy" },
    ],
  },
];

/**
 * Social profiles shown as icons in the footer About column. The Discord
 * link points at the internal /join redirect so the shareable URL on
 * marketing posts is `ffbeacon.com/join` rather than the raw invite, since the
 * route serves an OG-branded landing page and then forwards the visitor.
 */
export const SOCIAL_LINKS: Array<{
  label: "Instagram" | "X" | "TikTok" | "YouTube" | "Discord";
  href: string;
  /** Whether the link opens in a new tab. The footer renderer reads this
   * flag to set target="_blank" + rel="noopener noreferrer" and to append
   * "(opens in new tab)" to the aria-label. Discord is internal (/join)
   * but still opens in a new tab so visitors don't lose their FF Beacon
   * session when they go grab the invite. */
  external: boolean;
  /** Hide the actual navigation while the social account isn't claimed yet. */
  disabled?: boolean;
}> = [
  { label: "Discord", href: "/join", external: true },
  { label: "X", href: "https://x.com/ffbeacon", external: true },
  { label: "TikTok", href: "https://tiktok.com/@ffbeacon", external: true },
  {
    label: "YouTube",
    href: "https://www.youtube.com/@FFBeacon",
    external: true,
  },
  {
    label: "Instagram",
    href: "https://instagram.com/ffbeacon",
    external: true,
  },
];

export const POSITIONS = ["QB", "RB", "WR", "TE", "K", "DEF"] as const;
export type Position = (typeof POSITIONS)[number];

/**
 * The six offensive positions, under a name that says why a surface uses them.
 * The same array as POSITIONS: every surface that must stay six (rankings,
 * draft tools, value sources) reads this so a later widening is deliberate.
 */
export const OFFENSE_POSITIONS = POSITIONS;
export type OffensePosition = (typeof OFFENSE_POSITIONS)[number];

/** True for one of the six offensive positions; narrows the type. */
export function isOffensePosition(position: string | null | undefined): position is OffensePosition {
  return !!position && (OFFENSE_POSITIONS as readonly string[]).includes(position);
}

/** Sleeper's three individual defensive player positions. */
export const IDP_POSITIONS = ["DL", "LB", "DB"] as const;
export type IdpPosition = (typeof IDP_POSITIONS)[number];

/**
 * True for an individual defensive player (DL, LB, DB). The team defense (DEF)
 * is NOT a defender in this sense: it is scored and valued like an offensive
 * position. The one place this question is answered.
 */
export function isDefender(position: string | null | undefined): boolean {
  if (!position) return false;
  return (IDP_POSITIONS as readonly string[]).includes(position.toUpperCase());
}

/**
 * Every label a defender can carry, from Sleeper's roster data or anyone
 * else's, folded to the three IDP positions. Sleeper's fantasy_positions
 * already say DL, LB or DB; its raw NFL `position` says DE, OLB, CB and the
 * like. The ONE copy of this folding: the players sync writes through it and
 * the IDP guide reads through it.
 */
const DEFENDER_LABELS: Readonly<Record<string, IdpPosition>> = {
  DL: "DL",
  DE: "DL",
  DT: "DL",
  NT: "DL",
  EDGE: "DL",
  LB: "LB",
  ILB: "LB",
  OLB: "LB",
  MLB: "LB",
  DB: "DB",
  CB: "DB",
  S: "DB",
  FS: "DB",
  SS: "DB",
};

/** Every label foldDefenderPosition recognizes, upper case, for a query filter. */
export const DEFENDER_POSITION_LABELS: readonly string[] = Object.keys(DEFENDER_LABELS);

/** DL, LB or DB for any defender label (case-insensitive), null for anyone else. */
export function foldDefenderPosition(position: string | null | undefined): IdpPosition | null {
  return DEFENDER_LABELS[(position ?? "").toUpperCase()] ?? null;
}

const POSITION_NOUNS: Record<string, { singular: string; plural: string }> = {
  QB: { singular: "quarterback", plural: "quarterbacks" },
  RB: { singular: "running back", plural: "running backs" },
  WR: { singular: "wide receiver", plural: "wide receivers" },
  TE: { singular: "tight end", plural: "tight ends" },
  K: { singular: "kicker", plural: "kickers" },
  DEF: { singular: "team defense", plural: "team defenses" },
  DL: { singular: "defensive lineman", plural: "defensive linemen" },
  LB: { singular: "linebacker", plural: "linebackers" },
  DB: { singular: "defensive back", plural: "defensive backs" },
};

/**
 * The short forms some surfaces use on purpose ("the last startable receiver",
 * "stream a defense"). Kept here, beside the full forms, so a surface that
 * wants the short word still reads it from the one map.
 */
const SHORT_POSITION_NOUNS: Record<string, { singular: string; plural: string }> = {
  WR: { singular: "receiver", plural: "receivers" },
  DEF: { singular: "defense", plural: "defenses" },
};

export type PositionNounForm = "singular" | "plural";
export type PositionNounStyle = "full" | "short";

/**
 * The English word for a position, for prose and accessible names. The ONE
 * copy: every "QB" to "quarterback" map in the site delegates here. Anything
 * it does not know (OL, LS, an unfamiliar slot) comes back as its own code.
 * "short" gives "receiver" and "defense"; every other position has one word.
 */
export function positionNoun(
  position: string | null | undefined,
  form: PositionNounForm = "singular",
  style: PositionNounStyle = "full",
): string {
  if (!position) return "";
  const key = position.toUpperCase();
  const entry = (style === "short" ? SHORT_POSITION_NOUNS[key] : undefined) ?? POSITION_NOUNS[key];
  return entry ? entry[form] : position;
}

/** The same word as a heading, first letter capitalized: "Running backs". */
export function positionHeading(
  position: string | null | undefined,
  form: PositionNounForm = "plural",
  style: PositionNounStyle = "full",
): string {
  const noun = positionNoun(position, form, style);
  return noun.length === 0 ? noun : noun[0].toUpperCase() + noun.slice(1);
}

/**
 * A code-to-word map built from positionNoun, for a surface that indexes by
 * position. `short` is true for every position or a list of the positions
 * that take the short word (["DEF"] keeps "wide receiver" and says "defense").
 */
export function positionNounMap<T extends string>(
  positions: readonly T[],
  opts: { form?: PositionNounForm; short?: boolean | readonly string[]; heading?: boolean } = {},
): Record<T, string> {
  const form = opts.form ?? "singular";
  const out = {} as Record<T, string>;
  for (const position of positions) {
    const short = opts.short === true || (Array.isArray(opts.short) && opts.short.includes(position));
    const style: PositionNounStyle = short ? "short" : "full";
    out[position] = opts.heading
      ? positionHeading(position, form, style)
      : positionNoun(position, form, style);
  }
  return out;
}

export const DEFAULT_FORMAT_SLUG = "redraft-ppr-std";

// NOTE: the default data source is no longer a hardcoded constant. It lives in
// source_registry.is_default (admin-editable on /admin/beacon/sources) and is
// resolved via pickDefaultSource() in lib/source.ts. See migration 0053.
