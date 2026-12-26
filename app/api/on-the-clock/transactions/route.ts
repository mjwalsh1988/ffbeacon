import { NextResponse } from "next/server";
import { leagueReaderSignedIn } from "@/lib/league-reader";
import { createAdminClient } from "@/lib/supabase/server";
import { getAllSleeperTransactions } from "@/lib/sleeper";
import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { ON_THE_CLOCK_LOAD_FAILED } from "@/lib/on-the-clock/load-failed-message";
import { claimLookup, claimIpBudget } from "@/lib/on-the-clock/cache";
import { isValidLeagueId } from "@/lib/on-the-clock/validation";
import { shapeLeagueTrades } from "@/lib/on-the-clock/transactions-shape";
import { onTheClockIpKey } from "@/lib/on-the-clock/ip-key";
import { liveWeekFromKickoffs, loadLastKickoffByWeek } from "@/lib/nfl-week";
import { transactionWalkArgs } from "@/lib/on-the-clock/transaction-walk";
import { suspendedJson } from "@/lib/account-tracking/reader-access";

export const dynamic = "force-dynamic";

/**
 * GET /api/on-the-clock/transactions?league_id=
 *
 * Returns every completed TRADE in a league, shaped to the asset references the
 * cockpit Trade History tab values against the FF Beacon board (the client never
 * calls Sleeper directly). Non-trade moves (waivers, free agents, commissioner
 * actions) are filtered out: this surface is trade-only.
 *
 * Guarded the same way as the rest of On The Clock: the x-requested-with header,
 * strict league-id validation, a signed-in reader, and the feature-enabled gate. Sleeper's transaction
 * feed is per-week, so we walk weeks 0..N once (getAllSleeperTransactions) and the
 * client caches the result for the session, lazy-loading only when the tab opens.
 * Early in a season a stored league's walk stops at the last week that can hold
 * a trade (lib/on-the-clock/transaction-walk.ts).
 *
 * Response: private, no-store.
 */

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
} as const;

/** Hard cap so a pathological league can't return an unbounded payload. */
const MAX_TRADES = 250;

/** Per-(ip, league) throttle window guarding the Sleeper transaction fan-out. */
const LOOKUP_WINDOW_SECONDS = 10;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: PRIVATE_HEADERS });
}

/**
 * The walk bound for a stored league, from its row and the kickoff calendar.
 * Null (the default walk) for a league we have not stored or on any failure.
 * No Sleeper request.
 */
async function walkArgs(
  admin: ReturnType<typeof createAdminClient>,
  leagueId: string,
): Promise<ReturnType<typeof transactionWalkArgs>> {
  try {
    const { data } = await admin
      .from("leagues")
      .select("season, leg:metadata->settings->leg")
      .eq("sleeper_league_id", leagueId)
      .maybeSingle();
    if (!data?.season) return null;
    const season = Number(data.season);
    const liveWeek = liveWeekFromKickoffs(
      await loadLastKickoffByWeek(admin, season),
      Date.now(),
    );
    return transactionWalkArgs({ season, liveWeek, storedLeg: data.leg });
  } catch (err) {
    console.error("[on-the-clock/transactions] walk bound failed", err);
    return null;
  }
}

export async function GET(req: Request) {
  if (req.headers.get("x-requested-with") !== "ff-beacon") {
    return json({ error: "Invalid request" }, 403);
  }

  const url = new URL(req.url);
  const leagueId = url.searchParams.get("league_id") ?? "";
  if (!isValidLeagueId(leagueId)) {
    return json({ error: "Invalid league id." }, 400);
  }

  // Refused before any settings read, rate limit claim or work.
  if (!(await leagueReaderSignedIn())) {
    return json({ error: "Sign in to use On The Clock." }, 401);
  }
  const blocked = await suspendedJson();
  if (blocked) return blocked;

  const admin = createAdminClient();
  // A failed read is not the feature being off. 500, not 503: the client
  // reads 503 as switched off and stops refreshing.
  const settingsRead = await readOnTheClockSettings(admin);
  if (!settingsRead.ok) {
    return json({ error: ON_THE_CLOCK_LOAD_FAILED }, 500);
  }
  const { settings } = settingsRead;
  if (!settings.feature.enabled) {
    return json({ error: "On The Clock is not available yet." }, 503);
  }

  // Durable abuse guards BEFORE the Sleeper fan-out (this walks the league's weekly
  // transaction feed). First the identifier-independent per-IP budget (FFB-SEC-002),
  // then the per-(ip, league) cooldown. Short-circuits so a globally throttled caller
  // never consumes the per-league slot. Fail closed if either cannot evaluate.
  let allowed: boolean;
  try {
    const ip = onTheClockIpKey(req);
    allowed =
      (await claimIpBudget(admin, ip)) &&
      (await claimLookup(admin, {
        ip,
        username: `txns:${leagueId}`,
        windowSeconds: LOOKUP_WINDOW_SECONDS,
      }));
  } catch (err) {
    console.error("[on-the-clock/transactions] rate-limit guard failed", err);
    return json({ error: "Try again in a moment." }, 503);
  }
  if (!allowed) {
    return json({ error: "Too many lookups. Try again in a few seconds." }, 429);
  }

  const bound = await walkArgs(admin, leagueId);
  const all = bound
    ? await getAllSleeperTransactions(leagueId, ...bound)
    : await getAllSleeperTransactions(leagueId);
  // Shared shaping (lib/on-the-clock/transactions-shape.ts): completed trades
  // only, newest first. The snapshot finalizer freezes trades through the same
  // path so live and snapshot renders can never diverge.
  const trades = shapeLeagueTrades(all);

  const truncated = trades.length > MAX_TRADES;

  return json({ ok: true, transactions: trades.slice(0, MAX_TRADES), truncated });
}
