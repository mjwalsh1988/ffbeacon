/**
 * Checks that many requests for the same mock draft pick cannot win twice.
 *
 * It WRITES to the live database: it makes one throwaway room run by the computer and
 * sends 8 commits at the same moment for each pick, each from its own client and for a
 * different player. Every pick must give one "ok" and seven refusals. It measures
 * whether the calls really overlapped, then checks the room's version, sequence and
 * status. Overlap seen from here is strong evidence, not proof: the full proof needs
 * two database sessions with one held open.
 *
 * What it leaves behind: the finished room, because the app cannot delete a room with
 * picks, and up to 72 hours of this room's messages in realtime.messages. The SQL that
 * removes the room is printed as soon as the room exists and again at the end. Run it
 * soon after, because these are picks of real players in the table that feeds the ADP.
 *
 * Needs migrations 0471 and 0472. Run it before the draft worker is deployed, because
 * a worker could make a pick in this room.
 *
 * Run: npx tsx --env-file=.env.local scripts/mock-draft-race-check.ts
 */

import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";

const TEAMS = 2;
const ROUNDS = 10;
const CALLERS = 8;
/** Calls must share more than this many milliseconds to count as overlapping. */
const MIN_OVERLAP_MS = 5;
const CODE_CHARACTERS = "0123456789abcdefghijklmnopqrstuvwxyz";

interface Answer {
  status: string;
  startedAt: number;
  endedAt: number;
}

function overlapMs(a: Answer, b: Answer): number {
  return Math.min(a.endedAt, b.endedAt) - Math.max(a.startedAt, b.startedAt);
}

function printCleanup(roomId: string): void {
  console.log("To remove the room, with the owner's approval:");
  console.log(`delete from public.mock_draft_picks where room_id = '${roomId}';`);
  console.log(`delete from public.mock_draft_rooms where id = '${roomId}';`);
}

async function main(): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required.");
  // One client each, so the calls never share a queue.
  const clients = Array.from({ length: CALLERS }, () =>
    createClient<Database>(url, key, { auth: { persistSession: false } }),
  );
  const db = clients[0];

  const total = TEAMS * ROUNDS;
  const needed = total * CALLERS;
  const players = await db.from("players").select("id").order("id").limit(needed);
  if (players.error) throw players.error;
  if (players.data.length < needed) throw new Error("Not enough players to run the check.");

  const room = await db
    .from("mock_draft_rooms")
    .insert({
      share_code: Array.from({ length: 10 }, () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]).join(""),
      name: "Race check",
      draft_kind: "dynasty-startup",
      format_slug: "race-check",
      teams: TEAMS,
      rounds: ROUNDS,
      lineup: { QB: 1, RB: 0, WR: 0, TE: 0, FLEX: 0, SUPER_FLEX: 0, K: 0, DEF: 0 },
      draft_order: "snake",
      seat_order: "manual",
      pick_timer_seconds: null,
      // A forced pick with no actor is refused when autopick is off. The slow speed
      // gives every pick a deadline that does not pass while the check runs.
      cpu_autopick: true,
      cpu_pick_speed_seconds: 60,
      rookie_picks: false,
      rookie_rounds: 1,
      watch: "seated",
      chat: false,
      status: "live",
      started_at: new Date().toISOString(),
      current_pick_no: 1,
      cpu_weights: {},
    })
    .select("id")
    .single();
  if (room.error) throw room.error;
  const roomId = room.data.id;
  console.log(`Room ${roomId}`);
  printCleanup(roomId);

  const seats = await db
    .from("mock_draft_seats")
    .insert(Array.from({ length: TEAMS }, (_, i) => ({ room_id: roomId, seat: i + 1 })));
  if (seats.error) throw seats.error;

  const commit = async (caller: number, pickNo: number): Promise<Answer> => {
    const player = (pickNo - 1) * CALLERS + caller;
    const startedAt = performance.now();
    const { data, error } = await clients[caller].rpc("mock_draft_commit_pick", {
      p_room_id: roomId,
      p_expected_pick_no: pickNo,
      p_entry: {
        kind: "player",
        playerId: players.data[player].id,
        name: `Race check ${player}`,
        position: "QB",
        nflTeam: null,
        overallRank: player + 1,
        value: null,
      },
      p_made_by: "computer",
      p_force: true,
    });
    const endedAt = performance.now();
    return { status: error ? `error: ${error.message}` : (data?.status ?? "no status"), startedAt, endedAt };
  };

  const failures: string[] = [];
  let contested = 0;
  for (let pickNo = 1; pickNo <= total; pickNo += 1) {
    const answers = await Promise.all(clients.map((_, caller) => commit(caller, pickNo)));
    // The losers of the last pick find a finished room.
    const refusal = pickNo === total ? "room_complete" : "pick_moved";
    const winners = answers.filter((answer) => answer.status === "ok");
    const losers = answers.filter((answer) => answer.status === refusal);
    const passed = winners.length === 1 && losers.length === CALLERS - 1;
    if (!passed) failures.push(`pick ${pickNo}: ${answers.map((answer) => answer.status).join(", ")}`);

    const longest = winners[0] ? Math.max(0, ...losers.map((loser) => overlapMs(winners[0], loser))) : 0;
    if (longest > MIN_OVERLAP_MS) contested += 1;
    console.log(
      `Pick ${pickNo}: ${winners.length} ok, ${losers.length} ${refusal}, longest overlap ${Math.round(longest)} ms${passed ? "" : "  FAILED"}`,
    );
    if (winners.length === 0) break;
  }
  console.log(`${contested} of ${total} picks were contested.`);
  if (contested === 0) failures.push("no two calls overlapped, so nothing was tested");

  const saved = await db.from("mock_draft_picks").select("pick_no, seq").eq("room_id", roomId).order("pick_no");
  if (saved.error) throw saved.error;
  console.log(`${saved.data.length} of ${total} picks saved.`);
  if (saved.data.length !== total) failures.push(`${saved.data.length} picks saved, expected ${total}`);
  // Nothing was changed or removed, so pick n must hold sequence n.
  if (saved.data.some((pick, i) => pick.pick_no !== i + 1 || pick.seq !== i + 1)) {
    failures.push("the pick numbers or sequences have a gap");
  }

  const end = await db.from("mock_draft_rooms").select("status, pick_seq, version").eq("id", roomId).single();
  if (end.error) throw end.error;
  const { status, pick_seq: pickSeq, version } = end.data;
  console.log(`Room is ${status}, sequence ${pickSeq}, version ${version}.`);
  // The version starts at 1 and each pick sends one event.
  if (status !== "complete" || pickSeq !== total || version !== total + 1) {
    failures.push(`expected complete, sequence ${total}, version ${total + 1}`);
  }

  printCleanup(roomId);
  if (failures.length === 0) {
    console.log("PASSED");
    return;
  }
  console.log(`FAILED: ${failures.length}`);
  for (const failure of failures) console.log(`- ${failure}`);
  process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
