/**
 * How a tool tells the "Working in" bar that the member's current league just
 * changed, without loading the page again.
 *
 * The bar is drawn on the server from the stored league. When a member picks a
 * league inside a tool, the stored league is updated by the server action
 * rememberCurrentLeague and this event carries the new name to the bar already
 * on the page. A page refresh is not used for this: on the FAAB calculator it
 * drew the whole tool again in the middle of a league load and left the free
 * agent list stuck.
 *
 * The event carries a league id and a display name, nothing private. A bar
 * that hears it only changes the words and the link it shows.
 */
export const CURRENT_LEAGUE_EVENT = "ffbeacon:current-league";

export type CurrentLeagueDetail = { sleeperLeagueId: string; leagueName: string };

export function announceCurrentLeague(detail: CurrentLeagueDetail): void {
  if (typeof window === "undefined") return;
  if (!/^\d+$/.test(detail.sleeperLeagueId) || !detail.leagueName) return;
  window.dispatchEvent(new CustomEvent<CurrentLeagueDetail>(CURRENT_LEAGUE_EVENT, { detail }));
}

/** Reads the detail off an event, or null when it is not one of ours. */
export function readCurrentLeagueDetail(event: Event): CurrentLeagueDetail | null {
  const detail = (event as CustomEvent<Partial<CurrentLeagueDetail> | undefined>).detail;
  if (!detail || typeof detail.sleeperLeagueId !== "string" || typeof detail.leagueName !== "string") {
    return null;
  }
  if (!/^\d+$/.test(detail.sleeperLeagueId) || !detail.leagueName) return null;
  return { sleeperLeagueId: detail.sleeperLeagueId, leagueName: detail.leagueName };
}
