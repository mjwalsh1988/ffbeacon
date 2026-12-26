import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { currentNflSeason } from "@/lib/sleeper";
import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { ON_THE_CLOCK_LOAD_FAILED } from "@/lib/on-the-clock/load-failed-message";
import { loadSharedBoard } from "@/lib/on-the-clock/board-cache";
import { claimBoardBudget, BOARD_BUDGET_WINDOW_SECONDS } from "@/lib/on-the-clock/cache";
import { onTheClockIpKey } from "@/lib/on-the-clock/ip-key";
import { leagueReaderSignedIn } from "@/lib/league-reader";
import type { PlayerPool } from "@/lib/on-the-clock/types";
import { suspendedJson } from "@/lib/account-tracking/reader-access";

export const dynamic = "force-dynamic";

/**
 * GET /api/on-the-clock/board?format=<slug>&pool=<everyone|rookies>
 *
 * READ-ONLY. Returns the FF Beacon ranked board for a format. The value SOURCE is
 * forced to FF Beacon inside loadRankedBoard (On The Clock never uses the global
 * source selector); the FORMAT comes from the league's auto-detected slug (the
 * client passes the LeagueCard.formatSlug). No Sleeper call. The board is the same
 * for every viewer of a format, so player ids and values are public data.
 *
 * Each player also carries the latest Sleeper ADP for the format's market key
 * (player_market_snapshots, the nightly ingestion). `pool` only influences which
 * ADP market leads the candidate list (rookie drafts prefer Sleeper's rookie ADP
 * when it has data); it does not filter the returned players.
 *
 * Header-guarded, signed in readers only (401) and feature-gated, like the other
 * On The Clock routes, and counted against its own per-network budget. The built
 * board is shared between readers for a few minutes (lib/on-the-clock/board-cache).
 */

const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
} as const;

// Format slugs are lowercase kebab (e.g. "dynasty-ppr-sflex"); reject anything else
// before a DB lookup. The loader also validates existence against format_configs.
const FORMAT_SLUG_RE = /^[a-z0-9-]{1,64}$/;

const BOARD_FAILED_MESSAGE =
  "The player board could not be loaded. Reload the page to try again.";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: PRIVATE_HEADERS });
}

export async function GET(req: Request) {
  if (req.headers.get("x-requested-with") !== "ff-beacon") {
    return json({ error: "Invalid request" }, 403);
  }

  const url = new URL(req.url);
  const format = url.searchParams.get("format") ?? "";
  if (!FORMAT_SLUG_RE.test(format)) {
    return json({ error: "Invalid format." }, 400);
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

  // Fails CLOSED: a throttle that cannot answer must not open the door.
  let withinBudget: boolean;
  try {
    withinBudget = await claimBoardBudget(admin, onTheClockIpKey(req));
  } catch (err) {
    console.error("[on-the-clock/board] rate-limit guard failed", err);
    return json({ error: BOARD_FAILED_MESSAGE }, 500);
  }
  if (!withinBudget) {
    return json(
      {
        error: "Too many board requests from your network. Try again in a minute.",
        retryInSeconds: BOARD_BUDGET_WINDOW_SECONDS,
      },
      429,
    );
  }

  const poolParam = url.searchParams.get("pool");
  const pool: PlayerPool = poolParam === "rookies" ? "rookies" : "everyone";

  const board = await loadSharedBoard(admin, format, pool, currentNflSeason());

  // A failed load is a failed request, or the room would read it as "no
  // rankings". 500, not 503: the client reads 503 as the feature switched off.
  if (board.status === "error") {
    return board.errorReason === "unknown-format"
      ? json({ error: "That format was not found." }, 404)
      : json({ error: BOARD_FAILED_MESSAGE }, 500);
  }

  return json({ ok: true, board });
}
