/**
 * One-time repair of stored On The Clock draft grades (release runbook 3.17,
 * Q6). RUN IT ONCE. NEVER scheduled.
 *
 * A version 2 snapshot whose Draft Pulse has no weeks left to project was
 * graded with a "lineup" score built on zero points. This runs the current
 * computeDraftGrades on each such row's OWN stored board, draft, trades and
 * Draft Pulse, and writes the grades column and nothing else. No snapshot is
 * deleted or rebuilt (that would price the draft again) and Sleeper is never
 * called. A row whose market, future or trades scores would move is skipped.
 *
 * Grade settings are not stored on a snapshot, so the current ones are read.
 *
 * Dry run is the DEFAULT; nothing is written without --apply. Old grades are
 * saved first, to ffbeacon-draft-snapshot-grades/ in the system temp folder.
 * A repaired row has no lineup component, so a second run selects nothing.
 *
 *   npx tsx --env-file=.env.local scripts/repair-draft-snapshot-grades.ts
 *   npx tsx --env-file=.env.local scripts/repair-draft-snapshot-grades.ts --apply
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { getServiceClient } from "./_supabase";
import { excludeDrafted, draftShapeFromMeta } from "../lib/on-the-clock/draft-derive";
import { computeDraftGrades, type DraftGrade, type GradeComponentKey } from "../lib/on-the-clock/draft-grade";
import type { DraftPulseResult } from "../lib/on-the-clock/draft-pulse";
import { normalizeTradedPicks, resolveCurrentDraftPicks } from "../lib/on-the-clock/pick-ownership";
import { buildTeamRollups } from "../lib/on-the-clock/rosters";
import { readOnTheClockSettings } from "../lib/on-the-clock/settings";
import type { FrozenBoard } from "../lib/on-the-clock/snapshot-types";
import { buildMarketCurve, computePickSurplus } from "../lib/on-the-clock/surplus";
import type { HistoryTransaction, TradeHistoryContext } from "../lib/on-the-clock/trade-history";
import { tradeMarginsFor } from "../lib/on-the-clock/trade-margins";
import type { OnTheClockSettings, ShapedDraftCache } from "../lib/on-the-clock/types";
import type { JsonColumn } from "../lib/json-column";

const PAGE = 200;

/** Components built from the board and the trades alone: they must not move. */
const UNCHANGED: GradeComponentKey[] = ["market", "future", "trades"];

/** The columns a repair reads. */
export interface StoredSnapshot {
  format_slug: string | null;
  board: unknown;
  draft: unknown;
  transactions: unknown;
  pulse: unknown;
  grades: unknown;
}

export type RepairOutcome =
  | { status: "repair"; before: DraftGrade[]; after: DraftGrade[] }
  | { status: "skip"; reason: string };

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function hasLineup(grades: unknown): boolean {
  return (
    Array.isArray(grades) &&
    grades.some((g) => {
      const components = record(g).components;
      return Array.isArray(components) && components.some((c) => record(c).key === "lineup");
    })
  );
}

/** The runbook's condition: version 2, no weeks projected, a lineup score. */
export function isAffected(row: { snapshot_version: number | string; weeks: unknown; grades: unknown }): boolean {
  return (
    Number(row.snapshot_version) === 2 &&
    Array.isArray(row.weeks) &&
    row.weeks.length === 0 &&
    hasLineup(row.grades)
  );
}

function malformedInput(row: StoredSnapshot): string | null {
  const board = record(row.board);
  const cache = record(row.draft);
  const draft = record(cache.draft);
  const pulse = record(row.pulse);
  const arrays: [string, unknown][] = [
    ["board.players", board.players],
    ["board.pickValues", board.pickValues],
    ["draft.picks", cache.picks],
    ["draft.rosters", cache.rosters],
    ["draft.users", cache.users],
    ["draft.tradedPicks", cache.tradedPicks],
    ["transactions", row.transactions],
    ["pulse.teams", pulse.teams],
    ["pulse.slots", pulse.slots],
    ["grades", row.grades],
  ];
  const bad = arrays.filter(([, value]) => !Array.isArray(value)).map(([name]) => name);
  if (!draft.settings) bad.push("draft.draft.settings");
  if (!row.format_slug) bad.push("format_slug");
  return bad.length > 0 ? `stored inputs are missing or not the expected shape: ${bad.join(", ")}` : null;
}

/**
 * The inputs lib/on-the-clock/draft-snapshot.ts hands computeDraftGrades, read
 * back from the stored row. All of the math is in the imported functions.
 */
function gradeStoredSnapshot(row: StoredSnapshot, settings: OnTheClockSettings): DraftGrade[] {
  const board = row.board as FrozenBoard;
  const cache = row.draft as ShapedDraftCache;
  const trades = row.transactions as HistoryTransaction[];
  const pulse = row.pulse as DraftPulseResult;
  const players = board.players;
  const teams = Number(cache.draft.settings.teams ?? 0);
  const rounds = Number(cache.draft.settings.rounds ?? 0);
  const seasonNum = Number(cache.draft.season) || 0;

  const teamNameByRosterId: Record<number, string> = {};
  const ownerNameByRosterId: Record<number, string> = {};
  const customTeamNameByRosterId: Record<number, string | null> = {};
  for (const r of cache.rosters) {
    const user = r.ownerId ? cache.users.find((u) => u.userId === r.ownerId) : undefined;
    teamNameByRosterId[r.rosterId] = user?.displayName ?? `Team ${r.rosterId}`;
    ownerNameByRosterId[r.rosterId] = user?.displayName || user?.username || `Team ${r.rosterId}`;
    customTeamNameByRosterId[r.rosterId] = user?.teamName ?? null;
  }

  const tradedPicks = normalizeTradedPicks(cache.tradedPicks);
  const currentPicks = resolveCurrentDraftPicks({
    teams,
    rounds,
    shape: draftShapeFromMeta(cache.draft),
    slotToRosterId: cache.draft.slotToRosterId,
    madePicks: cache.picks,
    tradedPicks,
    currentSeason: seasonNum,
  });
  const rollups = buildTeamRollups({
    rosters: cache.rosters,
    picks: cache.picks,
    tradedPicks,
    valueBoard: players,
    futurePickValues: board.pickValues,
    ownerNameByRosterId,
    teamNameByRosterId: customTeamNameByRosterId,
    myRosterId: null,
    draftSettings: cache.draft.settings,
    draftSeason: seasonNum,
  });
  const tradeContext: TradeHistoryContext = {
    valueBoard: players,
    available: excludeDrafted(players, cache.picks),
    poolBoard: players,
    futurePickValues: board.pickValues,
    currentPicks,
    teamNameByRosterId,
    myRosterId: null,
    teams,
    currentSeason: seasonNum,
  };

  const valueByPlayerId = new Map<string, number>();
  const valueBySleeperId = new Map<string, number>();
  for (const p of players) {
    valueByPlayerId.set(p.playerId, p.value);
    if (p.sleeperId) valueBySleeperId.set(p.sleeperId, p.value);
  }
  return computeDraftGrades({
    rollups,
    pulseTeams: pulse.teams,
    pickSurpluses: computePickSurplus({
      picks: cache.picks,
      valueByPlayerId,
      valueBySleeperId,
      curve: buildMarketCurve(players),
    }),
    tradeMarginByRoster: tradeMarginsFor(trades, tradeContext),
    startingSlotCount: pulse.slots.length,
    isDynasty: /dynasty/i.test(row.format_slug ?? ""),
    settings: settings.grades,
    inProgress: false,
    picks: cache.picks,
  });
}

function componentScore(grade: DraftGrade, key: GradeComponentKey): number | null {
  return grade.components.find((c) => c.key === key)?.score ?? null;
}

/** New grades for one stored row, or why it is left alone. Never throws. */
export function repairSnapshotGrades(row: StoredSnapshot, settings: OnTheClockSettings): RepairOutcome {
  const malformed = malformedInput(row);
  if (malformed) return { status: "skip", reason: malformed };
  if (!settings.grades.enabled) return { status: "skip", reason: "grades are switched off in the settings" };

  try {
    const before = row.grades as DraftGrade[];
    const after = gradeStoredSnapshot(row, settings);
    const afterById = new Map(after.map((g) => [g.rosterId, g]));
    if (before.length !== after.length || before.some((g) => !afterById.has(g.rosterId))) {
      return { status: "skip", reason: `the graded rosters differ: ${before.length} saved, ${after.length} new` };
    }
    const moved: string[] = [];
    for (const old of before) {
      const next = afterById.get(old.rosterId) as DraftGrade;
      for (const key of UNCHANGED) {
        const a = componentScore(old, key);
        const b = componentScore(next, key);
        if (a !== b) moved.push(`roster ${old.rosterId} ${key} ${a ?? "none"} to ${b ?? "none"}`);
      }
    }
    if (moved.length > 0) {
      return { status: "skip", reason: `scores that must not move differ: ${moved.join("; ")}` };
    }
    if (hasLineup(after)) return { status: "skip", reason: "the new grades still carry a lineup score" };
    return { status: "repair", before, after };
  } catch (error) {
    return {
      status: "skip",
      reason: `stored inputs could not be graded: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * The components the grades rest on, then one line per manager by roster
 * number: saved grade, then new grade.
 */
export function describeChange(before: DraftGrade[], after: DraftGrade[]): string[] {
  const afterById = new Map(after.map((g) => [g.rosterId, g]));
  const show = (g: DraftGrade) => `${g.letter} ${g.score} (rank ${g.rank})`;
  const keys = (grades: DraftGrade[]) =>
    [...new Set(grades.flatMap((g) => g.components.map((c) => c.key)))].sort().join(", ");
  return [
    `  components: ${keys(before)} -> ${keys(after)}`,
    ...[...before]
      .sort((a, b) => a.rosterId - b.rosterId)
      .map((old) => {
        const next = afterById.get(old.rosterId);
        return `  roster ${old.rosterId}: ${show(old)} -> ${next ? show(next) : "not graded"}`;
      }),
  ];
}

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const admin = getServiceClient();

  const read = await readOnTheClockSettings(admin);
  if (!read.ok) throw new Error("settings read failed; run it again");

  const ids: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("on_the_clock_draft_snapshots")
      .select("sleeper_draft_id, snapshot_version, weeks:pulse->weeks, grades")
      .eq("snapshot_version", 2)
      .order("sleeper_draft_id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error || !data) throw new Error(`snapshot read failed: ${error?.message ?? "no rows"}`);
    for (const row of data) if (isAffected(row)) ids.push(row.sleeper_draft_id);
    if (data.length < PAGE) break;
  }
  console.log(`Rows found: ${ids.length}.`);

  const changes: { id: string; before: DraftGrade[]; after: DraftGrade[] }[] = [];
  const skipped: { id: string; reason: string }[] = [];
  // One row at a time: each holds a whole frozen board.
  for (const id of ids) {
    const { data, error } = await admin
      .from("on_the_clock_draft_snapshots")
      .select("format_slug, board, draft, transactions, pulse, grades")
      .eq("sleeper_draft_id", id)
      .single();
    if (error || !data) throw new Error(`read of draft ${id} failed: ${error?.message ?? "no row"}`);
    const outcome = repairSnapshotGrades(data, read.settings);
    if (outcome.status === "skip") skipped.push({ id, reason: outcome.reason });
    else changes.push({ id, before: outcome.before, after: outcome.after });
  }

  console.log(`\nRows that would change: ${changes.length}.`);
  for (const c of changes) {
    console.log(`draft ${c.id}`);
    for (const line of describeChange(c.before, c.after)) console.log(line);
  }
  console.log(`\nRows skipped: ${skipped.length}.`);
  for (const s of skipped) console.log(`draft ${s.id}: ${s.reason}`);

  if (!apply) {
    console.log("\nDry run. Nothing was written. Add --apply to write.");
    return;
  }
  if (changes.length === 0) return;

  const folder = join(tmpdir(), "ffbeacon-draft-snapshot-grades");
  mkdirSync(folder, { recursive: true });
  const backup = join(folder, `before-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  writeFileSync(backup, JSON.stringify(changes.map((c) => ({ sleeper_draft_id: c.id, grades: c.before })), null, 1));
  console.log(`\nOld grades saved to ${backup}`);
  console.log("The temp folder can be cleared. Copy that file somewhere lasting today.");

  let written = 0;
  for (const c of changes) {
    const { data, error } = await admin
      .from("on_the_clock_draft_snapshots")
      .update({ grades: c.after as unknown as JsonColumn })
      .eq("sleeper_draft_id", c.id)
      .select("sleeper_draft_id");
    if (error) throw new Error(`update failed at draft ${c.id} after ${written} rows: ${error.message}`);
    if (!data || data.length === 0) throw new Error(`update of draft ${c.id} wrote no row, after ${written} rows`);
    written += data.length;
  }
  console.log(`Rows written: ${written} of ${changes.length}.`);
  console.log("Manager Pulse can show the old score for up to 24 hours.");
}

const isRunDirectly = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isRunDirectly) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
