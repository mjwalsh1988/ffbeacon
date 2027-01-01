import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { recordCronRun } from "@/lib/cron-runs";
import { fetchAllRows, mapWithConcurrency } from "@/lib/supabase/fetch-all";
import { advanceRoom } from "@/lib/mock-draft/server/advance";
import { pauseUnattended } from "@/lib/mock-draft/server/room-controls";
import { readMockDraftSettingsForEdit } from "@/lib/mock-draft/settings-store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Most rooms one run works on. Rooms with a passed deadline come first. */
const MAX_ROOMS_PER_RUN = 100;
/**
 * No new call starts after this. Just under the minute between runs, so one run
 * meets the next. A short overlap is safe: each room has a lease.
 */
const RUN_BUDGET_MS = 58_000;
/** Another caller holds the room's lease. Look again instead of dropping it. */
const BUSY_RETRY_MS = 5_000;
/** The most one room gets before the others have their turn. */
const CALL_BUDGET_MS = 8_000;
const PICKS_PER_CALL = 30;
const ROOMS_AT_ONCE = 5;
/** Too little time left to start a call, and the shortest wait between two looks. */
const MIN_STEP_MS = 1_000;

interface LiveRoom {
  id: string;
  pick_deadline_at: string | null;
  cpu_autopick: boolean;
  last_activity_at: string;
}

interface Counts {
  /** Live rooms. */
  rooms: number;
  /** Left for the next run by the bounds. */
  deferred: number;
  picks: number;
  completed: number;
  paused: number;
  stuck: number;
  busy: number;
  failed: number;
  failedSteps?: string[];
}

type WorkerResult = Counts | { skipped: true; reason: string };

interface Waiting {
  room: LiveRoom;
  at: number;
  seen: boolean;
}

/**
 * Passed deadlines first, oldest first. Then rooms with computer picking on, so
 * idle rooms that wait for people cannot crowd them out, each kind with the
 * room left alone longest first.
 */
function inOrder(rooms: LiveRoom[], now: number): LiveRoom[] {
  const due = (room: LiveRoom) => {
    const at = room.pick_deadline_at === null ? NaN : Date.parse(room.pick_deadline_at);
    return at <= now ? at : Infinity;
  };
  return [...rooms].sort(
    (a, b) =>
      due(a) - due(b) ||
      Number(b.cpu_autopick) - Number(a.cpu_autopick) ||
      Date.parse(a.last_activity_at) - Date.parse(b.last_activity_at) ||
      0,
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function moveRooms(admin: ReturnType<typeof createAdminClient>): Promise<Counts> {
  const stopAt = Date.now() + RUN_BUDGET_MS;
  // Every live room, not only those past a deadline: when nobody is there a room
  // is finished before its clock runs out, and a computer team can have no clock.
  const live = await fetchAllRows<LiveRoom>("mock draft live rooms", (from, to) =>
    admin
      .from("mock_draft_rooms")
      .select("id, pick_deadline_at, cpu_autopick, last_activity_at")
      .eq("status", "live")
      .is("closed_at", null)
      .order("id", { ascending: true })
      .range(from, to),
  );
  const taken = inOrder(live, Date.now()).slice(0, MAX_ROOMS_PER_RUN);
  const counts: Counts = {
    rooms: live.length,
    deferred: live.length - taken.length,
    picks: 0,
    completed: 0,
    paused: 0,
    stuck: 0,
    busy: 0,
    failed: 0,
  };
  let queue: Waiting[] = taken.map((room) => ({ room, at: 0, seen: false }));

  async function visit(item: Waiting): Promise<void> {
    const left = stopAt - Date.now();
    if (left < MIN_STEP_MS) {
      queue.push(item);
      return;
    }
    const { room } = item;
    try {
      // With computer picking off there may be nobody to pick for. The database
      // pauses the room only when nobody has been there for 30 minutes.
      if (!item.seen && !room.cpu_autopick) {
        const paused = await pauseUnattended(room.id);
        if (paused.ok) {
          counts.paused += 1;
          return;
        }
        if (paused.code === "failed") counts.failed += 1;
      }
      const result = await advanceRoom(room.id, {
        maxPicks: PICKS_PER_CALL,
        budgetMs: Math.min(CALL_BUDGET_MS, left),
        finishUnattended: true,
      });
      counts.picks += result.picksMade;
      const again = (at: number) => queue.push({ room, at, seen: true });
      if (result.outcome === "complete") counts.completed += 1;
      else if (result.outcome === "stuck") counts.stuck += 1;
      else if (result.outcome === "busy") {
        counts.busy += 1;
        const at = Date.now() + BUSY_RETRY_MS;
        if (at <= stopAt - MIN_STEP_MS) again(at);
      } else if (result.outcome === "failed") counts.failed += 1;
      else if (result.outcome === "more") again(Date.now());
      else if (result.outcome === "waiting" && result.dueAt !== null) {
        const at = Math.max(Date.parse(result.dueAt), Date.now() + MIN_STEP_MS);
        if (at <= stopAt - MIN_STEP_MS) again(at);
      }
    } catch (error) {
      counts.failed += 1;
      console.error(`[cron/mock-draft-advance] room ${room.id} failed`, error);
    }
  }

  // Waiting for a deadline that is known happens here, holding no room's lease.
  // It is a timer for the next pick, not a rate limit.
  while (queue.length > 0 && Date.now() <= stopAt - MIN_STEP_MS) {
    const now = Date.now();
    const ready = queue.filter((item) => item.at <= now);
    if (ready.length === 0) {
      await sleep(Math.min(...queue.map((item) => item.at)) - now);
      continue;
    }
    queue = queue.filter((item) => item.at > now);
    await mapWithConcurrency(ready, ROOMS_AT_ONCE, visit);
  }

  counts.deferred += queue.filter((item) => !item.seen).length;
  if (counts.failed > 0) counts.failedSteps = [`${counts.failed} room calls failed. The server log has them.`];
  return counts;
}

/** A run that changed nothing is not written down, apart from the hourly one. */
function isQuiet(result: WorkerResult): boolean {
  if ("skipped" in result) return true;
  const { picks, completed, paused, stuck, failed, deferred } = result;
  return picks + completed + paused + stuck + failed + deferred === 0;
}

/**
 * GET /api/cron/mock-draft-advance
 *
 * Keeps mock drafts moving when no browser has the room open (plan sections 8.3
 * and 8.4): it makes the picks whose time ran out and the computer teams' picks,
 * finishes a draft nobody is at, and pauses one that nobody can move.
 *
 * Iterates live mock draft ROOMS. It is not the per-league cron the League Pulse
 * rules forbid: it never reads a league and makes no Sleeper request.
 *
 * When the feature is switched off it moves nothing.
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` only.
 */
export async function GET(req: Request) {
  const cronAuth = verifyCronRequest(req);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  const admin = createAdminClient();
  try {
    const result = await recordCronRun(
      admin,
      "mock-draft-advance",
      async (): Promise<WorkerResult> => {
        const read = await readMockDraftSettingsForEdit(admin);
        if (!read.ok) throw new Error("The mock draft settings could not be read, so nothing was moved.");
        if (!read.settings.feature.enabled) {
          return { skipped: true, reason: "Mock drafts are switched off, so nothing was moved." };
        }
        return moveRooms(admin);
      },
      // The timeout is under maxDuration, so a run that hangs leaves a row.
      { quietWhen: isQuiet, timeoutMs: 110_000 },
    );
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/mock-draft-advance] failed", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
