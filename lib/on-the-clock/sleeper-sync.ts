/**
 * Server-only sync helper for On The Clock. This is the ONLY path that calls
 * Sleeper to write the cache. The Phase 3 POST /draft/sync route will call
 * performDraftSync; it is NOT wired to any route yet.
 *
 * Flow (matches ON-THE-CLOCK-PLAN.md section 4):
 *   resolve league_id/season (from args, the Sleeper draft object, or the cache)
 *   -> claim_on_the_clock_sync (durable 30s lock)
 *        not claimed -> return cached shape + status (cooldown | synced-by-other)
 *        claimed     -> fetch Sleeper draft/picks/users/rosters
 *                       -> resolve sleeper_player_id -> player_id once, here
 *                       -> upsert draft + pick cache rows
 *                       -> complete_on_the_clock_sync (advances last_synced_at)
 *   on Sleeper failure -> release_on_the_clock_sync (clears lock, no cooldown
 *                         advance) and return the existing cache + a safe error
 *
 * Player-id mapping is done ONCE here and stored on the pick row, so the read path
 * and Realtime never re-map per viewer.
 */

import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { withoutLeagueChat } from "@/lib/sleeper-league-chat";
import {
  getSleeperDraft,
  getSleeperDraftAutopickers,
  getSleeperDraftPicksOrNull,
  getSleeperLeagueUsersOrNull,
  getSleeperRostersOrNull,
  getSleeperTradedPicksOrNull,
  lookupSleeperLeague,
  type SleeperDraft,
} from "@/lib/sleeper";
import { mapSleeperToPlayerIds } from "@/lib/players/sleeper-map";
import { recordDraftSelections } from "@/lib/draft-selections";
import { recordPickObservations } from "./pick-observations";
import { sanitizeSleeperPlayerId } from "./validation";
import {
  claimSync,
  completeSync,
  releaseSync,
  writeSyncPicks,
  readDraftCache,
  claimIpBudget,
  IP_BUDGET_WINDOW_SECONDS,
} from "./cache";
import { ffbeaconFormatCandidates, detectLeagueFormat } from "./format-detect";
import { inferPlayerPool } from "./draft-derive";
import type { SyncOutcome } from "./types";

type Client = SupabaseClient<Database>;
type PickInsert = Database["public"]["Tables"]["on_the_clock_pick_cache"]["Insert"];

export interface PerformSyncParams {
  draftId: string;
  /** Optional. Resolved from the Sleeper draft object or cache when absent. */
  leagueId?: string;
  /** Optional. Resolved from the Sleeper draft object or cache when absent. */
  season?: string;
  cooldownSeconds: number;
  lockSeconds: number;
  /** Trusted client IP for the identifier-independent Sleeper fan-out budget
   * (FFB-SEC-002). Checked after the per-draft claim is won, so cache hits and
   * cooldown denials never consume budget, or before the unhinted Sleeper lookup
   * of a cold draft, whichever comes first, and only once per call. Omit to skip
   * (e.g. server-internal syncs). */
  ipKey?: string;
  /**
   * The last_synced_at of the snapshot the caller already holds, if any.
   *
   * A room that refreshes itself every minute spends most of its attempts being
   * told the cooldown has not elapsed. When the caller's stamp matches the one the
   * claim just read, nothing has been fetched from Sleeper since it last looked, so
   * there is nothing to send: the read is skipped and `cache` comes back null,
   * which the caller reads as "keep what you have". Compared as an opaque string,
   * and only ever used to decide whether to skip a read.
   */
  knownLastSyncedAt?: string;
}

/** Sleeper uses "0" as an empty-roster-slot placeholder; never store it. */
function validPlayerId(id: unknown): id is string {
  return typeof id === "string" && id.length > 0 && id !== "0";
}

/**
 * Sleeper's draft start_time is epoch milliseconds. Returns null for anything
 * that is not a real instant rather than letting `new Date(NaN).toISOString()`
 * throw a RangeError inside the ledger write.
 */
function epochMsToIso(value: unknown): string | null {
  const ms = Number(value);
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * FFB-SEC-003: resolve the AUTHORITATIVE league binding for a draft. The Sleeper draft
 * object is the source of truth; any client-supplied league_id/season are hints only.
 * A hint that disagrees with the draft object is ignored (and flagged as mismatched) so
 * a crafted request can never bind a draft to the wrong league in the shared cache.
 * When the draft object omits a value, the hint is used as a fallback.
 */
export function resolveAuthoritativeBinding(
  draft: { league_id?: string | null; season?: string | null },
  hintLeagueId: string,
  hintSeason: string,
): { leagueId: string; season: string; mismatched: boolean } {
  const leagueId = draft.league_id || hintLeagueId;
  const season = draft.season || hintSeason;
  const mismatched = Boolean(
    draft.league_id && hintLeagueId && draft.league_id !== hintLeagueId,
  );
  return { leagueId, season, mismatched };
}

/** The visitor gets one plain sentence; the real reason goes to the server log. */
function logSyncError(what: string, draftId: string, error: unknown): void {
  console.error(`[on-the-clock/sync] ${what} failed for draft ${draftId}`, error);
}

async function cacheOutcome(
  admin: Client,
  draftId: string,
  status: SyncOutcome["status"],
  cooldownRemainingSeconds: number,
  error?: string,
): Promise<SyncOutcome> {
  const cache = await readDraftCache(admin, draftId);
  return {
    status,
    cooldownRemainingSeconds,
    lastSyncedAt: cache?.draft.lastSyncedAt ?? null,
    cache,
    ...(error ? { error } : {}),
  };
}

/**
 * Run a sync for one draft through the durable lock. Always returns the current
 * shaped cache (when one exists) so the caller can render regardless of status.
 */
export async function performDraftSync(admin: Client, params: PerformSyncParams): Promise<SyncOutcome> {
  const { draftId, cooldownSeconds, lockSeconds } = params;

  // 1. Resolve league_id + season. Prefer caller-supplied (the normal path, where
  //    the client already knows them from the leagues route) so the claim happens
  //    with no pre-fetch. Otherwise look them up from the Sleeper draft object
  //    (cold start), then from the existing cache row as a last resort.
  let leagueId = params.leagueId;
  let season = params.season;
  let draftObj: SleeperDraft | null = null;
  // True once this call has paid the per-IP budget, so the won-claim check in
  // step 3 does not charge the same request twice.
  let ipBudgetClaimed = false;

  if (!leagueId || !season) {
    // The unhinted lookup is a Sleeper request made BEFORE the per-draft claim,
    // so the claim cannot limit it: a caller walking made-up draft ids has no
    // cached row, gets no hint, and would spend one Sleeper request per id with
    // nothing counted. The per-IP budget is charged here first. Only a cold
    // draft reaches this branch (a cached draft supplies its own hint), so a
    // room refreshing itself never pays it.
    if (params.ipKey) {
      let withinBudget: boolean;
      try {
        withinBudget = await claimIpBudget(admin, params.ipKey);
      } catch (err) {
        logSyncError("rate limit claim", draftId, err);
        withinBudget = false;
      }
      if (!withinBudget) {
        return cacheOutcome(
          admin,
          draftId,
          "rate-limited",
          IP_BUDGET_WINDOW_SECONDS,
          "Too many draft lookups from your network. Try again in a minute.",
        );
      }
      ipBudgetClaimed = true;
    }
    draftObj = await getSleeperDraft(draftId);
    if (draftObj) {
      leagueId = leagueId ?? draftObj.league_id ?? undefined;
      season = season ?? draftObj.season;
    } else {
      logSyncError("Sleeper draft request", draftId, "no answer");
    }
  }
  if (!leagueId || !season) {
    const existing = await readDraftCache(admin, draftId);
    if (existing) {
      leagueId = leagueId ?? existing.draft.sleeperLeagueId;
      season = season ?? existing.draft.season;
    }
  }
  if (!leagueId || !season) {
    return cacheOutcome(admin, draftId, "error", 0, "Could not find this draft on Sleeper.");
  }

  // 2. Claim the durable lock.
  let claim;
  try {
    claim = await claimSync(admin, { draftId, leagueId, season, cooldownSeconds, lockSeconds });
  } catch (err) {
    logSyncError("sync claim", draftId, err);
    return cacheOutcome(admin, draftId, "error", 0, "Sync is temporarily unavailable. Try again shortly.");
  }

  if (!claim.claimed) {
    // Denied claims are the common case for a room that refreshes itself, and
    // most of them have nothing to report. Skip the read entirely when the caller
    // is already holding the exact snapshot the claim just looked at.
    const unchanged =
      params.knownLastSyncedAt !== undefined &&
      claim.lastSyncedAt !== null &&
      params.knownLastSyncedAt === claim.lastSyncedAt;
    const cache = unchanged ? null : await readDraftCache(admin, draftId);
    return {
      status: claim.lockedByOther ? "synced-by-other" : "cooldown",
      cooldownRemainingSeconds: claim.cooldownRemainingSeconds,
      lastSyncedAt: claim.lastSyncedAt,
      cache,
    };
  }

  // 3. We won the claim: fetch Sleeper and upsert. Release the lock on any failure
  //    so the user can retry before the cooldown.
  //
  //    The lock can run out under a slow Sleeper read and be claimed again. Every
  //    write to the live board is conditional on this run's token; the two ledgers
  //    below run only after that check has passed. No token means the database has
  //    none yet.
  const token = claim.lockToken ?? null;
  const superseded = () => cacheOutcome(admin, draftId, "synced-by-other", cooldownSeconds);
  try {
    // FFB-SEC-002: identifier-independent per-IP budget for the Sleeper fan-out.
    // Checked after the per-draft claim was won, so cache hits and cooldown denials
    // (passive polling, which is what a room refreshing itself mostly produces)
    // never consume budget. Fails closed and releases the lock so the cooldown does
    // not advance on a denial.
    //
    // It sits ABOVE the getSleeperDraft below on purpose. A caller that omits the
    // league hint reaches this function with no draft object, and checking the
    // budget afterwards meant an exhausted network still spent one Sleeper request
    // per attempt: a script walking made-up draft ids won every claim (no row
    // exists yet), spent the lookup, and only then was refused. The budget has to
    // come before the first Sleeper call of the won claim, not before the rest.
    if (params.ipKey && !ipBudgetClaimed) {
      let withinBudget: boolean;
      try {
        withinBudget = await claimIpBudget(admin, params.ipKey);
      } catch (err) {
        logSyncError("rate limit claim", draftId, err);
        withinBudget = false;
      }
      if (!withinBudget) {
        await releaseSync(admin, draftId, token);
        return cacheOutcome(
          admin,
          draftId,
          "rate-limited",
          IP_BUDGET_WINDOW_SECONDS,
          "Too many draft lookups from your network. Try again in a minute.",
        );
      }
    }

    if (!draftObj) draftObj = await getSleeperDraft(draftId);
    if (!draftObj) {
      logSyncError("Sleeper draft request", draftId, "no answer");
      await releaseSync(admin, draftId, token);
      return cacheOutcome(admin, draftId, "error", 0, "Could not reach Sleeper. Try again shortly.");
    }

    // FFB-SEC-003: the Sleeper draft object is the AUTHORITATIVE league binding. Any
    // client-supplied league_id/season are hints only; a mismatch is ignored in favor
    // of the draft's true league so a crafted request cannot poison the shared cache,
    // and every resync self-heals a previously poisoned row.
    const binding = resolveAuthoritativeBinding(draftObj, leagueId, season);
    if (binding.mismatched) {
      console.warn(
        `[on-the-clock] ignoring mismatched league_id hint for draft ${draftId} (authoritative league from draft object used)`,
      );
    }
    const authoritativeLeagueId = binding.leagueId;
    const authoritativeSeason = binding.season;

    // All league fetches use the AUTHORITATIVE league id, never the hint.
    // The LEAGUE object joins the fan-out because scoring_settings and
    // roster_positions are what every points-based feature scores through (Draft
    // Pulse, the marginal starting-lineup engine, draft grades). It is one extra
    // request inside the existing per-draft cooldown and IP budget.
    //
    // Every fetch keeps its null: `[]` means Sleeper answered and there is
    // nothing there, `null` means the request failed and we know nothing. A
    // failed read never overwrites the stored copy, and the reverted-pick
    // cleanup below deletes on the strength of the picks answer.
    const [fetchedPicks, fetchedUsers, fetchedRosters, fetchedTradedPicks, lookup] = await Promise.all([
      getSleeperDraftPicksOrNull(draftId),
      getSleeperLeagueUsersOrNull(authoritativeLeagueId),
      getSleeperRostersOrNull(authoritativeLeagueId),
      getSleeperTradedPicksOrNull(authoritativeLeagueId),
      lookupSleeperLeague(authoritativeLeagueId),
    ]);
    // No picks, no sync. Everything below writes on the strength of this answer:
    // pick_count, the pick rows themselves, and the reverted-pick cleanup that
    // deletes anything above the highest pick number in it. A throttled or 5xx
    // response used to arrive here as an empty array and take all three of those
    // with it, wiping the cached board and pinning it empty for the whole
    // cooldown. Failing the sync outright releases the lock WITHOUT advancing
    // the cooldown, so the next attempt can retry immediately.
    if (fetchedPicks === null) {
      throw new Error(`sleeper picks fetch failed for draft ${draftId}`);
    }
    const picks = fetchedPicks;

    // A league Sleeper has removed still has a board: store the picks and status
    // and leave every league column as it was. The snapshot builder never
    // finalizes such a draft.
    const leagueRemoved = lookup.status === "not_found";
    const league = lookup.status === "found" ? lookup.league : null;
    const users = leagueRemoved ? null : fetchedUsers;
    const rosters = leagueRemoved ? null : fetchedRosters;
    const tradedPicks = leagueRemoved ? null : fetchedTradedPicks;

    // A finished draft is stamped complete only from a complete read: the
    // snapshot is frozen from this row and never rebuilt. A live draft carries
    // on, keeping whatever is stored for the part that did not answer.
    if (
      draftObj.status === "complete" &&
      !leagueRemoved &&
      (!users || !rosters || !tradedPicks || !league)
    ) {
      throw new Error(`sleeper league read incomplete for finished draft ${draftId}`);
    }

    // Resolve every drafted player's id once, here.
    const sleeperPlayerIds = picks
      .map((p) => p.player_id)
      .filter((id): id is string => validPlayerId(id));
    const idMap = await mapSleeperToPlayerIds(admin, sleeperPlayerIds);

    const leagueUsersJson = users?.map((u) => ({
      user_id: u.user_id,
      display_name: u.display_name ?? null,
      username: u.username ?? null,
      team_name:
        typeof u.metadata?.team_name === "string" && u.metadata.team_name.trim() !== ""
          ? u.metadata.team_name
          : null,
      avatar: u.avatar ?? null,
    }));
    const rostersJson = rosters?.map((r) => ({
      roster_id: r.roster_id,
      owner_id: r.owner_id ?? null,
      co_owners: Array.isArray(r.co_owners) ? r.co_owners : [],
      players: (r.players ?? []).filter(validPlayerId),
    }));

    // What the last sync stored, read BEFORE the cache row below overwrites it.
    // The count lets the ledgers take only the new picks instead of the whole
    // array on every poll of a live draft; the status says whether this is the
    // first sync to see the draft finished.
    const { data: priorCache } = await admin
      .from("on_the_clock_draft_cache")
      .select("pick_count, draft_status")
      .eq("sleeper_draft_id", draftId)
      .maybeSingle();
    const existingPickCount = priorCache?.pick_count ?? 0;
    const firstComplete =
      draftObj.status === "complete" && priorCache?.draft_status !== "complete";

    const pickRows: PickInsert[] = picks.map((p) => {
      const sleeperPid = sanitizeSleeperPlayerId(p.player_id);
      const playerId = sleeperPid ? (idMap.get(sleeperPid) ?? null) : null;
      return {
        sleeper_draft_id: draftId,
        pick_no: p.pick_no,
        round: p.round ?? null,
        draft_slot: p.draft_slot ?? null,
        roster_id: p.roster_id ?? null,
        picked_by: p.picked_by ?? null,
        sleeper_player_id: sleeperPid,
        player_id: playerId,
        is_keeper: p.is_keeper === true,
        metadata: (p.metadata ?? {}) as Json,
        updated_at: new Date().toISOString(),
      };
    });

    // A commissioner can REVERT picks, and Sleeper simply stops returning them.
    // Upserting alone never removes a row, so a reverted pick stayed on the board
    // forever, kept its player off the available list, and kept counting toward
    // a roster. Sleeper always returns picks 1..N with no gaps, so anything above
    // the highest pick in this payload no longer exists.
    //
    // Safe to delete on: a failed fetch never reaches this line (see the guard
    // above), so an empty payload here really does mean an empty draft, which is
    // what a reset draft looks like.
    const highestPickNo = picks.reduce((max, p) => Math.max(max, Number(p.pick_no) || 0), 0);
    if (token) {
      // Token check, upsert and cleanup in one database transaction.
      const written = await writeSyncPicks(admin, {
        draftId,
        token,
        picks: pickRows as unknown as Json,
        highestPickNo,
      });
      if (!written) return superseded();
    } else {
      if (pickRows.length > 0) {
        const { error: pickErr } = await admin
          .from("on_the_clock_pick_cache")
          .upsert(pickRows, { onConflict: "sleeper_draft_id,pick_no" });
        if (pickErr) throw new Error(`pick cache upsert failed: ${pickErr.message}`);
      }
      const { error: staleErr } = await admin
        .from("on_the_clock_pick_cache")
        .delete()
        .eq("sleeper_draft_id", draftId)
        .gt("pick_no", highestPickNo);
      // Never fail a good sync over the cleanup: the picks that DO exist are
      // already correct, and the next sync retries this.
      if (staleErr) {
        console.error("[on-the-clock/sync] reverted-pick cleanup failed", staleErr.message);
      }
    }

    // The draft row goes last: it stamps the status and the pick count, and a
    // finished draft must not say "complete" before its picks are stored. (The
    // claim already created the row the pick rows reference.)
    const draftRow = {
      sleeper_draft_id: draftId,
      sleeper_league_id: authoritativeLeagueId,
      season: authoritativeSeason,
      draft_status: draftObj.status ?? null,
      draft_type: draftObj.type ?? null,
      pick_count: picks.length,
      metadata: withoutLeagueChat(draftObj) as unknown as JsonColumn,
      // A column is written only when Sleeper actually answered for it. A
      // failed fetch must not blank the team names, the ownership or the
      // scoring map captured by an earlier sync.
      ...(leagueUsersJson ? { league_users: leagueUsersJson as unknown as Json } : {}),
      ...(rostersJson ? { rosters: rostersJson as unknown as Json } : {}),
      ...(tradedPicks ? { traded_picks: tradedPicks as unknown as JsonColumn } : {}),
      ...(league
        ? { league_metadata: withoutLeagueChat(league) as unknown as JsonColumn }
        : {}),
      updated_at: new Date().toISOString(),
    };
    if (token) {
      // The claim created the row, so this is an update that matches nothing once
      // a newer claim has replaced the token.
      const { data: stamped, error: draftErr } = await admin
        .from("on_the_clock_draft_cache")
        .update(draftRow)
        .eq("sleeper_draft_id", draftId)
        .filter("sync_token", "eq", token)
        .select("sleeper_draft_id");
      if (draftErr) throw new Error(`draft cache update failed: ${draftErr.message}`);
      if (!stamped || stamped.length === 0) return superseded();
    } else {
      const { error: draftErr } = await admin
        .from("on_the_clock_draft_cache")
        .upsert(draftRow, { onConflict: "sleeper_draft_id" });
      if (draftErr) throw new Error(`draft cache upsert failed: ${draftErr.message}`);
    }

    // Only the picks that are NEW since the last sync. A live room polls every
    // few seconds, and re-upserting the whole array each time meant a two-hour
    // draft wrote on the order of 130,000 rows to persist 180 real picks, each
    // carrying a raw Sleeper object in metadata, with the index churn and dead
    // tuples that implies. `pickCount` is what the previous completeSync
    // stored, so picks numbered above it are treated as new. That misses a pick
    // whose ledger write failed, one undone and remade between two syncs, and
    // any pick numbered below a count that ran ahead of it, so the ledger takes
    // the whole list once, on the first sync that sees the draft complete. The
    // timing ledger never does: it would date old picks to now.
    //
    // Hoisted above both non-fatal side-write blocks below (the draft-selections
    // ledger and the pick-observations timing ledger) so a failure in one can
    // never hide the picks the other one needed. Pure array math; cannot throw.
    const alreadyRecorded = Number(existingPickCount ?? 0);
    const newPicks =
      alreadyRecorded > 0 ? picks.filter((p) => Number(p.pick_no) > alreadyRecorded) : picks;
    const ledgerPicks = firstComplete ? picks : newPicks;

    // The durable ledger (draft_selections). Every pick this room sees is also a
    // data point for the Beacon Steals market model, and the live cache above is
    // the wrong place to keep it: its rows are DELETED on a commissioner revert,
    // and the draft context lives in a different table.
    //
    // Fully non-fatal and awaited AFTER the cache is consistent. A live draft
    // must never fail because an analytics write did. The id map is handed over
    // rather than re-resolved, so this costs no extra player lookup.
    try {
      // Both of these are effectively static (13 format rows and one source row)
      // and the result is discarded when the league object failed to load, so
      // they are skipped entirely rather than run on every poll.
      const candidates =
        league && ledgerPicks.length > 0 ? await ffbeaconFormatCandidates(admin) : [];
      const detected = league && candidates.length > 0 ? detectLeagueFormat(league, candidates) : null;
      const rounds = Number(draftObj.settings?.rounds ?? 0);
      const teams = Number(draftObj.settings?.teams ?? 0);
      const seasonNum = Number(authoritativeSeason);
      if (ledgerPicks.length > 0 && Number.isFinite(seasonNum) && seasonNum > 0) {
        const finalDraft = draftObj;
        const record = () => recordDraftSelections(
          admin,
          ledgerPicks,
          {
            sleeperDraftId: draftId,
            sleeperLeagueId: authoritativeLeagueId,
            season: seasonNum,
            draftType: finalDraft.type ?? null,
            draftStatus: finalDraft.status ?? null,
            // Null when the league object failed to load this time. A null
            // never overwrites a stored format, and the full send at completion
            // fills the rows that went in without one.
            formatSlug: detected?.slug ?? null,
            playerPool: detected ? inferPlayerPool({ formatSlug: detected.slug, rounds }) : null,
            teams: Number.isFinite(teams) && teams > 0 ? teams : null,
            rounds: Number.isFinite(rounds) && rounds > 0 ? rounds : null,
            draftedAt: epochMsToIso(finalDraft.start_time),
            ingestSource: "on_the_clock",
          },
          { playerIdBySleeperId: idMap },
        );
        let result = await record();
        // The full send runs once, so it gets a second try.
        if (result?.ok === false) {
          logSyncError("draft-selections write", draftId, result.error);
          if (firstComplete) {
            result = await record();
            if (result?.ok === false) {
              logSyncError("draft-selections retry", draftId, result.error);
            }
          }
        }
      }
    } catch (ledgerErr) {
      console.error("[on-the-clock/sync] draft-selections ledger write failed", ledgerErr);
    }

    // Real per-pick draft timing (MP-T018, docs/manager-pulse/manager-pulse-plan.md 2.3B/C).
    // Sleeper never timestamps a pick; the first moment THIS poll sees it is
    // the only honest measurement we get, so it is written to
    // draft_pick_observations rather than being lost with the cache row it
    // rides on. Fully non-fatal, same reasoning as the ledger write above: a
    // live draft must never fail because this telemetry write did.
    try {
      if (newPicks.length > 0) {
        // The gap since the PREVIOUS poll's completion, read before this sync's
        // own fetch work. Null on the very first sync of a draft (claimSync
        // returns no prior last_synced_at), which is exactly when there is no
        // honest gap to report.
        const previous = claim.lastSyncedAt ? Date.parse(claim.lastSyncedAt) : NaN;
        const pollGapMs = Number.isFinite(previous) ? Math.max(0, Date.now() - previous) : null;

        // Autopick is a LIVE-ONLY signal: Sleeper's draft_autopickers query
        // returns [] once a draft completes, so asking on a finished draft
        // would write was_autopick: false for every pick, which is a false
        // fact about a room nobody is running anymore.
        const autopickerIds =
          draftObj.status === "drafting" ? await getSleeperDraftAutopickers(draftId) : null;

        const observationSeasonNum = Number(authoritativeSeason);
        await recordPickObservations(admin, {
          sleeperDraftId: draftId,
          season:
            Number.isFinite(observationSeasonNum) && observationSeasonNum > 0
              ? observationSeasonNum
              : null,
          picks: newPicks,
          pollGapMs,
          autopickerIds,
        });
      }
    } catch (observationErr) {
      console.error("[on-the-clock/sync] pick-observations write failed", observationErr);
    }

    await completeSync(admin, {
      draftId,
      pickCount: picks.length,
      status: draftObj.status ?? null,
      token,
    });

    return cacheOutcome(admin, draftId, "synced", cooldownSeconds);
  } catch (err) {
    logSyncError("sync", draftId, err);
    // Best-effort release; never let a release failure mask the original error.
    await releaseSync(admin, draftId, token).catch((releaseErr: unknown) => {
      logSyncError("lock release", draftId, releaseErr);
    });
    return cacheOutcome(admin, draftId, "error", 0, "Sync failed. Try again shortly.");
  }
}
