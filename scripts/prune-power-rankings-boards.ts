/**
 * scripts/prune-power-rankings-boards.ts
 *
 * One-time cleanup of league_power_rankings_cache, written 2026-12-01. Not
 * scheduled, and safe to run again: a second run finds nothing to delete.
 *
 *   Dry run (counts only):  npx tsx --env-file=.env.local scripts/prune-power-rankings-boards.ts
 *   Delete:                 npx tsx --env-file=.env.local scripts/prune-power-rankings-boards.ts --apply
 *
 * WHY. Rankings used to be stored for every board (format) for every source,
 * about 27 combos a league, although a league page only ever asks for the
 * league's own board per source. lib/league-power-rankings.ts now stores only
 * those (combosForLeague) and drops the rest whenever it recomputes a league.
 * This removes the backlog, for every league at once.
 *
 * WHAT IS KEPT. For each league and each source, the rows on a board
 * boardsForLeague still wants for that source. The choice is made by the same
 * function the calculator uses, and the delete is the calculator's own
 * (deleteUnusedBoards), so this script cannot disagree with the code that
 * reads and writes the table. No kept row is rewritten: its values, rank and
 * generated_at stay exactly as they were.
 *
 * FINISHED LEAGUES ARE INCLUDED, by the owner's decision (2026-12-01). Their
 * rankings are frozen as the season's final answer and are never recomputed
 * (lib/league-pulse.ts powerRankingsAreStale), and the rows this keeps are
 * those final rankings on the board each source shows. What goes with the
 * other boards is a fallback: had a source later changed which boards it
 * carries, a finished league could have landed on one already stored. Every
 * league that finishes from now on is in that position anyway.
 *
 * A league whose Sleeper object cannot be read, or that no source has a board
 * for, is left exactly as it is.
 *
 * PACING. The database disk was 89 percent full when this was written, and a
 * burst of deletes grows the write-ahead log before the next checkpoint. The
 * work pauses between batches so it spreads over several checkpoints.
 */

import { getServiceClient } from "./_supabase";
import { fetchAllRows } from "../lib/supabase/fetch-all";
import {
  boardsForLeague,
  deleteUnusedBoards,
  loadActiveCombos,
} from "../lib/league-power-rankings";

const BATCH = 25;
const PAUSE_MS = 8_000;

async function main() {
  const apply = process.argv.includes("--apply");
  const supabase = getServiceClient();
  const active = await loadActiveCombos(supabase);
  if (active.combos.length === 0) {
    throw new Error("no active combos; refusing to prune against nothing");
  }

  // Ids only. Each league's format and Sleeper object are read again just
  // before its rows are touched, because this run lasts many minutes and a
  // league synced in the meantime may have changed its settings.
  const leagueIds = (
    await fetchAllRows("leagues", (from, to) =>
      supabase.from("leagues").select("id").order("id", { ascending: true }).range(from, to),
    )
  ).map((row) => row.id);

  let skipped = 0;
  let considered = 0;
  let removed = 0;
  let failed = 0;
  let sinceLastPause = 0;

  for (const leagueId of leagueIds) {
    const { data: league, error: readError } = await supabase
      .from("leagues")
      .select("id, format_config_id, metadata")
      .eq("id", leagueId)
      .maybeSingle();
    if (readError) {
      failed += 1;
      console.error(`  [${leagueId}] read failed: ${readError.message}`);
      continue;
    }
    if (!league) continue;

    const boards = boardsForLeague(active, league.metadata, league.format_config_id);
    const anyBoard = boards !== null && [...boards.values()].some((set) => set.size > 0);
    if (boards === null || !anyBoard) {
      skipped += 1;
      continue;
    }
    considered += 1;

    if (!apply) {
      // Rows on a kept (source, board) pair, against every row of the league.
      const keptPairs = [...boards.entries()]
        .filter(([, formatIds]) => formatIds.size > 0)
        .map(
          ([source, formatIds]) =>
            `and(source.eq.${source},format_config_id.in.(${[...formatIds].join(",")}))`,
        )
        .join(",");
      const [all, kept] = await Promise.all([
        supabase
          .from("league_power_rankings_cache")
          .select("id", { count: "exact", head: true })
          .eq("league_id", leagueId),
        supabase
          .from("league_power_rankings_cache")
          .select("id", { count: "exact", head: true })
          .eq("league_id", leagueId)
          .or(keptPairs),
      ]);
      if (all.error || kept.error) {
        failed += 1;
        console.error(`  [${leagueId}] count failed: ${(all.error ?? kept.error)?.message}`);
        continue;
      }
      removed += (all.count ?? 0) - (kept.count ?? 0);
      continue;
    }

    try {
      const count = await deleteUnusedBoards(supabase, leagueId, boards);
      removed += count;
      if (count > 0) {
        sinceLastPause += 1;
        if (sinceLastPause >= BATCH) {
          sinceLastPause = 0;
          console.log(`  ${removed} rows deleted so far, pausing`);
          await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
        }
      }
    } catch (err) {
      failed += 1;
      console.error(
        `  [${leagueId}] delete failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  console.log(
    `[prune-boards] ${apply ? "deleted" : "would delete"} ${removed} rows across ${considered} leagues. ` +
      `Left alone: ${skipped} leagues with no readable format or no board. Failed: ${failed}.`,
  );
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error("[prune-boards] unexpected error:", err);
  process.exit(1);
});
