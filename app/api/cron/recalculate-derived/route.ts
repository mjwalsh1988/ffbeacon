import { NextResponse, after } from "next/server";
import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { runSeedRankings } from "@/lib/seed-rankings";
import { pruneScoutActivityCounters } from "@/lib/signal-scout/counter-retention";
import { pruneVisitorHashes } from "@/lib/visitor-hash-retention";
import { runCalculateTrends } from "@/lib/calculate-trends";
import { recordCronRun } from "@/lib/cron-runs";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { loadOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { getActiveFormats } from "@/lib/source";
import { submitIndexNow } from "@/lib/indexnow";
import { refreshRosterRates } from "@/lib/waiver-wire/roster-rates";
import { START_BUDGET_MS, saveWaiverBoards } from "@/lib/waiver-wire/save-boards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Record the run as failed 20 seconds before Vercel would kill it, so a night
 * that runs long leaves an error row (and an email) rather than a row stuck on
 * "running". The run takes 150 to 180 seconds today (2026-09-27 to 09-29), of
 * which calculate-trends is 140 to 166: roughly a thousand sequential 1,000-row
 * pages of player_value_history. That read is the one place a real saving
 * lives: splitting the captured_at window into four ranges read concurrently
 * (loadAllHistory already re-sorts by id, so the output is order-independent)
 * would cut that read to about a quarter. It is a change to
 * lib/calculate-trends.ts, not to this route, and has not been made yet.
 */
const RUN_BUDGET_MS = 280_000;
/** The most one run spends deleting old Signal Scout counters. */
const SCOUT_PRUNE_BUDGET_MS = 20_000;

/**
 * GET /api/cron/recalculate-derived
 *
 * Vercel Cron entry point for the global derived recalculation that follows
 * the two value syncs. Runs:
 *   1. seed-rankings (rebuild rankings table from latest player_value_history)
 *   2. calculate-trends (rebuild player_value_trends pre-calc)
 *   3. player_roster_exposure (how commonly each player is rostered anywhere)
 *   3b. player_roster_rates (what share of this season's leagues roster each
 *      player, which is the waiver board's availability column)
 *   3c. waiver_wire_boards (the live week's board, saved once before its claims
 *      run so the week's page can show it later; formats and sources, no league)
 *
 * The FAAB clearing-price cells used to rebuild here once a week. They moved
 * to their own incremental cron, /api/cron/faab-priors, on 2026-11-12, when
 * that weekly rebuild pushed this job past its time budget.
 *
 * It also carries the global, deletion-only retention prunes that have nowhere
 * better to live: the rate-limit ledgers, the Signal Scout activity counters,
 * old visitor hashes and the On The Clock caches. Each is
 * non-fatal and none of them recompute anything.
 *
 * The roster-exposure rebuild is one aggregate over every roster row and
 * ITERATES NO LEAGUES, which is why it belongs here rather than on demand. It
 * is the denominator behind Manager Pulse favorites: without it, a player
 * everybody rosters reads as a preference, and every manager's favorites list
 * would be the same list of good players. Measured at 3,704 rosters it is about
 * 310ms, but it grows with the number of leagues anyone has ever opened, which
 * is exactly why it is not computed per report.
 *
 * These are global, player-level tables, not per-league. League Pulse power
 * rankings are NOT recomputed here: that is done on demand when a league deep
 * view loads, via pulseLeague() -> calculateLeaguePowerRankings() in
 * lib/league-pulse.ts. Recomputing every stored league nightly does not scale
 * to tens of thousands of leagues, and unviewed leagues never need a cache row.
 * For a manual one-off recompute use `npm run calculate:power-rankings`. The
 * same holds for Power Pulse and Positional WAR. The only Positional WAR work
 * here is a single deletion against the fingerprint-keyed sharing table, which
 * iterates no leagues.
 *
 * Scheduled in vercel.json to fire AFTER both sync-ktc (03:00 ET) and
 * sync-fantasycalc (04:00 ET) so derived tables reflect the freshest values.
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` only.
 */
export async function GET(req: Request) {
  const cronAuth = verifyCronRequest(req);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  const supabase = createAdminClient();
  try {
    const result = await recordCronRun(supabase, "recalculate-derived", async () => {
      const started = Date.now();
      const rankings = await runSeedRankings(supabase);
      const trends = await runCalculateTrends(supabase);

      // Rankings and trends just rebuilt from the freshest value sync; push
      // every format page to IndexNow. Fired via after() so a slow or failed
      // ping never adds to this cron's own duration, and gated on both rebuilds
      // actually succeeding: a failed rankings rebuild leaves the previous rows
      // in place, so there is nothing new to push. /rankings itself is not
      // pushed: since 2026-09-11 it is a directory of these boards whose content
      // does not change nightly, and IndexNow asks for changed URLs only.
      if (rankings.ok && trends.ok) {
        const activeFormats = await getActiveFormats(supabase);
        const urls = activeFormats.map((format) => `/rankings/${format.slug}`);
        after(() => submitIndexNow(urls));
      }

      // Non-fatal, like every other prune on this job. A failed rebuild leaves
      // the previous one in place, and Manager Pulse degrades to ranking
      // favorites without the popularity denominator rather than breaking.
      let rosterExposure: unknown = null;
      try {
        const { data, error } = await supabase.rpc("rebuild_player_roster_exposure");
        if (error) throw new Error(error.message);
        rosterExposure = data;
      } catch (err) {
        console.error(
          "[recalculate-derived] player_roster_exposure rebuild failed:",
          err instanceof Error ? err.message : err,
        );
        rosterExposure = { rebuilt: false, reason: "error" };
      }

      // The waiver board's availability column: what share of this season's
      // synced LEAGUES already roster each player, split dynasty and redraft.
      //
      // A different question from the exposure rebuild above, and deliberately
      // a different table (see the header of migration 0292). That one is a
      // share of roster ROWS across every season, which tops out near 8 percent
      // and normalizes a favorites list. This one is a share of LEAGUES in one
      // season, which is what "rostered in 41 percent" means on a waiver page.
      //
      // Same shape as its neighbors: ONE AGGREGATE OVER ROSTER ROWS, ITERATING
      // NO LEAGUE and making no Sleeper request, which is what keeps it on a
      // global cron rather than on demand. Non-fatal: a failed rebuild leaves
      // the previous counts in place, which are a day old rather than wrong.
      let rosterRates: unknown = null;
      try {
        rosterRates = await refreshRosterRates(supabase);
      } catch (err) {
        console.error(
          "[recalculate-derived] player_roster_rates rebuild failed:",
          err instanceof Error ? err.message : err,
        );
        rosterRates = { rebuilt: false, reason: "error" };
      }

      // Fresh values/trends -> bust the profile value caches.
      revalidateTag(CACHE_TAGS.playerValues);

      // The saved copy of this week's waiver board, chained after the rankings,
      // trends and roster rates it is built from. Skipped when any of them
      // failed: the first save of a week is kept for good.
      let waiverBoards: unknown = null;
      // A failed rebuild threw above. An empty list means no league is stored,
      // so no rate was built either.
      const ratesBuilt =
        Array.isArray(rosterRates) && rosterRates.length > 0;
      if (rankings.ok && trends.ok && ratesBuilt) {
        try {
          // A slow night leaves the boards less time, with room for the
          // boards already started and the prunes below.
          const timeLeft = RUN_BUDGET_MS - (Date.now() - started) - 40_000;
          const saved = await saveWaiverBoards(
            supabase,
            Date.now(),
            Math.max(0, Math.min(START_BUDGET_MS, timeLeft)),
          );
          // A board not saved today is not saved at all, so it is reported.
          const missed = saved.failed + saved.deferred + saved.incomplete;
          waiverBoards = missed > 0 ? { ...saved, reason: "error" } : saved;
        } catch (err) {
          console.error(
            "[recalculate-derived] waiver board save failed:",
            err instanceof Error ? err.message : err,
          );
          waiverBoards = { saved: 0, reason: "error" };
        }
      } else {
        waiverBoards = { saved: 0, reason: "error", skipped: "inputs-failed" };
      }

      // The FAAB clearing-price priors moved to their own incremental cron,
      // /api/cron/faab-priors, on 2026-11-12: their weekly full rebuild ran
      // this job past its 280-second budget.

      // Bounded retention prune for the On The Clock rate-limit ledgers (FFB-SEC-002).
      // Global and deletion-only (never per-league), so it belongs on this global cron.
      // Non-fatal: a prune failure must never fail the derived recalc.
      let rateLimitLedgerRowsDeleted: number | null = null;
      try {
        const { data } = await supabase.rpc(
          "cleanup_on_the_clock_rate_limits" as never,
          { p_max_age_hours: 24 } as never,
        );
        rateLimitLedgerRowsDeleted = typeof data === "number" ? data : null;
        const { data: genericDeleted } = await supabase.rpc(
          "cleanup_rate_limit_hits" as never,
          { p_max_age_hours: 24 } as never,
        );
        if (typeof genericDeleted === "number") {
          rateLimitLedgerRowsDeleted = (rateLimitLedgerRowsDeleted ?? 0) + genericDeleted;
        }
      } catch (pruneErr) {
        console.error("[cron/recalculate-derived] rate-limit ledger prune failed", pruneErr);
      }

      // Signal Scout's abuse-guard counters: one row per identity, action and
      // day, kept past the admin page's 7-day read. Deleted in batches inside a
      // time budget, so a backlog clears over several nights. Non-fatal.
      let scoutCounterRowsDeleted: number | null = null;
      try {
        // Leaves the prunes below the last 30 seconds of the run.
        const pruned = await pruneScoutActivityCounters(supabase, {
          deadlineMs: Math.min(Date.now() + SCOUT_PRUNE_BUDGET_MS, started + RUN_BUDGET_MS - 30_000),
        });
        scoutCounterRowsDeleted = pruned.deleted;
        console.info(
          `[cron/recalculate-derived] Signal Scout counter rows deleted: ${pruned.deleted}${pruned.finished ? "" : ", stopped at the time limit"}`,
        );
      } catch (pruneErr) {
        console.error("[cron/recalculate-derived] Signal Scout counter prune failed", pruneErr);
      }

      // Guest address hashes and league sync limit rows past their keeping time
      // (audit 1114). Two statements, iterating no league. Non-fatal.
      let visitorHashRowsCleared: number | null = null;
      try {
        visitorHashRowsCleared = await pruneVisitorHashes(supabase);
      } catch (pruneErr) {
        console.error("[cron/recalculate-derived] visitor hash prune failed", pruneErr);
      }

      // Bounded retention prune for the On The Clock caches. Deletion only, and it
      // never touches a draft: drafts and their picks are what this tool observed
      // happening and are kept permanently (see migration 0205). What it clears is
      // the projection cache, which is a recomputable sweep of weekly projections
      // keyed on a league's scoring shape rather than on any draft, plus pulse rows
      // orphaned by a manual deletion. It recomputes nothing per draft or per
      // league, which is what keeps it on this global cron.
      //
      // Migrations 0113 and 0185 both built this function and both deliberately
      // left the wiring for later. Later is now: without a caller, the projection
      // cache grows about a megabyte per distinct league scoring shape, and that
      // signature comes from user-controlled scoring settings, so it is unbounded.
      //
      // Non-fatal, like the prunes around it.
      let onTheClockCacheRowsDeleted: {
        drafts?: number;
        projections?: number;
        pulses?: number;
      } | null = null;
      try {
        const otcSettings = await loadOnTheClockSettings(supabase);
        const { data, error } = await supabase.rpc("cleanup_on_the_clock_cache", {
          p_projection_retention_hours: otcSettings.cache.projectionRetentionHours,
        });
        // Logged rather than swallowed. A prune that quietly reports nothing is
        // indistinguishable from a prune that found nothing to do, and telling
        // those two apart is the whole reason this runs.
        if (error) throw new Error(error.message);
        onTheClockCacheRowsDeleted =
          (data as { drafts?: number; projections?: number; pulses?: number } | null) ?? null;
      } catch (pruneErr) {
        console.error("[cron/recalculate-derived] On The Clock cache prune failed", pruneErr);
      }

      // Bounded retention prune for the shared Positional WAR curves.
      //
      // positional_war_curves is keyed by an input fingerprint that includes the
      // projections snapshot hour, so every row becomes dead the morning after
      // the nightly projections sync writes new numbers. Seven days rather than
      // one, so a week-old fingerprint that somehow recurs still hits.
      //
      // ONE STATEMENT, and it iterates no leagues. That is what keeps it on this
      // global cron without breaking the standing rule that the nightly job must
      // not do per-league work. It prunes only the write-path sharing table; the
      // per-league league_positional_war_cache is never touched here, and
      // Positional WAR itself is recomputed only on demand through pulseLeague.
      //
      // Non-fatal, like the prunes above.
      let positionalWarCurveRowsDeleted: number | null = null;
      try {
        const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        // An exact count rather than the returned rows, which cap at 1000.
        const { count, error } = await supabase
          .from("positional_war_curves")
          .delete({ count: "exact" })
          .lt("computed_at", cutoff);
        if (error) throw new Error(error.message);
        positionalWarCurveRowsDeleted = count ?? 0;
      } catch (pruneErr) {
        console.error("[cron/recalculate-derived] Positional WAR curve prune failed", pruneErr);
      }

      // A rebuild that reported failure is a failed step, not a success: the
      // run is recorded as an error and the owner is emailed. The prunes stay
      // out of this list; a missed prune is housekeeping that the next night
      // repeats in full.
      const failedSteps: string[] = [];
      if (!rankings.ok) failedSteps.push("rankings: rebuild reported failure");
      // Boards kept because a sync left a partial list (lib/seed-rankings.ts).
      failedSteps.push(...(rankings.failedSteps ?? []));
      if (!trends.ok) failedSteps.push("trends: rebuild reported failure");
      for (const [name, outcome] of [
        ["rosterExposure", rosterExposure],
        ["rosterRates", rosterRates],
        ["waiverBoards", waiverBoards],
      ] as const) {
        if ((outcome as { reason?: unknown } | null)?.reason === "error") {
          failedSteps.push(`${name}: rebuild failed (see the function log)`);
        }
      }

      return {
        ok: true as const,
        failedSteps,
        // Small counts first: the run ledger keeps 2 kB of this object and
        // drops later fields (lib/cron-runs.ts).
        rateLimitLedgerRowsDeleted,
        scoutCounterRowsDeleted,
        visitorHashRowsCleared,
        onTheClockCacheRowsDeleted,
        positionalWarCurveRowsDeleted,
        rankings,
        trends,
        rosterExposure,
        rosterRates,
        waiverBoards,
        durationMs: Date.now() - started,
      };
    }, { timeoutMs: RUN_BUDGET_MS });
    return NextResponse.json(result, { status: result.failedSteps.length > 0 ? 500 : 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/recalculate-derived] failed", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
