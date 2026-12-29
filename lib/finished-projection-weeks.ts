/**
 * The graded weeks of finished seasons, kept so the nightly accuracy job
 * (lib/calculate-projection-accuracy.ts) need not read the full tables again.
 *
 * WHY WEEKS AND NOT SUMS. The blended row weighs seasons by settings that can
 * change and by how long ago each one was, and a sum added up season by season
 * can differ in its last digit from one added up week by week. So this keeps
 * the points of every week exactly, and the job grades them with the same code
 * in the same order. A nightly run and a full one therefore store the same
 * figures. Positions are not kept: a player's position is read fresh each run.
 *
 * WHEN A SAVED SEASON IS NOT USED. The season is read from the full tables, and
 * saved again, when its save is incomplete, when the grading rules have
 * changed, or when a projection of that season was written after the save.
 *
 * WHAT IS NOT NOTICED. A corrected STAT LINE of a finished season, and a
 * DELETED projection of one. After either, run
 * npm run calculate:projection-accuracy, which always reads everything. Do not
 * run it while a projection backfill is running: the backfill stamps its rows
 * with the time it started, so rows it writes behind the read look older than
 * the save and are missed too.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./database.types";
import { fetchAllRows } from "./supabase/fetch-all";
import { withRetry } from "./supabase/retry";

/** One stored projection, before anyone asks what position the player plays. */
export type ProjectedWeek = {
  /** The projection row's id. Rows are graded in id order. */
  id: string;
  playerId: string;
  season: number;
  week: number;
  source: string;
  ppr: number | null;
  halfPpr: number | null;
  std: number | null;
  /** idp123 points from the projected stat line, null when it has none. */
  idp123: number | null;
  /** The stored row says he was ruled out that week. */
  out: boolean;
  /**
   * The team he was projected for. Read only to tell which weeks he missed, so
   * it is not saved: a missed week is saved as a stat line with no game played.
   */
  team?: string | null;
};

export type ActualRow = {
  playerId: string;
  season: number;
  week: number;
  gp: number;
  ppr: number | null;
  halfPpr: number | null;
  std: number | null;
  /** idp123 points from the typed IDP columns; null when the row has none. */
  idp123: number | null;
};

export type SeasonWeeks = { projected: ProjectedWeek[]; actuals: ActualRow[] };

type Figure = number | null;
/** Games played, then the points under PPR, half PPR, standard and idp123. */
type StoredActual = [number, Figure, Figure, Figure, Figure];
/**
 * Projection id and week. A week with nothing to grade stops there; it still
 * says that the source published this player. The rest: ruled out (0 or 1), the
 * projected points in the same order as above, and his actual line or null.
 */
type StoredWeek =
  | [string, number]
  | [string, number, 0 | 1, Figure, Figure, Figure, Figure, StoredActual | null];

export type StoredPlayerSeason = {
  season: number;
  source: string;
  player_id: string;
  weeks: StoredWeek[];
};

const SAVE_CHUNK = 200;

export const actualKey = (playerId: string, season: number, week: number): string =>
  `${playerId}|${season}|${week}`;

export function packSeason({ projected, actuals }: SeasonWeeks): StoredPlayerSeason[] {
  const actualByKey = new Map(actuals.map((a) => [actualKey(a.playerId, a.season, a.week), a]));
  const out = new Map<string, StoredPlayerSeason>();
  for (const p of projected) {
    const key = `${p.source}|${p.season}|${p.playerId}`;
    let row = out.get(key);
    if (!row) {
      row = { season: p.season, source: p.source, player_id: p.playerId, weeks: [] };
      out.set(key, row);
    }
    if (p.ppr === null && p.idp123 === null && !p.out) {
      row.weeks.push([p.id, p.week]);
      continue;
    }
    const a = actualByKey.get(actualKey(p.playerId, p.season, p.week));
    row.weeks.push([
      p.id,
      p.week,
      p.out ? 1 : 0,
      p.ppr,
      p.halfPpr,
      p.std,
      p.idp123,
      a ? [a.gp, a.ppr, a.halfPpr, a.std, a.idp123] : null,
    ]);
  }
  return [...out.values()];
}

export function unpackSeason(rows: readonly StoredPlayerSeason[]): SeasonWeeks {
  const projected: ProjectedWeek[] = [];
  const actuals: ActualRow[] = [];
  for (const { season, source, player_id: playerId, weeks } of rows) {
    for (const [id, week, out = 0, ppr = null, halfPpr = null, std = null, idp123 = null, actual = null] of weeks) {
      projected.push({ id, playerId, season, week, source, ppr, halfPpr, std, idp123, out: out === 1 });
      if (actual) {
        const [gp, aPpr, aHalf, aStd, aIdp] = actual;
        actuals.push({ playerId, season, week, gp, ppr: aPpr, halfPpr: aHalf, std: aStd, idp123: aIdp });
      }
    }
  }
  return { projected, actuals };
}

type SavedSeason = { season: number; row_count: number; grading_rules: string; saved_at: string };

/** The two tables are not in the generated types until they are rebuilt. */
const untyped = (supabase: SupabaseClient<Database>) => supabase as unknown as SupabaseClient;

/**
 * What is saved, by season. Null when migration 0429 is not applied yet, which
 * means nothing can be read or saved. Any other failure throws.
 */
export async function listFinishedSeasons(
  supabase: SupabaseClient<Database>,
): Promise<Map<number, SavedSeason> | null> {
  return withRetry(
    async () => {
      const { data, error } = await untyped(supabase)
        .from("finished_projection_seasons")
        .select("season, row_count, grading_rules, saved_at")
        .order("season", { ascending: true });
      if (error?.code === "PGRST205" || error?.code === "42P01") {
        console.warn("finished projection seasons cannot be saved yet (migration 0429)");
        return null;
      }
      if (error) throw new Error(`finished projection seasons read failed: ${error.message}`);
      return new Map(((data ?? []) as SavedSeason[]).map((s) => [s.season, s]));
    },
    { label: "finished projection seasons" },
  );
}

/** One season's saved weeks, or null when they cannot stand in for the tables. */
export async function loadFinishedSeason(
  supabase: SupabaseClient<Database>,
  saved: SavedSeason | undefined,
  gradingRules: string,
): Promise<SeasonWeeks | null> {
  if (!saved || saved.grading_rules !== gradingRules) return null;
  const savedAt = Date.parse(saved.saved_at);

  const newest = await withRetry(
    async () => {
      const { data, error } = await supabase
        .from("player_weekly_projections")
        .select("updated_at")
        .eq("season", saved.season)
        .eq("season_type", "regular")
        .order("updated_at", { ascending: false })
        .limit(1);
      if (error) throw new Error(`newest ${saved.season} projection read failed: ${error.message}`);
      return data?.[0]?.updated_at ?? null;
    },
    { label: `newest ${saved.season} projection` },
  );
  if (newest === null || Date.parse(newest) >= savedAt) return null;

  const rows = await withRetry(
    () =>
      fetchAllRows<StoredPlayerSeason & { saved_at: string }>(
        `finished projection weeks ${saved.season}`,
        (from, to) =>
          untyped(supabase)
            .from("finished_projection_weeks")
            .select("season, source, player_id, weeks, saved_at")
            .eq("season", saved.season)
            .order("source", { ascending: true })
            .order("player_id", { ascending: true })
            .range(from, to),
      ),
    { label: `finished projection weeks ${saved.season}` },
  );
  if (rows.length !== saved.row_count || rows.some((r) => Date.parse(r.saved_at) !== savedAt)) {
    console.warn(`the saved weeks of ${saved.season} are incomplete, so the season is read in full`);
    return null;
  }
  return unpackSeason(rows);
}

/**
 * Save one finished season. `readAt` is when the run began reading, so a
 * projection written since then counts as newer than the save. The season's own
 * row goes last: a save that stops partway is never taken for a whole one.
 */
export async function saveFinishedSeason(
  supabase: SupabaseClient<Database>,
  season: number,
  weeks: SeasonWeeks,
  gradingRules: string,
  readAt: string,
): Promise<void> {
  const db = untyped(supabase);
  const label = `finished projection weeks save ${season}`;
  const run = (work: () => PromiseLike<{ error: { message: string } | null }>) =>
    withRetry(
      async () => {
        const { error } = await work();
        if (error) throw new Error(`${label} failed: ${error.message}`);
      },
      { label },
    );

  const rows = packSeason(weeks);
  for (let i = 0; i < rows.length; i += SAVE_CHUNK) {
    const chunk = rows
      .slice(i, i + SAVE_CHUNK)
      .map((r) => ({ ...r, weeks: r.weeks as Json, saved_at: readAt }));
    await run(() =>
      db
        .from("finished_projection_weeks")
        .upsert(chunk, { onConflict: "season,source,player_id", ignoreDuplicates: false }),
    );
  }
  await run(() =>
    db.from("finished_projection_weeks").delete().eq("season", season).neq("saved_at", readAt),
  );
  await run(() =>
    db.from("finished_projection_seasons").upsert(
      { season, row_count: rows.length, grading_rules: gradingRules, saved_at: readAt },
      { onConflict: "season" },
    ),
  );
}
