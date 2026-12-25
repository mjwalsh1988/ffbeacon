import "server-only";

import { revalidateTag, unstable_cache } from "next/cache";
import { currentNflSeason } from "@/lib/nfl-season";
import { getSleeperLeaguesOrNull, type SleeperLeague } from "@/lib/sleeper";
import { withoutLeagueChat } from "@/lib/sleeper-league-chat";

/**
 * One Sleeper account's league list for a season, kept for 15 minutes and
 * shared by every page that shows it and by every server instance.
 *
 * WHAT IS STORED
 *   Only a list with at least one league in it. A failed request is never
 *   stored, so the next page asks again. An empty list is a real answer and is
 *   returned as [], but it is not stored either: someone who has just joined
 *   their first league should see it on the next load.
 *
 * NEVER OLDER THAN 15 MINUTES
 *   Next hands back an expired entry once and refreshes behind it. The time of
 *   the request is stored with the list, so an expired entry is ignored here and
 *   the answer waits for the refresh Next has just started. If that refresh
 *   fails the answer is null, never the old list.
 *
 * THE BYPASS
 *   getSleeperLeaguesOrNull in lib/sleeper.ts stays uncached. Sync all, On The
 *   Clock and Manager Pulse use it on purpose, and so does anything about to
 *   refuse a reader because a league is not on their list.
 */

const TTL_SECONDS = 15 * 60;

/** Vercel refuses a data cache entry over 2 MB, so stay well under it. */
const MAX_STORED_BYTES = 1_500_000;

/** Sleeper's first NFL season. */
const FIRST_SEASON = 2017;

type Entry = { fetchedAt: number; leagues: SleeperLeague[] };
type Answer = { fetchedAt: number; leagues: SleeperLeague[] | null };

/** Thrown inside the cached read so that Next stores nothing. */
class NotStored extends Error {
  constructor() {
    super("league list not stored");
  }
}

const inFlight = new Map<string, Promise<Answer>>();

/** How long an answer handed to a clear stands in for a new request. */
const HANDED_MS = 5_000;
const handed = new Map<string, { answer: Answer; until: number }>();

/**
 * When each account's list was last cleared IN THIS PROCESS. A request that
 * began before then is neither returned nor stored here. Another server
 * instance with a request already running does not know about the clear and can
 * still store its older list, for 15 minutes at most.
 */
const clearedAt = new Map<string, number>();

const beganBeforeClear = (userId: string, answer: Answer) =>
  answer.fetchedAt < (clearedAt.get(userId) ?? 0);

const tagFor = (userId: string) => `sleeper-league-list:${userId}`;
const flightKey = (userId: string, season: string) => `${userId}|${season}`;

/** The season can come from a page address, so only real ones get an entry. */
function isCacheableSeason(season: string): boolean {
  if (!/^\d{4}$/.test(season)) return false;
  const year = Number(season);
  return year >= FIRST_SEASON && year <= Number(currentNflSeason()) + 1;
}

/** The list as Sleeper sent it, less the league chat (lib/sleeper-league-chat.ts). */
async function askForList(userId: string, season: string): Promise<SleeperLeague[] | null> {
  const leagues = await getSleeperLeaguesOrNull(userId, season);
  return leagues?.map(withoutLeagueChat) ?? null;
}

/**
 * Asks Sleeper, joining a request already running for the same list, or using
 * the answer a clear was handed a moment ago.
 */
function askSleeper(userId: string, season: string): Promise<Answer> {
  const key = flightKey(userId, season);
  const given = handed.get(key);
  if (given && Date.now() < given.until) return Promise.resolve(given.answer);
  const running = inFlight.get(key);
  if (running) return running;

  const fetchedAt = Date.now();
  const request = (async (): Promise<Answer> => {
    try {
      return { fetchedAt, leagues: await askForList(userId, season) };
    } catch (err) {
      console.error("[sleeper-league-list] request failed", err);
      return { fetchedAt, leagues: null };
    }
  })();
  inFlight.set(key, request);
  void request.then(() => {
    if (inFlight.get(key) === request) inFlight.delete(key);
  });
  return request;
}

function isStorable(answer: Answer): answer is Entry {
  if (!answer.leagues || answer.leagues.length === 0) return false;
  return Buffer.byteLength(JSON.stringify(answer.leagues), "utf8") <= MAX_STORED_BYTES;
}

/** Null when the REQUEST failed; [] when Sleeper answered with no leagues. */
export async function getMemberLeagueListOrNull(
  userId: string,
  season: string,
): Promise<SleeperLeague[] | null> {
  if (!isCacheableSeason(season)) return askForList(userId, season);

  // Set when this call's own read went to Sleeper. Holding it here means a list
  // that is served without being stored, and an expired one Next is refreshing,
  // both use that request and never make a second.
  const own: { request?: Promise<Answer> } = {};
  const load = async (): Promise<Entry> => {
    own.request = askSleeper(userId, season);
    const answer = await own.request;
    if (!isStorable(answer) || beganBeforeClear(userId, answer)) throw new NotStored();
    return answer;
  };

  try {
    // Vercel's data cache survives a deploy: change v2 when Entry changes shape.
    const entry = await unstable_cache(load, ["sleeper-league-list", "v2", userId, season], {
      revalidate: TTL_SECONDS,
      tags: [tagFor(userId)],
    })();
    if (Date.now() - entry.fetchedAt < TTL_SECONDS * 1000) return entry.leagues;
  } catch (err) {
    // No Next cache exists in a script or a test. Any other cache failure must
    // not cost the reader their leagues either, so both ask Sleeper directly.
    const expected =
      err instanceof NotStored ||
      (err instanceof Error && err.message.includes("incrementalCache"));
    if (!expected) console.error("[sleeper-league-list] cache read failed", err);
  }
  const answer = await (own.request ?? askSleeper(userId, season));
  if (!beganBeforeClear(userId, answer)) return answer.leagues;
  return (await askSleeper(userId, season)).leagues;
}

/**
 * Forgets every season's list for one Sleeper account. Call it from a server
 * action or a route handler; Next refuses it during a page render. Throws when
 * the clear fails, so a caller whose own work must not fail catches it.
 *
 * A caller that has just asked Sleeper passes that answer as `fresh`, and the
 * next read in this process uses it in place of a second request. Only a real
 * answer: the type leaves no room for a failed one. An empty list is served
 * this way and, as always, not stored.
 */
export function clearMemberLeagueList(
  userId: string,
  fresh?: { season: string; answer: SleeperLeague[] },
): void {
  const now = Date.now();
  // A request that started before the clear must not answer a read after it.
  for (const key of inFlight.keys()) {
    if (key.startsWith(`${userId}|`)) inFlight.delete(key);
  }
  for (const [key, { until }] of handed) {
    if (until <= now || key.startsWith(`${userId}|`)) handed.delete(key);
  }
  for (const [id, at] of clearedAt) {
    if (now - at > TTL_SECONDS * 1000) clearedAt.delete(id);
  }
  clearedAt.set(userId, now);
  if (fresh) {
    handed.set(flightKey(userId, fresh.season), {
      answer: { fetchedAt: now, leagues: fresh.answer.map(withoutLeagueChat) },
      until: now + HANDED_MS,
    });
  }
  revalidateTag(tagFor(userId));
}
