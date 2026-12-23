import { RANKINGS_HUB_HREF } from "@/lib/rankings-hub";
import { formatPhraseFromSlug } from "@/lib/rankings-formats";

/**
 * Breadcrumbs for every route on the site, derived from the pathname.
 *
 * The bar that shows these sits in the app shell, above every page, so a
 * per-page breadcrumb prop would mean touching ninety pages and would still
 * drift the first time someone added a route. Instead the trail is computed
 * from the URL: known path prefixes get a written label from ROUTE_LABELS, and
 * anything left over (a player slug, an article slug, a Sleeper league id) is
 * turned back into words by `humanizeSegment`.
 *
 * Pages that already know a better label than the slug can pass one in through
 * the shell's `crumbLabel` prop, which replaces the final crumb. That is the
 * only override, and it exists because "Ja'Marr Chase" reads better than
 * "Ja Marr Chase".
 *
 * The home node is the FF Beacon logo and is rendered by the bar itself, so
 * the trail returned here never includes it.
 */

/** One node in the trail. The last node is the current page and is not a link. */
export type Crumb = { label: string; href?: string };

/**
 * Written labels for path prefixes we know about. Keyed by the full path so a
 * segment can read differently depending on where it appears ("player" under
 * /brief is a filter, not a profile).
 */
const ROUTE_LABELS: Record<string, string> = {
  "/about": "About",
  "/admin": "Admin",
  "/author": "Authors",
  "/author/michael": "Michael",
  "/brief": "The Beacon Brief",
  "/brief/category": "Categories",
  "/brief/editions": "Editions",
  "/brief/player": "Players",
  "/brief/tag": "Tags",
  "/brief/team": "Teams",
  "/games": "Games",
  "/games/signal-scout": "Signal Scout",
  "/games/would-you-rather": "Would You Rather?",
  "/guides": "Guides",
  "/guides/fantasy-football-terms": "Fantasy Football Terms",
  "/guides/fantasy-football-draft-guide": "Draft Guide",
  "/guides/how-ff-beacon-works": "How FF Beacon Works",
  "/guides/positional-war-explained": "Positional WAR Explained",
  "/guides/faab-strategy": "FAAB Strategy",
  "/guides/chopped-league-strategy": "Chopped Leagues",
  "/guides/idp-fantasy-football": "IDP Leagues",
  "/guides/fantasy-football-trade-guide": "Trade Guide",
  "/guides/superflex-strategy": "Superflex Strategy",
  "/guides/dynasty-strategy": "Dynasty Strategy",
  "/guides/dynasty-rookie-draft": "Rookie Draft Guide",
  "/guides/fantasy-football-playoffs": "Playoff Guide",
  "/join": "Join the Discord",
  "/login": "Sign in",
  "/my-beacon": "My Beacon",
  "/my-beacon/account": "Account",
  "/my-beacon/bookmarks": "Bookmarks",
  "/my-beacon/draft-tracker": "Draft Tracker",
  "/my-beacon/draft-tracker/new": "Set up a draft",
  "/my-beacon/profile": "Profile",
  "/my-beacon/rankings": "Rankings Boards",
  "/my-beacon/beacon-profile": "Beacon Profile",
  "/my-beacon/beacon-profile/handle": "Handle",
  "/my-beacon/beacon-profile/identity": "Identity",
  "/my-beacon/beacon-profile/layout": "Layout",
  "/my-beacon/beacon-profile/showcase": "Showcase",
  "/my-beacon/beacon-profile/visibility": "Visibility",
  "/my-beacon/beacon-profile/wall": "Wall",
  "/my-beacon/sleeper-leagues": "Sleeper Leagues",
  "/players": "Players",
  "/privacy": "Privacy Policy",
  "/rankings": "Rankings",
  "/rankings/community": "Community",
  "/rankings/idp": "IDP Rankings",
  "/terms": "Terms of Service",
  "/tools": "Tools",
  "/tools/custom-rankings": "Rankings Builder",
  "/tools/faab": "FAAB Calculator",
  "/tools/faab/guillotine": "Guillotine Calculator",
  "/tools/free-agent-finder": "Free Agent Finder",
  "/tools/league-pulse": "League Pulse",
  "/tools/on-the-clock": "On The Clock",
  "/tools/trade-calculator": "Signal Check Trade Calculator",
  "/tools/trade-calculator/v": "Shared Verdict",
  "/tools/who-should-i-start": "Start / Sit",
  "/u": "Profiles",
  "/season": "Season Pulse",
  "/season/leaders": "Fantasy Leaders",
  "/season/stats": "Season Stat Leaders",
  "/season/weather": "Game Day Weather",
  "/waiver-wire": "Waiver Wire",
};

/**
 * Path prefixes that have no page of their own, so the crumb naming them is
 * plain text rather than a link. `/brief/category` lists nothing; only
 * `/brief/category/dynasty` does.
 */
const NON_NAVIGABLE = new Set([
  "/author",
  "/brief/category",
  "/brief/player",
  "/brief/relay",
  "/brief/tag",
  "/brief/team",
  "/players",
  "/tools/trade-calculator/v",
  "/u",
]);

/**
 * `/{handle}/rankings` has no page: a shared board lives one level down at
 * `/{handle}/rankings/{boardId}`, and the profile itself is `/{handle}`. The
 * only real page with that shape is My Beacon's own boards list.
 */
const REAL_NESTED_RANKINGS = new Set(["/my-beacon/rankings"]);

function isNonNavigable(prefix: string, segments: string[], index: number): boolean {
  if (NON_NAVIGABLE.has(prefix)) return true;
  return index === 1 && segments[1] === "rankings" && !REAL_NESTED_RANKINGS.has(prefix);
}

/**
 * Route trees that draw their own breadcrumb inside their own chrome, so the
 * shared bar does not draw a second one. This is about the VISIBLE trail only:
 * League Pulse puts its crumbs next to the league action cluster and needs the
 * league's real name rather than its Sleeper id. It still wants the structured
 * data, which nothing under /leagues publishes, so the two decisions are
 * separate (see hasOwnBreadcrumbJsonLd).
 */
const SELF_MANAGED = ["/leagues/"];

/** Words that stay upper-case when a slug is turned back into a label. */
const ALL_CAPS = new Set([
  "ppr",
  "qb",
  "rb",
  "wr",
  "te",
  "faab",
  "adp",
  "nfl",
  "sf",
  "te p",
  "tep",
  "ir",
  "id",
]);

/**
 * A slug turned back into something readable: hyphens become spaces, each word
 * is capitalized, and the handful of abbreviations we care about stay shouted.
 * A segment that is all digits (a Sleeper league id, a season) is left alone.
 */
export function humanizeSegment(segment: string): string {
  const decoded = safeDecode(segment);
  if (/^\d+$/.test(decoded)) return decoded;
  return decoded
    .split("-")
    .filter(Boolean)
    .map((word) =>
      ALL_CAPS.has(word.toLowerCase())
        ? word.toUpperCase()
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(" ");
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** True when a route renders its own breadcrumb and the shared bar must not. */
export function hasOwnBreadcrumb(pathname: string): boolean {
  return SELF_MANAGED.some((prefix) => pathname.startsWith(prefix));
}

/**
 * Route trees that already publish a BreadcrumbList of their own. The shared
 * bar still draws the trail on these pages; it just does not emit a second,
 * competing structured-data block.
 */
const OWN_JSON_LD = ["/brief", "/guides", "/players"];

export function hasOwnBreadcrumbJsonLd(pathname: string): boolean {
  return OWN_JSON_LD.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * The trail for one pathname, home excluded. The last crumb never carries an
 * href: it is the page you are on.
 */
export function buildBreadcrumbs(pathname: string): Crumb[] {
  const clean = pathname.split("?")[0].split("#")[0];
  if (clean === "/" || clean === "") return [];

  const segments = clean.split("/").filter(Boolean);
  const crumbs: Crumb[] = [];
  let prefix = "";

  segments.forEach((segment, index) => {
    prefix += `/${segment}`;
    const isLast = index === segments.length - 1;
    // A rankings format segment is named the way its own h1 names it. The
    // generic humanizer turns "dynasty-ppr-tep-sflex" into "Dynasty PPR TEP
    // Sflex", which is neither the page's title nor anything a reader would
    // say, and it went into the structured data under that name too.
    const formatLabel =
      index === 1 && segments[0] === "rankings"
        ? formatPhraseFromSlug(segment)
        : null;
    const label = ROUTE_LABELS[prefix] ?? formatLabel ?? humanizeSegment(segment);
    crumbs.push({
      label,
      href: isLast
        ? undefined
        : isNonNavigable(prefix, segments, index)
          ? undefined
          : (CRUMB_HREF_OVERRIDES[prefix] ?? prefix),
    });
  });

  return crumbs;
}

/**
 * Crumbs whose link needs more than the bare path.
 *
 * /rankings sends a reader with a saved format straight to that format's board
 * (lib/rankings-hub.ts). From a format page, a "Rankings" crumb pointing at the bare
 * path would bounce that reader back to the page they are on, so it asks for the
 * hub explicitly. The structured data below strips the query and keeps the
 * canonical /rankings.
 */
const CRUMB_HREF_OVERRIDES: Record<string, string> = {
  "/rankings": RANKINGS_HUB_HREF,
};

/**
 * The same trail as JSON-LD, for search engines. Home is included here because
 * schema.org expects the full list starting at the site root, even though the
 * visible bar draws it as a logo.
 *
 * A middle crumb with no page of its own is left out. Google requires an
 * `item` URL on every step but the last, and the only URL such a crumb could
 * name is either a 404 or (as this used to do) the current page repeated,
 * which says the trail's middle step is the page itself. The defender profile
 * fix (commit e3ddd24) made the same call for /players.
 */
export function breadcrumbJsonLd(
  pathname: string,
  siteUrl: string,
  /** The page's own name for itself, replacing the slug-derived last step. */
  lastLabel?: string | null,
): Record<string, unknown> | null {
  const all = buildBreadcrumbs(pathname);
  if (all.length === 0) return null;
  if (lastLabel) all[all.length - 1] = { ...all[all.length - 1], label: lastLabel };
  const crumbs = all.filter((crumb, i) => i === all.length - 1 || Boolean(crumb.href));

  const base = siteUrl.replace(/\/$/, "");
  const items = [{ label: "Home", href: "/" }, ...crumbs].map(
    (crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.label,
      // Structured data names canonical pages, so any query a crumb's visible link
      // carries (the rankings hub flag, see CRUMB_HREF_OVERRIDES) is dropped here.
      item: `${base}${(crumb.href ?? pathname).split("?")[0]}`,
    }),
  );

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items,
  };
}
