/**
 * What happens after the last pick of a mock draft.
 *
 * Owns storing the grades and the lineup ranking with the room, and deleting its
 * player pool only once they are stored. The pool is the only copy of the ADP and
 * values a grade is worked out from, so a failure keeps it and the next call tries
 * again: opening the results does, and so does the daily cleanup.
 *
 * It also reads the one grade a list of rooms shows for each, without the rest.
 *
 * Safe to call any number of times. The first stored result stays: the write asks
 * for an empty column, and what is returned is always what is stored. A stored
 * result of a shape this code does not know is an error, never cast.
 */

import "server-only";
import { after } from "next/server";
import type { Json } from "@/lib/database.types";
import { withCurrentLetter } from "@/lib/draft-grading/scale";
import { listedGrade, withRoomWords, type DraftGrade } from "@/lib/on-the-clock/draft-grade";
import { readOnTheClockSettings } from "@/lib/on-the-clock/settings";
import { FFBEACON_SOURCE_SLUG } from "@/lib/signal-check/format";
import { computeDraftResults, RESULTS_VERSION, stealsOf, withOurAwards, type DraftResults } from "../draft-results";
import { isTied } from "../grade-words";
import { totalPicks } from "../order";
import type { AdminClient } from "./results";
import { deletePool, readFrozenPool } from "./room-pool";
import { loadRoomProjections } from "./room-projections";
import { readPicks, readRoomFormat, readRoomRow, toSettings } from "./rows";

/** A short read is not an error, and nothing may be worked out from half a draft. */
function requireEveryPick(read: number, teams: number, rounds: number): void {
  const total = totalPicks(teams, rounds);
  if (read !== total) throw new Error(`mock draft has ${read} of ${total} picks`);
}

const isKnownVersion = (version: unknown) => [1, 2, RESULTS_VERSION].some((known) => known === version);

/** Stored grades as they are shown: today's letter, and a rank that ties share. */
const currentGrades = (stored: DraftGrade[]) => withRoomWords(stored.map(withCurrentLetter));

/**
 * Null when nothing is stored. Throws when it could not be read. The score is what
 * is stored for good: each letter is read off the current scale, and the review is
 * worded from the stored scores.
 *
 * Steals have one rule (pick-value.ts), so those of versions 1 and 2 are worked out here
 * from the saved picks, by rank alone, and the awards that follow from steals and grades
 * with them. Version 3 has its steals, and only the awards are worked out again, by the same
 * code that stores them. Version 1 has no awards, and they cannot be worked out now, so they are null.
 */
export async function readStoredResults(admin: AdminClient, roomId: string): Promise<DraftResults | null> {
  const { data, error } = await admin
    .from("mock_draft_rooms")
    .select("results, teams, rounds")
    .eq("id", roomId)
    .maybeSingle();
  if (error) throw new Error(`mock draft results read failed: ${error.message}`);
  const stored = (data?.results ?? null) as unknown as DraftResults | null;
  if (!stored) return null;
  if (!isKnownVersion(stored.resultsVersion)) {
    throw new Error(`mock draft results have an unknown version: ${stored.resultsVersion}`);
  }
  const results = { ...stored, grades: stored.grades && currentGrades(stored.grades) };
  if (!data) return results;
  const { teams, rounds } = data;
  if (stored.resultsVersion === RESULTS_VERSION) {
    // Some were stored before a tie named every top team as its best drafter.
    const awards = stored.awards && withOurAwards(stored.awards, {
      steals: stored.steals,
      grades: results.grades,
      teams,
      gives: (id) => stored.awards?.some((award) => award.id === id) ?? false,
    });
    return { ...results, awards };
  }
  const { picks } = await readPicks(admin, roomId);
  requireEveryPick(picks.length, teams, rounds);
  const steals = stealsOf(picks);
  const old = stored.resultsVersion === 1 ? null : stored.awards;
  // An award that was not stored was switched off, or nobody had won it.
  const gives = (id: string) => old?.some((award) => award.id === id) ?? false;
  const awards = old && withOurAwards(old, { steals, grades: results.grades, teams, gives });
  return { ...results, awards, steals };
}

export type TeamGrade = ReturnType<typeof listedGrade> & { tied: boolean };

/**
 * The grade of one team in each of a few finished rooms, in one read, by room id. Null
 * when the results are stored with no grade for it. A room is left out when nothing is
 * stored yet, because opening its results works the grades out, and when its results are
 * of a shape this code does not know. Throws when they could not be read.
 *
 * The caller asks first whether grades are switched on.
 */
export async function readTeamGrades(
  admin: AdminClient,
  teams: readonly { roomId: string; seat: number }[],
): Promise<Map<string, TeamGrade | null>> {
  const found = new Map<string, TeamGrade | null>();
  if (teams.length === 0) return found;
  const { data, error } = await admin
    .from("mock_draft_rooms")
    .select("id, resultsVersion:results->resultsVersion, grades:results->grades")
    .in("id", teams.map(({ roomId }) => roomId))
    .order("id", { ascending: true })
    .limit(teams.length);
  if (error) throw new Error(`mock draft grades read failed: ${error.message}`);
  const seats = new Map(teams.map(({ roomId, seat }) => [roomId, seat]));
  for (const row of data ?? []) {
    const version = row.resultsVersion ?? null;
    if (version === null) continue;
    if (!isKnownVersion(version)) {
      console.error("[mock draft] results have an unknown version", row.id, version);
      continue;
    }
    const grades = currentGrades((row.grades ?? []) as unknown as DraftGrade[]);
    const mine = grades.find((grade) => grade.rosterId === seats.get(row.id));
    // Only what the list shows leaves, so no one reads the rest of a grade from it.
    found.set(row.id, mine ? { ...listedGrade(mine), tied: isTied(mine, grades) } : null);
  }
  return found;
}

/** The value source as a reader knows it, never its slug. */
async function readValueSourceName(admin: AdminClient): Promise<string> {
  const { data, error } = await admin
    .from("source_registry")
    .select("display_name")
    .eq("slug", FFBEACON_SOURCE_SLUG)
    .maybeSingle();
  if (error || !data) throw new Error(`mock draft value source read failed: ${error?.message ?? "no row"}`);
  return data.display_name;
}

async function compute(admin: AdminClient, roomId: string): Promise<DraftResults | null> {
  const room = await readRoomRow(admin, { id: roomId });
  if (!room || room.status !== "complete") return null;
  const pool = await readFrozenPool(admin, roomId);
  if (!pool) {
    // Another call may have stored them and deleted the pool since they were read.
    if (!(await readStoredResults(admin, roomId))) {
      console.error("[mock draft] finished room has no results and no player pool", roomId);
    }
    return null;
  }
  const [{ picks }, format, settings, valueSourceName] = await Promise.all([
    readPicks(admin, roomId),
    readRoomFormat(admin, room),
    readOnTheClockSettings(admin),
    readValueSourceName(admin),
  ]);
  if (!settings.ok) throw new Error("mock draft grade settings read failed");
  requireEveryPick(picks.length, room.teams, room.rounds);
  if (pool.entries.length === 0) throw new Error("mock draft pool is empty");
  const results = computeDraftResults({
    teams: room.teams,
    lineup: toSettings(room).lineup,
    picks,
    pool: pool.entries,
    ...(await loadRoomProjections(admin, format, {
      source: pool.projectionSource,
      finishedAt: room.completed_at,
    })),
    gradeSettings: settings.settings.grades,
    awardSettings: settings.settings,
    builtFrom: {
      valueSourceName,
      formatSlug: format.slug,
      formatName: format.displayName,
      poolProjectionSource: pool.projectionSource,
      poolCapturedAt: pool.capturedAt,
    },
    now: new Date(),
  });
  // With neither, only rookie picks are left to grade and the letters run very low.
  if (!results.lineups && !pool.entries.some((entry) => entry.kind === "player" && entry.adp !== null)) {
    console.warn("[mock draft] graded a room with no draft position data and no projections", roomId);
  }
  return results;
}

async function store(admin: AdminClient, roomId: string, results: DraftResults): Promise<void> {
  const { error } = await admin
    .from("mock_draft_rooms")
    .update({ results: results as unknown as Json })
    .eq("id", roomId)
    .eq("status", "complete")
    .is("results", null);
  if (error) throw new Error(`mock draft results were not saved: ${error.message}`);
}

export interface StoredResults {
  /** Null when they are not stored: the room is not finished, its pool is gone, or something broke. */
  results: DraftResults | null;
  /** True when they were there before this call. */
  already: boolean;
}

/** Stores the results when there are none yet. It logs a failure and never throws. */
export async function storeResults(admin: AdminClient, roomId: string): Promise<StoredResults> {
  try {
    const stored = await readStoredResults(admin, roomId);
    if (stored) return { results: stored, already: true };
    const computed = await compute(admin, roomId);
    if (computed) await store(admin, roomId, computed);
    // Read back: another call may have stored its own first, and that one stays.
    return { results: await readStoredResults(admin, roomId), already: false };
  } catch (error) {
    console.error("[mock draft] results not stored, the player pool is kept", error);
    return { results: null, already: false };
  }
}

/**
 * storeResults, then the pool goes, but only once the results are stored. It never
 * throws, because the draft itself is already safe. A pool whose delete failed is
 * left to the daily cleanup.
 */
export async function finishRoom(admin: AdminClient, roomId: string): Promise<DraftResults | null> {
  const { results, already } = await storeResults(admin, roomId);
  if (results && !already) await deletePool(admin, roomId);
  return results;
}

/**
 * finishRoom for the request that made the last pick, which must not wait for the
 * grades. Opening the results finishes the job if this does not. Outside a request
 * there is nothing to run it after, so it is done at once.
 */
export async function finishRoomAfterResponse(admin: AdminClient, roomId: string): Promise<void> {
  const finish = async () => void (await finishRoom(admin, roomId));
  try {
    after(finish);
  } catch {
    await finish();
  }
}
