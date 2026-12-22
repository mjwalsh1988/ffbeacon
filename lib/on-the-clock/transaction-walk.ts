/**
 * How far the On The Clock trade history has to walk Sleeper's weekly
 * transaction feed. Sleeper serves one week per request, and the default walk
 * asks for six even when the season has barely started, so early in a season
 * the walk stops at the last week that can hold anything. Pure.
 */

/** From this bound on, the default walk costs no more than a bounded one. */
const DEFAULT_WALK_FROM = 5;

/**
 * The maxWeek, emptyStop and fromWeek arguments for getAllSleeperTransactions,
 * or null to make the default call. `season` and `storedLeg` come from the
 * stored league row, `liveWeek` from the kickoff calendar for that season (19
 * once the season is over, so a past season is never bounded). Every week up to
 * the bound is read: quiet weeks do not end the walk.
 */
export function transactionWalkArgs({
  season,
  liveWeek,
  storedLeg,
}: {
  season: number | null;
  liveWeek: number | null;
  storedLeg: unknown;
}): [maxWeek: number, emptyStop: number, fromWeek: number] | null {
  if (season === null || liveWeek === null) return null;
  const leg = Number(storedLeg);
  const bound = Math.max(liveWeek, Number.isInteger(leg) && leg >= 1 ? leg : 1);
  return bound < DEFAULT_WALK_FROM ? [bound, Number.POSITIVE_INFINITY, 0] : null;
}
