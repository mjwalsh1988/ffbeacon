import { NextResponse, after } from "next/server";
import { revalidateTag } from "next/cache";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { runWeeklyProjectionsSync } from "@/lib/sync-weekly-projections";
import { recordCronRun, withTimeBudget } from "@/lib/cron-runs";
import { CACHE_TAGS } from "@/lib/cache-tags";
import { getActiveFormats } from "@/lib/source";
import { submitIndexNow } from "@/lib/indexnow";
import { getNflState } from "@/lib/sleeper";
import { projectionSyncWindow } from "@/lib/game-day-sync";
import { loadPowerPulseSettings } from "@/lib/power-pulse/settings";
import { runBuildBeaconProjections } from "@/lib/build-beacon-projections";
import { runBuildPlayerInjuryHistory } from "@/lib/injury-history/build";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Record the run as failed before the platform limit can kill it. */
const RUN_BUDGET_MS = 285_000;

/** Time kept back from the run budget so the run is recorded after the injury build. */
const INJURY_MARGIN_MS = 15_000;

/**
 * GET /api/cron/sync-weekly-projections
 *
 * Runs daily at 12:00 UTC over the whole remaining slate, and from Thursday to
 * Monday in season also ten minutes after each game-day player
 * sync (the schedule and its Eastern times are in lib/cron-runs.ts), refreshing
 * only the live week and the next.
 *
 * The daily run then rebuilds player injury history (lib/injury-history), in
 * whatever time the run has left. Its outcome is stored apart in the result as
 * injuryHistory: a failed or hung build does not mark the sync failed.
 *
 * While the FF Beacon engine is switched on, a game-day run is followed by the
 * FF Beacon build, so late injury updates reach that engine's rows too. The
 * daily run is left to the build's own 14:30 UTC cron.
 *
 * Vercel Cron entry point for the nightly weekly point-projection refresh.
 * Pulls Sleeper's per-week projections for the current season's upcoming weeks
 * and overwrites player_weekly_projections in place, except that a game that
 * has kicked off keeps its stored rows. When nothing is published
 * yet (deep off-season), or the season is over, the sync returns
 * `skipped: true` with a reason (HTTP 200) rather than erroring, so the ledger
 * records a clean skip. If it cannot tell which weeks have been played it
 * throws, and the run is recorded as a failure.
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` only. Calls the same
 * runWeeklyProjectionsSync() the CLI uses and returns its JSON summary.
 */
export async function GET(req: Request) {
  const cronAuth = verifyCronRequest(req);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  const supabase = createAdminClient();
  const startedMs = Date.now();
  try {
    const result = await recordCronRun(supabase, "sync-weekly-projections", async () => {
      // The daily run refreshes every remaining week; a game-day run only the
      // live week and the next (lib/game-day-sync.ts). Repeats are safe: every
      // write is an upsert on the table's unique key, and the stale sweep is
      // per week, so a narrowed run never touches a week it did not fetch.
      // Neither run writes a played week: the sync picks its own weeks on the
      // daily run, and drops played ones from the game-day window.
      const syncWindow = projectionSyncWindow(Date.now(), await getNflState());
      const sync = await runWeeklyProjectionsSync(
        supabase,
        syncWindow.scope === "near"
          ? { fromWeek: syncWindow.fromWeek, toWeek: syncWindow.toWeek, skipPlayedWeeks: true }
          : {},
      );
      // Fresh projections -> bust the profile projection caches.
      if (!sync.skipped) revalidateTag(CACHE_TAGS.playerProjections);

      // A skipped run, or one that fetched nothing, wrote no new row for the
      // start/sit tool or any rankings board to reflect, so there is nothing to
      // push. Fired via after() so a slow or failed ping never adds to this
      // cron's own duration; submitIndexNow never throws. Only the daily run
      // pings: IndexNow asks for changed URLs, and several extra pings of the same
      // URLs on a game day would read as spam rather than news.
      if (syncWindow.scope === "full" && !sync.skipped && sync.totalStored > 0) {
        const activeFormats = await getActiveFormats(supabase);
        const urls = [
          "/tools/who-should-i-start",
          ...activeFormats.map((format) => `/rankings/${format.slug}`),
        ];
        after(() => submitIndexNow(urls));
      }
      // Player injury history is derived from the rows above, so it is rebuilt
      // after the daily run. Also on a skipped run: the season's last games
      // still have to be counted once the sync has nothing left to fetch.
      const injuryHistory =
        syncWindow.scope === "full"
          ? await buildInjuryHistory(supabase, RUN_BUDGET_MS - INJURY_MARGIN_MS - (Date.now() - startedMs))
          : undefined;
      return { ...sync, window: syncWindow, injuryHistory };
    }, { timeoutMs: RUN_BUDGET_MS });

    if (result.window.scope === "near" && !result.skipped) {
      await buildBeaconIfOn(supabase, RUN_BUDGET_MS - (Date.now() - startedMs));
    }
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/sync-weekly-projections] failed", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

/** Never throws: the sync has already stored its rows. */
async function buildInjuryHistory(supabase: ReturnType<typeof createAdminClient>, timeoutMs: number) {
  try {
    if (timeoutMs <= 0) throw new Error("no time left in this run");
    await withTimeBudget(runBuildPlayerInjuryHistory(supabase), timeoutMs, "injury history build");
    return { ok: true as const };
  } catch (err) {
    // The budget error's own wording says the run was recorded as failed. It was not.
    const message =
      err instanceof Error && err.name === "CronTimeBudgetError"
        ? "did not finish in the time left in this run"
        : err instanceof Error
          ? err.message
          : String(err);
    console.error("[cron/sync-weekly-projections] injury history failed", message);
    return { ok: false as const, error: message };
  }
}

/**
 * Its own ledger entry, under the build's name. A failed build is recorded
 * there and does not fail the sync, which has already stored its rows.
 */
async function buildBeaconIfOn(supabase: ReturnType<typeof createAdminClient>, timeoutMs: number) {
  const settings = await loadPowerPulseSettings(supabase);
  if (!settings.beaconProjections?.enabled) return;
  try {
    await recordCronRun(
      supabase,
      "build-beacon-projections",
      () => runBuildBeaconProjections(supabase),
      { timeoutMs },
    );
  } catch (err) {
    console.error("[cron/sync-weekly-projections] FF Beacon build failed", err);
  }
  // The build may have written some rows even when it failed.
  revalidateTag(CACHE_TAGS.playerProjections);
}
