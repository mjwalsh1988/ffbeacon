import "server-only";

/**
 * The one figure the locked Game Plan page takes from a real report: the
 * overall grade (docs/beacon-plus-design.md 3.1). A stored grade is used as it
 * is, whatever its age, so it always carries its date and is shown with it. With
 * none, the Game Plan is built through loadBlueprint, whose cache and rebuild
 * rate limit stay in front, and everything but the grade is dropped here. A
 * refused or failed build answers "none", and an older model's view does too, as
 * it does everywhere else the grade is shown alone.
 *
 * Two functions, because the first is one small read and the second can take
 * many seconds: the page shows the rest of itself while a build runs.
 */

import type { LeagueContext } from "@/lib/league-format-resolution";
import { readCachedBlueprint } from "@/lib/league-blueprint/cache";
import { loadBlueprintCtaFigure } from "@/lib/league-blueprint/cta-data";
import { loadBlueprint, type LoadBlueprintArgs } from "@/lib/league-blueprint/data";

export type StoredGrade = {
  kind: "grade";
  overall: number;
  /** ISO time the grade was worked out. */
  generatedAt: string;
};
export type LoadedGrade = StoredGrade | { kind: "none" } | { kind: "empty" };

type GradeArgs = Pick<LoadBlueprintArgs, "admin" | "league" | "rosterId" | "resynced"> & {
  season: string;
  context: LeagueContext;
};

/** The grade already stored for this team, or null. */
export async function loadStoredGrade(args: GradeArgs): Promise<StoredGrade | null> {
  const { admin, league, rosterId, season, context } = args;
  const stored = await loadBlueprintCtaFigure(admin, league.id, rosterId, season, context.sourceSlug);
  return stored && { kind: "grade", overall: stored.overall, generatedAt: stored.generatedAt };
}

/** Works out a missing grade. Never throws. */
export async function buildLockedGrade(args: GradeArgs): Promise<LoadedGrade> {
  const { admin, league, rosterId, resynced, season, context } = args;
  const source = context.sourceSlug;
  try {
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
    const { generatedAt, standing } = built.view;
    return Number.isFinite(standing.overall)
      ? { kind: "grade", overall: standing.overall, generatedAt }
      : { kind: "none" };
  } catch (err) {
    console.error("[membership] locked grade failed", err instanceof Error ? err.message : err);
    return { kind: "none" };
  }
}
