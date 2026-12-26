import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { ON_THE_CLOCK_LOAD_FAILED } from "@/lib/on-the-clock/load-failed-message";
import { readDraftCache } from "@/lib/on-the-clock/cache";
import { performDraftSync } from "@/lib/on-the-clock/sleeper-sync";
import { isValidDraftId } from "@/lib/on-the-clock/validation";
import { syncWindows } from "@/lib/on-the-clock/sync-windows";
import { onTheClockIpKey } from "@/lib/on-the-clock/ip-key";
import { leagueReaderSignedIn } from "@/lib/league-reader";
import { suspendedJson } from "@/lib/account-tracking/reader-access";

export const dynamic = "force-dynamic";

/**
 * GET /api/on-the-clock/draft?draft_id=
 *
 * Returns the shaped draft + picks, auto-refreshing the cache when it is stale.
 * Every load (a fresh visitor opening the league, a page reload, anyone pulling
 * up the same draft) routes through performDraftSync, so the cache re-syncs from
 * Sleeper automatically the moment the per-draft cooldown has elapsed. No manual
 * "Sync draft" press is required to pick up new picks once the lock is clear.
 *
 * The cooldown lock is the rate limiter: it is checked inside the claim RPC
 * BEFORE any Sleeper call, so a draft synced within the cooldown window returns
 * straight from the cache with zero Sleeper traffic, and concurrent opens collapse
 * to a single Sleeper fetch. A cold cache (no draft row yet) warms on first load.
 *
 * We read the existing cache first so the auto-resync can claim the lock with the
 * known league_id/season (no Sleeper pre-fetch on the warm-and-fresh path).
 *
 * The response also carries the room's two shared countdowns (the manual Sync
 * cooldown and the automatic refresh interval), so a room seeds both timers from
 * the draft's own last_synced_at on the load that opens it, rather than starting
 * a fresh minute for whoever arrived last.
 *
 * Signed in readers only: a signed-out caller is a 401 after input validation,
 * before the feature switch, the cache read or Sleeper.
 *
 * Response: private, no-store.
 */

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: PRIVATE_HEADERS });
}

export async function GET(req: Request) {
  if (req.headers.get("x-requested-with") !== "ff-beacon") {
    return json({ error: "Invalid request" }, 403);
  }

  const url = new URL(req.url);
  const draftId = url.searchParams.get("draft_id") ?? "";
  if (!isValidDraftId(draftId)) {
    return json({ error: "Invalid draft id." }, 400);
  }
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

  // Read the existing cache first (no Sleeper). This serves as the league_id/season
  // hint so the auto-resync can claim the lock without a Sleeper pre-fetch on the
  // warm-and-fresh path, and as the fallback shape if the sync attempt yields none.
  const existing = await readDraftCache(admin, draftId);

  // The limit key is a hash and needs its salt. Without it nothing can be
  // counted, so nothing is synced. 502, because the client reads 503 as
  // switched off.
  let ipKey: string;
  try {
    ipKey = onTheClockIpKey(req);
  } catch (err) {
    console.error("[on-the-clock/draft] rate-limit key failed", err);
    return json({ error: "Try again in a moment." }, 502);
  }

  // Auto-resync through the durable lock. When the cooldown has elapsed (or the
  // cache is cold) this fetches Sleeper and refreshes the cache; when the draft was
  // synced within the cooldown window the claim is denied inside the RPC and the
  // current cache is returned with no Sleeper call.
  const outcome = await performDraftSync(admin, {
    draftId,
    leagueId: existing?.draft.sleeperLeagueId,
    season: existing?.draft.season,
    cooldownSeconds: settings.sync.cooldownSeconds,
    lockSeconds: settings.sync.lockSeconds,
    ipKey,
  });

  const cache = outcome.cache ?? existing;

  // Identifier-independent per-IP budget exhausted (FFB-SEC-002). Serve the existing
  // cache if we have one so ordinary draft-room viewing is never blocked; only a cold
  // cache with no data to show returns a clear 429.
  if (outcome.status === "rate-limited" && !cache) {
    return json(
      { error: "Too many draft lookups from your network. Try again in a minute." },
      429,
    );
  }

  if (!cache) {
    return json({ error: "We could not load that draft." }, 404);
  }

  // A failed first sync leaves only the empty row the sync claim created. That
  // is not a draft to show. 502, because the client reads 503 as switched off.
  if (outcome.status === "error" && cache.draft.lastSyncedAt === null) {
    return json({ error: outcome.error ?? "We could not load that draft." }, 502);
  }

  const windows = syncWindows(cache.draft.lastSyncedAt, {
    manualCooldownSeconds: settings.sync.cooldownSeconds,
    autoRefreshSeconds: settings.sync.autoRefreshSeconds,
    nowMs: Date.now(),
  });

  return json({
    ok: true,
    cache,
    cooldownRemainingSeconds: windows.manualRemainingSeconds,
    autoRemainingSeconds: windows.autoRemainingSeconds,
    autoRefreshEnabled: settings.sync.autoRefreshEnabled,
    autoRefreshSeconds: settings.sync.autoRefreshSeconds,
  });
}
