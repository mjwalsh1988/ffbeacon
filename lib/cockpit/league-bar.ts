/**
 * What the league bar on a tool page shows (cockpit spec, Part 7.6, CK-T140).
 *
 * Pure, so every hidden state can be tested without a page. The bar is for a
 * signed-in member with a saved Sleeper handle and a current league, and only
 * while the member home switch is on. Everyone else gets null, and the
 * component renders nothing at all for null: no wrapper is left behind, so a
 * tool page with the switch off is the page it was before the cockpit.
 *
 * The current league is a hint (D7). The bar only names the stored league and
 * links to it. It grants nothing, and the league page re-derives who the
 * reader is when the link is followed.
 */

import { leaguePath } from "@/lib/league-links";

/** One extra link a tool page may add to the bar, such as "Use {league}". */
export type LeagueBarAction = {
  label: string;
  href: string;
  /**
   * True when the link must load the page from the server as a new document
   * and not as a client-side navigation. The FAAB calculator sets it.
   */
  fullNavigation?: boolean;
};

export type LeagueBarView = {
  leagueName: string;
  leagueHref: string;
  switchHref: string;
  action: LeagueBarAction | null;
};

/** Where "Switch league" goes: the cockpit home, which lists every league. */
export const LEAGUE_BAR_SWITCH_HREF = "/";

/** Shown when the stored league has a blank name, so the link still has text. */
export const LEAGUE_BAR_UNNAMED = "this league";

export function leagueBarName(name: string | null | undefined): string {
  const trimmed = (name ?? "").trim();
  return trimmed || LEAGUE_BAR_UNNAMED;
}

/** The label of the extra link on Who Should I Start and FAAB. */
export function leagueUseLabel(name: string | null | undefined): string {
  return `Use ${leagueBarName(name)}`;
}

export function decideLeagueBar(input: {
  switchOn: boolean;
  /** True only for a signed-in member with a saved Sleeper handle. */
  hasSavedHandle: boolean;
  currentLeague: { sleeperLeagueId: string; name: string | null } | null;
  action?: LeagueBarAction | null;
}): LeagueBarView | null {
  if (!input.switchOn) return null;
  if (!input.hasSavedHandle) return null;
  if (!input.currentLeague) return null;
  const action =
    input.action && input.action.label.trim() && input.action.href.trim() ? input.action : null;
  return {
    leagueName: leagueBarName(input.currentLeague.name),
    leagueHref: leaguePath(encodeURIComponent(input.currentLeague.sleeperLeagueId)),
    switchHref: LEAGUE_BAR_SWITCH_HREF,
    action,
  };
}
