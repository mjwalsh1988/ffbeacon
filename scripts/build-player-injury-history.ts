/**
 * Rebuild player injury history. Implementation lives in
 * lib/injury-history/build.ts.
 *
 * Run: npm run build:injury-history
 *      npm run build:injury-history -- --dry-run   (counts only, no writes)
 *
 * A dry run before the 2024 and 2025 injury reports are loaded reads them
 * straight from the public files. A real run only ever reads the table.
 */

import { getServiceClient } from "./_supabase";
import { linkSeason, loadPlayerLinks } from "../lib/injury-history/backfill-reports";
import { runBuildPlayerInjuryHistory } from "../lib/injury-history/build";
import { fetchSeasonFiles } from "../lib/injury-history/report-files";
import type { PlayerLinks } from "../lib/injury-history/weekly-reports";
import { rankedPlayerIdSet } from "../lib/player-search";
import { fetchAllRowsInChunks } from "../lib/supabase/fetch-all";

const NAMES_SHOWN = 20;

async function main() {
  const supabase = getServiceClient();
  const dryRun = process.argv.includes("--dry-run");
  let links: PlayerLinks | null = null;
  const previewed: number[] = [];
  const result = await runBuildPlayerInjuryHistory(supabase, {
    dryRun,
    previewReports: async (season) => {
      links ??= await loadPlayerLinks(supabase);
      previewed.push(season);
      return linkSeason(season, await fetchSeasonFiles(season), links).rows;
    },
  });

  for (const s of result.seasons) {
    console.log(
      `  ${s.season}: ${s.playersWithStatus} players with a status, ` +
        `${s.playersWhoseStatusChanged} changed during the season` +
        (s.snapshot
          ? ". Left out: one status copied onto every week."
          : `, ${s.gamesMissed} games missed.`),
    );
  }
  if (previewed.length > 0) {
    console.log(`  Read from the public files, not yet loaded: ${previewed.join(", ")}.`);
  }
  const { none, level2, level3, limitedHistory } = result.levels;
  console.log(
    `${result.dryRun ? "Dry run, nothing written" : "Done"}. ` +
      `${result.players} players, ${result.seasonRows} season rows, ` +
      `${result.cleared} old summaries cleared.`,
  );
  console.log(
    `  history level: none ${none}, level 2 ${level2}, level 3 ${level3}. ` +
      `Limited history: ${limitedHistory}.`,
  );
  if (!dryRun) return;

  // Names to read against memory: players a value source ranks now.
  const ranked = await rankedPlayerIdSet(supabase);
  const flagged = result.flagged.filter((f) => ranked.has(f.playerId));
  const players = await fetchAllRowsInChunks(
    "injury history names",
    flagged.map((f) => f.playerId),
    (chunk, from, to) =>
      supabase.from("players").select("id, full_name, position").in("id", chunk).order("id").range(from, to),
  );
  const byId = new Map(players.map((p) => [p.id, p]));
  for (const level of [2, 3] as const) {
    const at = flagged.filter((f) => f.level === level);
    console.log(`  Ranked players at level ${level}: ${at.length} of ${ranked.size}.`);
    for (const f of at.slice(0, NAMES_SHOWN)) {
      const player = byId.get(f.playerId);
      const missed = f.missed.map((m) => `${m.games} in ${m.season}`).join(", ");
      console.log(`    ${player?.full_name}, ${player?.position}: ${missed}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
