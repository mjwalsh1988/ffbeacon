/**
 * Fills player_injury_reports for 2024 and 2025, once (mock draft plan 21.3).
 * Run by scripts/backfill-player-injury-reports.ts and never scheduled. Our own
 * nightly statuses cover 2026 onward, so no other season can be written.
 *
 * Idempotent: every row is upserted on player, season, week and source, and the
 * set of rows does not depend on how a code is classified, so a second run
 * replaces the first. Every row is worked out before the first write.
 *
 * After the last batch, one row of each season is written again with the load
 * flag (LOAD_COMPLETE_COLUMN). A batch write drops the flag from the rows it
 * replaces, so a run that stops part way is seen by the build. Run it again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { fetchSeasonFiles, type SeasonFiles } from "./report-files";
import {
  REPORT_SEASONS,
  joinWeeks,
  playerIdFor,
  type Person,
  type PlayerLinks,
  type ReportWeek,
} from "./weekly-reports";

type Client = SupabaseClient<Database>;
type ReportInsert = Database["public"]["Tables"]["player_injury_reports"]["Insert"];

export const REPORT_SOURCE = "nflverse";

const WRITE_BATCH = 500;
const SKILL_POSITIONS: ReadonlySet<string> = new Set(["QB", "RB", "WR", "TE"]);

export type LinkedWeek = ReportWeek & { playerId: string; season: number };

export interface LinkSummary {
  season: number;
  /** Player weeks with a report entry or a reserve list spell. */
  weeks: number;
  linkedWeeks: number;
  missedWeeks: number;
  players: number;
  linkedPlayers: number;
  skillPlayers: number;
  linkedSkillPlayers: number;
  /** QB, RB, WR and TE with no player of ours, and their weeks missed. */
  unlinkedSkill: { name: string; position: string; weeksMissed: number }[];
}

export async function loadPlayerLinks(supabase: Client): Promise<PlayerLinks> {
  const historyRows = await fetchAllRows("injury reports player history ids", (from, to) =>
    supabase
      .from("history_players")
      .select("id, gsis_id, player_id")
      .not("gsis_id", "is", null)
      .not("player_id", "is", null)
      .order("id")
      .range(from, to),
  );
  const playerRows = (await fetchAllRows("injury reports player ids", (from, to) =>
    supabase
      .from("players")
      .select("id, full_name, birth_date, external_ids, gsis_id:metadata->sleeper->>gsis_id")
      .order("id")
      .range(from, to),
  )) as unknown as {
    id: string;
    full_name: string | null;
    birth_date: string | null;
    external_ids: Record<string, unknown> | null;
    gsis_id: string | null;
  }[];

  const history = new Map<string, string>();
  for (const row of historyRows) history.set(row.gsis_id!, row.player_id!);
  const sleeper = new Map<string, string>();
  const metadata = new Map<string, string>();
  const people = new Map<string, Person>();
  for (const row of playerRows) {
    people.set(row.id, { name: row.full_name ?? "", birthDate: row.birth_date });
    const sleeperId = row.external_ids?.sleeper;
    if (typeof sleeperId === "string") sleeper.set(sleeperId, row.id);
    const gsisId = row.gsis_id?.trim();
    if (gsisId) metadata.set(gsisId, row.id);
  }
  return { history, sleeper, metadata, people };
}

/** The season's weeks for players we have. Throws if two people share one of our ids. */
export function linkSeason(
  season: number,
  files: SeasonFiles,
  links: PlayerLinks,
): { rows: LinkedWeek[]; summary: LinkSummary } {
  const weeks = joinWeeks(files.reports, files.rosters);
  const rows: LinkedWeek[] = [];
  const owner = new Map<string, string>();
  const people = new Map<string, { week: ReportWeek; linked: boolean; missed: number }>();
  for (const week of weeks) {
    const playerId = playerIdFor(week, links);
    const person = people.get(week.gsisId) ?? { week, linked: false, missed: 0 };
    people.set(week.gsisId, person);
    if (week.missedThroughInjury) person.missed += 1;
    if (!playerId) continue;
    const held = owner.get(playerId);
    if (held && held !== week.gsisId) {
      throw new Error(`injury reports ${season}: ${held} and ${week.gsisId} (${week.name}) share one player`);
    }
    owner.set(playerId, week.gsisId);
    person.linked = true;
    rows.push({ ...week, playerId, season });
  }
  const all = [...people.values()];
  const skill = all.filter((p) => SKILL_POSITIONS.has(p.week.position));
  return {
    rows,
    summary: {
      season,
      weeks: weeks.length,
      linkedWeeks: rows.length,
      missedWeeks: rows.filter((row) => row.missedThroughInjury).length,
      players: all.length,
      linkedPlayers: all.filter((p) => p.linked).length,
      skillPlayers: skill.length,
      linkedSkillPlayers: skill.filter((p) => p.linked).length,
      unlinkedSkill: skill
        .filter((p) => !p.linked)
        .map((p) => ({ name: p.week.name, position: p.week.position, weeksMissed: p.missed })),
    },
  };
}

export interface ReportBackfillResult {
  dryRun: boolean;
  rows: LinkedWeek[];
  seasons: LinkSummary[];
  written: number;
}

export async function runBackfillInjuryReports(
  supabase: Client,
  options: {
    dryRun?: boolean;
    now?: Date;
    fetchFiles?: (season: number) => Promise<SeasonFiles>;
  } = {},
): Promise<ReportBackfillResult> {
  const dryRun = options.dryRun ?? false;
  const fetchFiles = options.fetchFiles ?? fetchSeasonFiles;
  const syncedAt = (options.now ?? new Date()).toISOString();

  const links = await loadPlayerLinks(supabase);
  const rows: LinkedWeek[] = [];
  const seasons: LinkSummary[] = [];
  for (const season of REPORT_SEASONS) {
    const linked = linkSeason(season, await fetchFiles(season), links);
    if (linked.rows.length === 0) throw new Error(`injury reports ${season}: no rows to write`);
    rows.push(...linked.rows);
    seasons.push(linked.summary);
  }

  let written = 0;
  if (!dryRun) {
    const inserts: ReportInsert[] = rows.map((row) => ({
      player_id: row.playerId,
      season: row.season,
      week: row.week,
      source: REPORT_SOURCE,
      report_status: row.reportStatus,
      roster_status: row.rosterStatus,
      missed_through_injury: row.missedThroughInjury,
      metadata: row.metadata,
      synced_at: syncedAt,
    }));
    for (let i = 0; i < inserts.length; i += WRITE_BATCH) {
      const batch = inserts.slice(i, i + WRITE_BATCH);
      const { error } = await supabase
        .from("player_injury_reports")
        .upsert(batch, { onConflict: "player_id,season,week,source" });
      if (error) throw new Error(`injury reports: write failed after ${written} rows: ${error.message}`);
      written += batch.length;
    }
    if (written === 0) throw new Error("injury reports: zero rows written");

    const flags = REPORT_SEASONS.map((season) => {
      const first = inserts.find((row) => row.season === season)!;
      return { ...first, metadata: { ...(first.metadata as LinkedWeek["metadata"]), load: { complete: true } } };
    });
    const { error } = await supabase
      .from("player_injury_reports")
      .upsert(flags, { onConflict: "player_id,season,week,source" });
    if (error) throw new Error(`injury reports: completion flag write failed: ${error.message}`);
  }
  return { dryRun, rows, seasons, written };
}
