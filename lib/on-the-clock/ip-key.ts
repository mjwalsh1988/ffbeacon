import "server-only";
import { hashClientIp } from "@/lib/rate-limit-actor";

/**
 * The network key every On The Clock limit is counted against: a salted hash of
 * the trusted client IP, never the address and never the account.
 *
 * One purpose for every route, on purpose. The leagues, draft, snapshot, sync
 * and transactions routes spend one shared Sleeper budget, so they must all
 * produce the same value for one network. The pulse and sync request counters
 * stay separate through their own prefixes in lib/on-the-clock/cache.ts.
 *
 * Throws in production when no salt is configured, so call it where the route
 * already turns a failed limit check into an answer.
 */
export function onTheClockIpKey(req: Request): string {
  return hashClientIp(req, "on-the-clock");
}
