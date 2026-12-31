/**
 * The per-caller budget for /api/leagues/[id]/refresh, a public endpoint that
 * can reach Sleeper on a visitor's say-so.
 *
 * It is public on purpose (see the header of the route). Its 60-second cooldown
 * is per LEAGUE and says nothing about the CALLER, so one visitor could walk a
 * list of league ids and have each one force a full Sleeper sync. This is the
 * per-actor limit that closes that, claimed through lib/rate-limit-claim.ts
 * claimRateLimitSlot (a signed-in user id, or a salted hash of the trusted
 * client IP, and never a key the caller supplies).
 */

/**
 * League syncs by signed-out callers, all of them together, across the Sync
 * button, the tool pickers and Refresh. The limits above and in
 * lib/league-on-demand-sync.ts count one caller, which a caller with many
 * addresses walks around. Signed-in members are never counted here.
 */
export const GUEST_SYNC_SITE_BUDGET = {
  bucket: "league-sync-guests",
  sharedKey: "all",
  max: 60,
  windowSeconds: 300,
} as const;

export const GUEST_SYNC_BUSY_MESSAGE =
  "Too many signed-out visitors are syncing leagues right now. Sign in, or try again in 5 minutes.";

/**
 * Sync all presses that reach Sleeper for the league list. The 12 hour limit is
 * only spent when something is queued, so a press that queues nothing could
 * otherwise be repeated without end.
 */
export const BULK_SYNC_ACTOR_BUDGET = {
  bucket: "league-bulk-sync",
  max: 4,
  windowSeconds: 60,
} as const;

/** Force refresh: a person pressing a button, so a few a minute is plenty. */
export const REFRESH_ACTOR_BUDGET = {
  bucket: "league-refresh",
  max: 4,
  windowSeconds: 60,
} as const;
