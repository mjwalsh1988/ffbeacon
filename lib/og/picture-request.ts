/**
 * The checks the picture routes run before they do any work. Every distinct
 * address is a distinct edge cache entry and a fresh draw, so each picture has
 * exactly one address, and what misses the cache is rate limited. Order in a
 * route: path, query, slot, then the reads.
 *
 * A failed read is never stored. An address a Copy image button fetches then
 * answers 503, so the button offers the link in place of a wrong picture. An
 * address used only for link previews answers 200 with a generic card.
 */

import { resolveRateLimitActorKey } from "@/lib/rate-limit-actor";
import { getAvailableSources, readSourceSlug } from "@/lib/source";
import { createAdminClient } from "@/lib/supabase/server";

const RATE_BUCKET = "og_league_pictures";
const RATE_WINDOW_SECONDS = 60;
/** Cache hits never reach a route, so this counts fresh draws only. */
const RATE_MAX = 60;

export function isLeagueIdSegment(value: string): boolean {
  return /^\d{1,20}$/.test(value);
}

/** A whole number from 1 to `max`, written one way only (no "1abc", no "01"). */
export function wholeSegment(value: string, max: number): number | null {
  if (!/^[1-9]\d{0,3}$/.test(value)) return null;
  const n = Number(value);
  return n <= max ? n : null;
}

/**
 * The source name a picture address may carry, or null. An empty source list is
 * a failed read, and then a well formed name is kept.
 */
export async function knownSourceParam(value: string | null): Promise<string | null> {
  const slug = readSourceSlug(value ?? undefined);
  if (!slug) return null;
  const sources = await getAvailableSources(createAdminClient());
  return sources.length === 0 || sources.some((s) => s.slug === slug) ? slug : null;
}

/**
 * A redirect to the one address for this picture when the query differs from
 * `canonical` ("" or "?name=value"), else null.
 */
export function redirectToCanonical(request: Request, canonical: string): Response | null {
  const url = new URL(request.url);
  if (url.search === canonical) return null;
  // A source switched off today may be back tomorrow, so dropping one is not a
  // permanent answer.
  const rest = new URLSearchParams(url.search);
  const named = readSourceSlug(rest.get("source") ?? undefined);
  rest.delete("source");
  const droppedSource =
    named !== null &&
    !new URLSearchParams(canonical).has("source") &&
    (rest.size > 0 ? `?${rest}` : "") === canonical;
  return Response.redirect(new URL(`${url.pathname}${canonical}`, url), droppedSource ? 307 : 308);
}

/**
 * A 429 when this caller has drawn too many pictures, else null. A limit that
 * cannot be checked is not passed.
 */
export async function refuseOverPictureLimit(request: Request): Promise<Response | null> {
  try {
    const actorKey = await resolveRateLimitActorKey(request);
    const { data, error } = await createAdminClient().rpc("try_claim_rate_limit" as never, {
      p_bucket: RATE_BUCKET,
      p_key: actorKey,
      p_max_requests: RATE_MAX,
      p_window_seconds: RATE_WINDOW_SECONDS,
    } as never);
    if (error) throw new Error(error.message);
    if (data) return null;
  } catch (err) {
    console.error("[og] picture rate limit check failed", err);
  }
  return new Response("Too many requests", {
    status: 429,
    headers: { "cache-control": "no-store", "retry-after": String(RATE_WINDOW_SECONDS) },
  });
}
