"use server";

/**
 * Run a draft-room trade through Signal Check.
 *
 * The cockpit already totals both sides off the board the instant an asset is
 * added, which is fast and is not a grade. This action produces the real thing:
 * the same pipeline /tools/trade-calculator runs, with the calibration rules, the
 * consolidation and value-adjustment pass, the verdict thresholds, confidence,
 * and the written explanation.
 *
 * WHAT IS AND IS NOT TRUSTED FROM THE CLIENT
 * The client sends asset references only: FF Beacon player ids and pick
 * descriptors. It does NOT send values, totals, or a format. The format is
 * derived server-side from the cached Sleeper league, which is the same contract
 * the rest of On The Clock follows: inside a league view the format comes from
 * the league, never from the request. A caller can therefore ask us to price any
 * public player, which is exactly what the public Signal Check builder already
 * allows, and can assert nothing.
 */

import { suspendedRefusal } from "@/lib/account-tracking/reader-access";
import { createAdminClient } from "@/lib/supabase/admin";
import { leagueReaderSignedIn } from "@/lib/league-reader";
import {
  analyzeManualTrade,
  claimSignalCheckRunSlot,
  parseManualTradeInput,
  SLOW_DOWN_MESSAGE,
  UNREADABLE_TRADE_MESSAGE,
  type RunSignalCheckResult,
} from "@/lib/signal-check/run-manual";
import { loadSignalCheckSettings } from "@/lib/signal-check/settings";
import { loadOnTheClockSettings, readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { ON_THE_CLOCK_LOAD_FAILED } from "@/lib/on-the-clock/load-failed-message";
import { detectLeagueFormat, ffbeaconFormatCandidatesOrNull } from "@/lib/on-the-clock/format-detect";
import type { SleeperLeague } from "@/lib/sleeper";

const DRAFT_ID_RE = /^[0-9]{1,32}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKETS = new Set(["early", "mid", "late"]);

export type DraftTradeAssetInput =
  | { kind: "player"; playerId: string }
  | { kind: "pick"; season: number; round: number; pickPosition: "early" | "mid" | "late" };

export interface AnalyzeDraftTradeInput {
  draftId: string;
  sides: { a: DraftTradeAssetInput[]; b: DraftTradeAssetInput[] };
}

/**
 * The public builder's result, plus two things the room acts on: a code when the
 * caller's session has ended, and whether running the same trade again can work.
 */
export type AnalyzeDraftTradeResult =
  | Extract<RunSignalCheckResult, { ok: true }>
  | { ok: false; error: string; code?: "signed-out"; retry?: boolean };

/**
 * The most assets Signal Check grades on one side: the admin setting, read the
 * way the pipeline reads it. Null to a caller who cannot run a grade.
 */
export async function loadDraftTradeLimit(): Promise<number | null> {
  if (!(await leagueReaderSignedIn())) return null;
  if (await suspendedRefusal()) return null;
  return (await loadSignalCheckSettings(createAdminClient())).maxAssetsPerSide;
}

/** Null when any entry cannot be read, so nothing is ever left out quietly. */
function sanitizeSide(raw: unknown): DraftTradeAssetInput[] | null {
  if (!Array.isArray(raw)) return [];
  const out: DraftTradeAssetInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const o = item as Record<string, unknown>;
    if (o.kind === "player" && typeof o.playerId === "string" && UUID_RE.test(o.playerId)) {
      out.push({ kind: "player", playerId: o.playerId });
      continue;
    }
    if (o.kind !== "pick") return null;
    const season = Number(o.season);
    const round = Number(o.round);
    const bucket = typeof o.pickPosition === "string" ? o.pickPosition : "";
    if (
      !Number.isInteger(season) ||
      season < 2000 ||
      season > 2100 ||
      !Number.isInteger(round) ||
      round < 1 ||
      round > 10 ||
      !BUCKETS.has(bucket)
    ) {
      return null;
    }
    out.push({ kind: "pick", season, round, pickPosition: bucket as "early" | "mid" | "late" });
  }
  return out;
}

/**
 * Resolve the FF Beacon format for a draft from the cached Sleeper league. Falls
 * back to the admin default only when the league object was never captured,
 * which is the same fallback the room's own board load uses. Null means the
 * draft is not synced; "unread" means a read failed, which is neither.
 *
 * The RAW cached league object goes to the detector, not a rebuilt subset of it.
 * The old rebuild copied scoring_settings and roster_positions and dropped
 * `settings`, and `settings.type` is the only signal deriveLeagueFormat has for
 * dynasty vs redraft. Every draft-room trade therefore priced as redraft, and a
 * trade carrying a future pick was rejected outright as dynasty-only. Every
 * other reader of a stored league (Signal Check's import, the league pages, the
 * OG routes) passes the whole object through; this one now does too, so a field
 * the detector starts reading tomorrow cannot go missing again.
 */
async function resolveDraftFormat(
  draftId: string,
): Promise<{ slug: string | null } | "unread"> {
  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("on_the_clock_draft_cache")
    .select("league_metadata")
    .eq("sleeper_draft_id", draftId)
    .maybeSingle();
  if (error) return "unread";
  if (!row) return { slug: null };

  const league = (row.league_metadata ?? {}) as unknown as SleeperLeague;
  const rosterPositions = Array.isArray(league.roster_positions) ? league.roster_positions : [];

  // No roster_positions means the league fetch failed at sync time (or the row
  // predates migration 0180), so there is nothing to detect from.
  if (rosterPositions.length === 0) {
    const settings = await loadOnTheClockSettings(admin);
    return { slug: settings.sourceFormat.defaultFormatFallback };
  }

  const candidates = await ffbeaconFormatCandidatesOrNull(admin);
  if (!candidates) return "unread";
  const detected = detectLeagueFormat(league, candidates);
  if (detected) return { slug: detected.slug };
  const settings = await loadOnTheClockSettings(admin);
  return { slug: settings.sourceFormat.defaultFormatFallback };
}

export async function analyzeDraftTrade(raw: unknown): Promise<AnalyzeDraftTradeResult> {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "That trade could not be read. Please rebuild it and try again." };
  }
  const input = raw as Record<string, unknown>;
  const draftId = typeof input.draftId === "string" ? input.draftId : "";
  if (!DRAFT_ID_RE.test(draftId)) {
    return { ok: false, error: "That draft could not be found." };
  }

  const sidesRaw = (input.sides ?? {}) as Record<string, unknown>;
  const a = sanitizeSide(sidesRaw.a);
  const b = sanitizeSide(sidesRaw.b);
  if (!a || !b) {
    return { ok: false, error: UNREADABLE_TRADE_MESSAGE };
  }
  if (a.length === 0 && b.length === 0) {
    return { ok: false, error: "Add at least one asset to analyze a trade." };
  }

  // Refused before any settings read, rate limit claim or work.
  if (!(await leagueReaderSignedIn())) {
    return { ok: false, error: "Sign in to use On The Clock.", code: "signed-out" };
  }
  const blocked = await suspendedRefusal();
  if (blocked) return { ok: false, error: blocked };

  // The pipeline refuses a longer side too. Asked here first so that a trade it
  // will refuse does not use a rate limit slot.
  const { maxAssetsPerSide } = await loadSignalCheckSettings(createAdminClient());
  if (a.length > maxAssetsPerSide || b.length > maxAssetsPerSide) {
    return {
      ok: false,
      error: `Signal Check grades up to ${maxAssetsPerSide} ${maxAssetsPerSide === 1 ? "asset" : "assets"} on each side. Remove some and run it again.`,
    };
  }

  // Metered after the checks above and before any other database read. Same
  // bucket as the public builder, so the draft room is not a second budget for
  // the same pipeline.
  if (!(await claimSignalCheckRunSlot())) {
    return { ok: false, error: SLOW_DOWN_MESSAGE, retry: true };
  }

  const admin = createAdminClient();
  const settingsRead = await readOnTheClockSettings(admin);
  if (!settingsRead.ok) {
    return { ok: false, error: ON_THE_CLOCK_LOAD_FAILED, retry: true };
  }
  if (!settingsRead.settings.feature.enabled) {
    return { ok: false, error: "On The Clock is not available yet." };
  }

  const format = await resolveDraftFormat(draftId);
  if (format === "unread") {
    return {
      ok: false,
      error: "We could not load this league's format. Try again in a moment.",
      retry: true,
    };
  }
  const formatSlug = format.slug;
  if (!formatSlug) {
    return { ok: false, error: "That draft has not been synced yet." };
  }

  const parsed = parseManualTradeInput({ formatSlug, sides: { a, b } });
  if (!parsed) {
    return { ok: false, error: UNREADABLE_TRADE_MESSAGE };
  }

  // Straight through the public pipeline. Not saved: a draft-room what-if is a
  // scratchpad, and writing a row for every hypothetical would fill the table
  // with trades nobody made. Sharing goes through the builder as it always has.
  const result = await analyzeManualTrade(parsed, null);
  if (result.ok) return result;
  // The pipeline's other refusals answer the same way every time.
  const retry = result.error !== UNREADABLE_TRADE_MESSAGE && /try again\.$/i.test(result.error);
  return { ...result, retry };
}
