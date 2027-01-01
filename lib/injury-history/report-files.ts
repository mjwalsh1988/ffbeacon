/**
 * Downloads the two public files behind past seasons' injury reports, from the
 * nflverse data releases (CC BY 4.0; the credit line is in section 7 of
 * app/terms/page.tsx). Used by the one-time backfill and by the injury history
 * build's dry run, never by a scheduled job.
 *
 * The request names a generic client and nothing about this project.
 */

import { parseCsv } from "@/lib/long-shot/history/csv";
import type { FileRow } from "./weekly-reports";

const BASE = "https://github.com/nflverse/nflverse-data/releases/download";
const HEADERS = { "User-Agent": "data-client/1.0" };
const TIMEOUT_MS = 120_000;

const REPORT_COLUMNS = [
  "gsis_id",
  "week",
  "game_type",
  "full_name",
  "position",
  "report_status",
  "report_primary_injury",
  "report_secondary_injury",
];
const ROSTER_COLUMNS = [
  "gsis_id",
  "sleeper_id",
  "week",
  "game_type",
  "full_name",
  "position",
  "birth_date",
  "status",
  "status_description_abbr",
];

export interface SeasonFiles {
  reports: FileRow[];
  rosters: FileRow[];
}

/** Throws on a failed request, an empty file or a renamed column. */
async function fetchRows(url: string, columns: readonly string[]): Promise<FileRow[]> {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const rows = parseCsv(await res.text());
  if (rows.length === 0) throw new Error(`${url}: no rows`);
  const missing = columns.filter((column) => !(column in rows[0]));
  if (missing.length > 0) throw new Error(`${url}: missing columns ${missing.join(", ")}`);
  return rows;
}

export async function fetchSeasonFiles(season: number): Promise<SeasonFiles> {
  const [reports, rosters] = await Promise.all([
    fetchRows(`${BASE}/injuries/injuries_${season}.csv`, REPORT_COLUMNS),
    fetchRows(`${BASE}/weekly_rosters/roster_weekly_${season}.csv`, ROSTER_COLUMNS),
  ]);
  return { reports, rosters };
}
