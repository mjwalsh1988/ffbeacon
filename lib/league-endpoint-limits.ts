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

/** Force refresh: a person pressing a button, so a few a minute is plenty. */
export const REFRESH_ACTOR_BUDGET = {
  bucket: "league-refresh",
  max: 4,
  windowSeconds: 60,
} as const;
