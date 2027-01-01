/**
 * One-time load of the 2024 and 2025 weekly injury reports into
 * player_injury_reports. Implementation lives in
 * lib/injury-history/backfill-reports.ts. Safe to run again, never scheduled.
 *
 * Run: npx tsx --env-file=.env.local scripts/backfill-player-injury-reports.ts --dry-run
 *      npx tsx --env-file=.env.local scripts/backfill-player-injury-reports.ts
 *
 * Then run npm run build:injury-history, which reads the table.
 */

import { getServiceClient } from "./_supabase";
import { runBackfillInjuryReports, type LinkedWeek } from "../lib/injury-history/backfill-reports";
import { REPORT_SEASONS } from "../lib/injury-history/weekly-reports";

/** Known absences, to read against memory. */
const SPOT_CHECKS = [
  "Christian McCaffrey",
  "Nick Chubb",
  "Dak Prescott",
  "Joe Burrow",
  "Malik Nabers",
  "Jonathon Brooks",
  "T.J. Hockenson",
  "Stefon Diggs",
  "Rashee Rice",
  "Kirk Cousins",
];

function weekList(rows: readonly LinkedWeek[]): string {
  if (rows.length === 0) return "none";
  return rows
    .map((row) => row.week)
    .sort((a, b) => a - b)
    .join(", ");
}

async function main() {
  const result = await runBackfillInjuryReports(getServiceClient(), {
    dryRun: process.argv.includes("--dry-run"),
  });

  for (const s of result.seasons) {
    console.log(
      `${s.season}: ${s.linkedWeeks} of ${s.weeks} player weeks matched to a player, ` +
        `${s.missedWeeks} of them missed through injury.`,
    );
    console.log(
      `  players ${s.linkedPlayers} of ${s.players}, ` +
        `QB, RB, WR and TE ${s.linkedSkillPlayers} of ${s.skillPlayers}.`,
    );
    for (const p of s.unlinkedSkill) {
      console.log(`  no match: ${p.name}, ${p.position}, ${p.weeksMissed} weeks missed`);
    }
  }

  console.log("Spot checks (weeks listed as missed through injury, played or not):");
  for (const name of SPOT_CHECKS) {
    const parts = REPORT_SEASONS.map((season) => {
      const missed = result.rows.filter(
        (row) => row.name === name && row.season === season && row.missedThroughInjury,
      );
      return `${season}: ${missed.length} (${weekList(missed)})`;
    });
    console.log(`  ${name}. ${parts.join(". ")}`);
  }

  console.log(
    result.dryRun
      ? `Dry run, nothing written. ${result.rows.length} rows would be upserted.`
      : `Done. ${result.written} rows upserted.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
