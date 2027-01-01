/**
 * Every link to a league page is built here (cockpit spec Part 5, merge M7).
 *
 * League links used to be written out by hand in about sixty files, each with
 * its own way of carrying the Sleeper handle. The builders below produce the
 * same strings those files produced, character for character
 * (lib/league-links.test.ts pins each one), so moving a file onto them changes
 * no address.
 *
 * The handle rule is unchanged and is the caller's to apply: `?username=` is
 * carried only for a reader who arrived on one (`viewerLinkUsername`). A
 * reader on their own saved handle moves between pages on clean URLs.
 *
 * Pure: no React, no reads. Safe to import from a client component.
 */

import type { DraftJobState } from "@/components/league-shell/draft-job";
import { defaultJobFor, defaultSectionFor } from "@/components/league-shell/jobs";
import type { LeagueTabId } from "@/components/league-shell/nav-items";
import { leagueRouteSegment } from "@/lib/league-locked-pages";
import {
  viewerLinkUsername,
  type SleeperViewer,
} from "@/lib/sleeper-handle/types";

/**
 * Append `username` to a path that may or may not already carry a query.
 * A null or empty handle returns the path untouched. A `#fragment` must be
 * added by the caller AFTER this.
 */
export function withUsername(path: string, username: string | null): string {
  if (!username) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}username=${encodeURIComponent(username)}`;
}

/**
 * A league address with no handle: `/leagues/{id}` plus whatever follows it.
 * `rest` is the part after the id, written out by the caller: "" for the
 * league itself, "/power-pulse", "?tab=teams", "/matchups/3/7".
 */
export function leaguePath(sleeperLeagueId: string, rest: string = ""): string {
  return `/leagues/${sleeperLeagueId}${rest}`;
}

/**
 * A league address that carries the handle when there is one to carry.
 * The handle goes last, after any query `rest` already holds.
 */
export function leagueHref(
  sleeperLeagueId: string,
  rest: string = "",
  linkUsername: string | null = null,
): string {
  return withUsername(leaguePath(sleeperLeagueId, rest), linkUsername);
}

/**
 * A league address whose query is a URLSearchParams the caller filled, in the
 * caller's order. `rest` is the path part only ("" or "/transactions"). An
 * empty set of params adds no question mark.
 */
export function leagueHrefWithParams(
  sleeperLeagueId: string,
  rest: string,
  params: URLSearchParams,
): string {
  const query = params.toString();
  return `${leaguePath(sleeperLeagueId, rest)}${query ? `?${query}` : ""}`;
}

/** The Trade Ideas build mode: the league's own trade builder (D14). */
export const TRADE_BUILD_MODE = "build";

/**
 * The href for one section of a league.
 *
 * `?username=` is forwarded only for a viewer whose source is "url", per
 * `viewerLinkUsername`. See components/league-shell/nav-items.ts for why.
 *
 * Overview and Teams are views of the league root (`?tab=`). "Build a trade"
 * is not a route of its own: it is the build mode of Trade Ideas (cockpit
 * decision D14), so the site has one league trade builder at one address.
 * Every other section is its own route.
 */
export function leagueTabHref(
  sleeperLeagueId: string,
  tabId: LeagueTabId,
  viewer: SleeperViewer | null,
): string {
  return leagueSectionHref(sleeperLeagueId, tabId, viewerLinkUsername(viewer));
}

/**
 * The same address as `leagueTabHref`, for a caller that holds the handle to
 * carry and not a viewer: the phone job bar, which knows only the address it
 * is on, and the Open links that go to a section by time of year.
 */
export function leagueSectionHref(
  sleeperLeagueId: string,
  tabId: LeagueTabId,
  linkUsername: string | null,
): string {
  const qs = new URLSearchParams();

  if (tabId === "trade") {
    qs.set("mode", TRADE_BUILD_MODE);
    if (linkUsername) qs.set("username", linkUsername);
    return leagueHrefWithParams(sleeperLeagueId, "/trade-ideas", qs);
  }

  if (tabId === "bracket") {
    qs.set("view", "bracket");
    if (linkUsername) qs.set("username", linkUsername);
    return leagueHrefWithParams(sleeperLeagueId, "/matchups", qs);
  }

  if (linkUsername) qs.set("username", linkUsername);

  if (tabId === "overview" || tabId === "teams") {
    qs.set("tab", tabId);
    return leagueHrefWithParams(sleeperLeagueId, "", qs);
  }

  return leagueHrefWithParams(sleeperLeagueId, `/${leagueRouteSegment(tabId)}`, qs);
}

/**
 * The Open link for one league list row. With `phaseLinks` false it is exactly
 * `leagueOpenHref` for the league's name and the handle. With it true (the
 * cockpit home with the league jobs switch on, a member on a clean address) it
 * goes to the section a member should land on at this time of year.
 */
export function leagueRowHref(
  league: {
    league_id: string;
    name: string;
    status: string | null | undefined;
    settings?: { leg?: unknown; type?: unknown } | null;
  },
  linkUsername: string | null,
  phaseLinks: boolean,
): string {
  if (phaseLinks) {
    return leagueSectionHref(
      league.league_id,
      defaultSectionFor(defaultJobFor(league)),
      null,
    );
  }
  return leagueOpenHref(league.league_id, league.name || null, linkUsername);
}

/**
 * The link for one entry of the in-league switcher. With `phaseLinks` (the
 * league jobs switch on) it goes to the league's default section, carrying the
 * handle for a reader who arrived on one. With the switch off it goes to the
 * Teams tab with the league's name and that handle.
 *
 * `draft` is whether leagues have the Draft job. As on the home list, a league
 * with a draft on record that is waiting to draft or drafting then opens there.
 */
export function leagueSwitchHref(
  entry: {
    sleeperLeagueId: string;
    name: string;
    status: string | null;
    leg?: number | null;
    leagueType?: number | null;
    draftId?: string | null;
  },
  linkUsername: string | null,
  phaseLinks: boolean,
  draft: DraftJobState = "none",
): string {
  if (phaseLinks) {
    const job = defaultJobFor(
      { status: entry.status, settings: { leg: entry.leg, type: entry.leagueType } },
      entry.draftId ? draft : "none",
    );
    return leagueSectionHref(entry.sleeperLeagueId, defaultSectionFor(job), linkUsername);
  }
  const params = new URLSearchParams();
  params.set("tab", "teams");
  if (linkUsername) params.set("username", linkUsername);
  params.set("name", entry.name);
  return leagueHrefWithParams(entry.sleeperLeagueId, "", params);
}

/**
 * The link from a league list row (Free Agent Finder, Player Exposure, League
 * Projections, League Pulse) into that league. `?username=` first when there
 * is a handle to carry, then `name=`, so the league page has a title before
 * its own data arrives. A null name leaves `name=` out; any string, even an
 * empty one, is sent as written. With neither, the bare path.
 */
export function leagueOpenHref(
  sleeperLeagueId: string,
  leagueName: string | null,
  linkUsername: string | null,
): string {
  const params = new URLSearchParams();
  if (linkUsername) params.set("username", linkUsername);
  if (leagueName !== null) params.set("name", leagueName);
  return leagueHrefWithParams(sleeperLeagueId, "", params);
}
