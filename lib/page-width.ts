/**
 * The width tier of every route, decided in one place.
 *
 * There are three tiers and a page never picks its own:
 *   - reading (804 px): articles, guides, legal and form pages.
 *   - standard (1224 px): most pages and tools.
 *   - wide (1464 px): dense data only. Rankings tables, draft boards, league
 *     dashboards and the few admin tables that need the room.
 *
 * The page frame (components/app-shell/page-frame.tsx) writes the tier as
 * `data-width` on the element around the masthead, the page and the footer, and
 * app/globals.css turns that into the width of `.ss-page` and `.ss-chrome`. A
 * page uses `.ss-page` (PageBody does it) and nothing else.
 *
 * One exception: the three sign-in pages (/login, /auth/callback/confirm and
 * /reset-password) center a narrow column in the page, through
 * components/app-shell/centered-column.tsx. They stay on the reading tier.
 *
 * Safe to import anywhere: no data, only the pathname.
 */

export type PageWidthTier = "reading" | "standard" | "wide";

const under = (pathname: string, prefix: string): boolean =>
  pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Exact paths set at the reading width. */
const READING_EXACT = new Set([
  "/about",
  "/privacy",
  "/terms",
  "/editorial-policy",
  "/contact",
  "/login",
  "/join",
  "/reset-password",
  "/auth/callback/confirm",
  "/donate",
  "/donate/thanks",
  "/plus/example",
  "/tools/trade-calculator/review",
  "/plus/checkout",
]);

/** The feed pages under /brief; everything else under /brief is an article. */
const BRIEF_FEED_PREFIXES = [
  "/brief/category",
  "/brief/tag",
  "/brief/team",
  "/brief/player",
  "/brief/editions",
];

/** Prefixes set at the wide width. */
const WIDE_PREFIXES = [
  "/rankings",
  "/leagues",
  "/tools/on-the-clock",
  "/mock-draft",
  "/season/stats",
  "/season/leaders",
  "/admin/orders",
  "/admin/manager-pulse/queue",
  "/admin/manager-pulse/runs",
];

export function pageWidthTier(pathname: string): PageWidthTier {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  if (READING_EXACT.has(path)) return "reading";
  if (under(path, "/author")) return "reading";
  // A guide is an article; the guides index is a standard page.
  if (path.startsWith("/guides/")) return "reading";
  if (path.startsWith("/brief/")) {
    return BRIEF_FEED_PREFIXES.some((prefix) => under(path, prefix)) ? "standard" : "reading";
  }

  if (WIDE_PREFIXES.some((prefix) => under(path, prefix))) return "wide";
  // One draft tracker board and one rankings board editor are boards; the
  // lists that lead to them are standard pages.
  if (/^\/my-beacon\/(draft-tracker|rankings)\/[^/]+$/.test(path) && !path.endsWith("/new")) {
    return "wide";
  }
  // A shared rankings board on a member's handle.
  if (/^\/[^/]+\/rankings\/[^/]+$/.test(path)) return "wide";

  return "standard";
}

/**
 * Whether a route is expected to carry a section sub menu, known from the
 * pathname alone. Used only to hold the sub menu's place while the real one is
 * read, so the page beside it does not move when it arrives. It is a hint: the
 * sub menu itself decides what it shows.
 */
export function likelyHasSubmenu(pathname: string): boolean {
  return (
    routeBringsOwnSubmenu(pathname) ||
    ["/tools", "/season", "/games", "/guides", "/my-beacon", "/admin"].some((prefix) =>
      under(pathname, prefix),
    )
  );
}

/** Pages under /brief that do not register the Brief's categories. */
const BRIEF_WITHOUT_SUBMENU = ["/brief/relay", "/brief/editions", "/brief/preview"];

/**
 * Routes whose sub menu is contributed by the page itself after it loads (a
 * league, a player, a manager report, the Brief's categories). Until it
 * registers, the sub menu holds its place and shows nothing, so another
 * section's links never appear where it is about to be.
 */
export function routeBringsOwnSubmenu(pathname: string): boolean {
  if (under(pathname, "/brief")) {
    return !BRIEF_WITHOUT_SUBMENU.some((prefix) => under(pathname, prefix));
  }
  return (
    /^\/leagues\/[^/]+/.test(pathname) ||
    /^\/players\/[^/]+/.test(pathname) ||
    /^\/tools\/manager-pulse\/[^/]+/.test(pathname)
  );
}
