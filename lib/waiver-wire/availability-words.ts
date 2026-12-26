/**
 * What the pages say about which leagues the rostered percentage counts, so the
 * rail, the FAQ and the masthead cannot describe it three ways.
 *
 * `windowDays` comes from player_roster_rates.window_days: only leagues
 * refreshed within that many days of the nightly rebuild were counted
 * (refresh_player_roster_rates, migration 0409). Null means no age limit.
 */

export function rosterWindowSentence(windowDays: number | null): string {
  return windowDays == null
    ? "Each league is counted as it was last refreshed, and some rosters are weeks old."
    : `Only leagues refreshed in the ${windowDays} days before the last rebuild are counted.`;
}

/** The line under the "Leagues measured" figure. */
export function rosterWindowDetail(windowDays: number | null, fallback: string): string {
  return windowDays == null ? fallback : `refreshed within ${windowDays} days of the count`;
}
