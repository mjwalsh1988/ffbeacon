import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { errMsg, recordCronRun } from "@/lib/cron-runs";
import { loadRankingBuilderSettings } from "@/lib/ranking-boards/settings";
import { buildCommunityRankings } from "@/lib/community-rankings/build";
import { WATCH_MARKER_KEY, watchHealthCheck } from "@/lib/cron-health-watch";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * GET /api/cron/community-rankings
 *
 * Rebuilds the Beacon Ranker community rankings (plan section 9): every saved
 * board that counts is merged, per format, into one ranking by a pairwise
 * strength fit, and each format's rows in community_rankings are replaced.
 *
 * Iterates FORMATS. It never visits a league, and it reads boards only in
 * pages, so it is not the per-league cron the League Pulse rules forbid.
 *
 * It also checks that yesterday's schedule health check ran, because that job
 * cannot report its own absence (lib/cron-health-watch.ts).
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` only.
 */
export async function GET(req: Request) {
  const cronAuth = verifyCronRequest(req);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  const admin = createAdminClient();
  try {
    const result = await recordCronRun(admin, "community-rankings", async () => {
      let formats: Awaited<ReturnType<typeof buildCommunityRankings>> | null = null;
      let buildError: string | null = null;
      try {
        const settings = await loadRankingBuilderSettings(admin);
        formats = await buildCommunityRankings(admin, settings, new Date());
      } catch (err) {
        // Held, not thrown: a throw would lose the record that an alert went out.
        buildError = errMsg(err);
        console.error("[cron/community-rankings] build failed", buildError);
      }
      // Never throws, and is capped, so it cannot fail or stall the rankings.
      const watch = await watchHealthCheck(admin);
      const failedSteps = [
        buildError && `rankings build: ${buildError}`,
        watch.error && `health check watch: ${watch.error}`,
      ].filter((step): step is string => Boolean(step));
      // The marker goes first, so a large result cannot truncate it away.
      return {
        ...(watch.alertedAt ? { [WATCH_MARKER_KEY]: watch.alertedAt } : {}),
        ...(failedSteps.length > 0 ? { failedSteps } : {}),
        buildFailed: buildError !== null,
        formats,
      };
    });
    return NextResponse.json(result, { status: result.buildFailed ? 500 : 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/community-rankings] failed", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
