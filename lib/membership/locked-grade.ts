import "server-only";

/**
 * The one figure the locked Game Plan page takes from a real report: the
 * overall grade (docs/beacon-plus-design.md 3.1). A stored grade is used as it
 * is. With none, the Game Plan is built through loadBlueprint, whose cache and
 * rebuild rate limit stay in front, and everything but the grade is dropped
 * here. A refused or failed build answers "none", and an older model's view
 * does too, as it does everywhere else the grade is shown alone.
 */

import type { LeagueContext } from "@/lib/league-format-resolution";
import { readCachedBlueprint } from "@/lib/league-blueprint/cache";
import { loadBlueprintCtaFigure } from "@/lib/league-blueprint/cta-data";
import { loadBlueprint, type LoadBlueprintArgs } from "@/lib/league-blueprint/data";

export type LoadedGrade = { kind: "grade"; overall: number } | { kind: "none" } | { kind: "empty" };

export async function loadLockedGrade(
  args: Pick<LoadBlueprintArgs, "admin" | "league" | "rosterId" | "resynced"> & {
    season: string;
    context: LeagueContext;
  },
): Promise<LoadedGrade> {
  const { admin, league, rosterId, resynced, season, context } = args;
  const source = context.sourceSlug;
  try {
    const stored = await loadBlueprintCtaFigure(admin, league.id, rosterId, season, source);
    if (stored) return { kind: "grade", overall: stored.overall };

    const cached = await readCachedBlueprint(admin, { leagueRowId: league.id, rosterId, season, source });
    const built = await loadBlueprint({
      admin,
      league,
      rosterId,
      sourceSlug: source,
      resynced,
      prefetched: { context, cached },
    });
    if (built.kind === "failed" && built.reason === "empty-roster") return { kind: "empty" };
    if (built.kind !== "fresh" && built.kind !== "rebuilt") return { kind: "none" };
    const { overall } = built.view.standing;
    return Number.isFinite(overall) ? { kind: "grade", overall } : { kind: "none" };
  } catch (err) {
    console.error("[membership] locked grade failed", err instanceof Error ? err.message : err);
    return { kind: "none" };
  }
}
