/**
 * Measures mock drafts with many rooms drafting at once (plan section 16, MD-T090).
 *
 * It WRITES to the live database. Every room is named "LOADTEST ..." and stays, because
 * the app cannot delete a room with picks. Each run prints the code and id of its rooms.
 * Run one step at a time and read the numbers before the next, larger one.
 *
 * What is real: it calls the same server code as the routes and the worker (checkRoomInput,
 * the one-save create function, the pool build, openRoom, readFrozenPool, the pick
 * function, advanceRoom, finishRoom, the heartbeat function) through the same API.
 *
 * What is not: one account owns every room, so the per-member limits cannot be used as
 * they are. The script leaves out the rate limit claims and passes the create function a
 * higher open room limit. No app code or setting changes. The sign-in check, the route
 * layer and Vercel are not in the times, and the distance from this computer to the
 * database is.
 *
 *   people   one person in team 12, 11 computer teams. The person picks, then the draft is
 *            moved on as the pick route does it. Beside each room one reader opens the
 *            room every 3 seconds and sends a heartbeat every 2.5 seconds (12 people).
 *   worker   no people. One copy of the worker's loop (5 rooms at once, 58 seconds) moves
 *            only these rooms, then they are closed.
 *
 * Run: npx tsx --tsconfig tsconfig.scripts.json --env-file=.env.local scripts/mock-draft-load.ts
 *   --owner=<user id>  the test account that owns the rooms and sits in team 12 (required)
 *   --mode=people      or worker
 *   --rooms=5          at most 40
 *   --speed=0          seconds between computer picks: 0, 3 or 8
 *   --rounds=15        odd, so that the person makes the last pick
 *   --ramp=300         ms between two new rooms. Starting a draft is the heaviest step, so a
 *                      larger number keeps many starts from falling together
 *   --clock=0          ms this computer's clock is behind the database's. The app waits for a
 *                      deadline by the clock of the computer it runs on, so a clock that is
 *                      behind adds a wait to every computer pick. CLOCK in the output says
 *                      what is left after this correction
 *   --out=file.json    where the measured numbers go
 */

import { fork } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { createClient } from "@supabase/supabase-js";

const option = (name: string, fallback: string): string =>
  process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;

const MODE = option("mode", "people");
const ROOMS = Number(option("rooms", "5"));
const SPEED = Number(option("speed", "0"));
const ROUNDS = Number(option("rounds", "15"));
const OWNER = option("owner", "");
const OUT = option("out", "");
const PART = option("part", "");
const CLOCK = Number(option("clock", "0"));
const TEAMS = 12;
const PERSON_SEAT = 12;
const MAX_ROOMS = 40;
/** A process keeps 12 pools. More rooms than that in one would read a pool for every pick. */
const ROOMS_PER_PROCESS = 10;
const RAMP_MS = Number(option("ramp", "300"));
/** This many bad calls in one process and it stops and closes its rooms. */
const MAX_TROUBLE = 10;
const SLOW_PICK_CALL_MS = 2000;
const ROOM_LIMIT_MS = 6 * 60_000 + TEAMS * ROUNDS * SPEED * 1500;

interface Sample {
  kind: string;
  ms: number;
}
interface RoomReport {
  name: string;
  code: string;
  id: string;
  status: string;
  picks: number;
  faults: string[];
  liveFrom: number;
  liveTo: number;
}
interface Part {
  samples: Sample[];
  calls: Sample[];
  errors: string[];
  outcomes: Record<string, number>;
  rooms: RoomReport[];
  clock: number;
  loopDelayP99: number;
  loopDelayMax: number;
  events: { wanted: number; got: number; state: string };
}

const part: Part = {
  samples: [],
  calls: [],
  errors: [],
  outcomes: {},
  rooms: [],
  clock: 0,
  loopDelayP99: 0,
  loopDelayMax: 0,
  events: { wanted: 0, got: 0, state: "not tried" },
};
let trouble = 0;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const stopped = () => trouble >= MAX_TROUBLE;

function fault(text: string): void {
  trouble += 1;
  part.errors.push(text);
}

async function timed<T>(kind: string, run: () => Promise<T>): Promise<T> {
  const startedAt = performance.now();
  try {
    return await run();
  } finally {
    part.samples.push({ kind, ms: performance.now() - startedAt });
  }
}

/** Database clock less this computer's, from the time each pick was saved. */
const clockGaps: number[] = [];

/** Times every API call the app code makes. */
function watchCalls(): void {
  const plain = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = init?.method ?? "GET";
    const label = `${method} ${url.pathname.replace(/^\/rest\/v1\//, "").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "id")}`;
    const startedAt = performance.now();
    const clockFrom = Date.now();
    try {
      const response = await plain(input, init);
      const ms = performance.now() - startedAt;
      part.calls.push({ kind: label, ms });
      if (!response.ok) {
        fault(`${label}: ${response.status} ${(await response.clone().text()).slice(0, 200)}`);
      } else if (label.endsWith("rpc/mock_draft_commit_pick")) {
        if (ms > SLOW_PICK_CALL_MS) fault(`slow pick call: ${Math.round(ms)} ms`);
        const body = (await response.clone().json()) as { picked_at?: string | null } | null;
        if (body?.picked_at) clockGaps.push(Date.parse(body.picked_at) - (clockFrom + Date.now()) / 2);
      }
      return response;
    } catch (error) {
      fault(`${label}: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  };
}

const quantile = (sorted: readonly number[], q: number) =>
  sorted.length === 0 ? NaN : sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];

async function runPart(): Promise<void> {
  const ownClock = Date.now;
  Date.now = () => ownClock() + CLOCK;
  watchCalls();
  const delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  // Loaded after the calls are watched.
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { readPlayerInjuries } = await import("@/lib/injury-history/read");
  const { addInjuries } = await import("@/lib/mock-draft/availability");
  const { RANDOM_CPU_PLAN, takeoverCpuMode } = await import("@/lib/mock-draft/cpu-modes");
  const { resolveRoomCpu } = await import("@/lib/mock-draft/cpu-plans");
  const { mergeCpuWeights } = await import("@/lib/mock-draft/cpu-weights");
  const { getKind } = await import("@/lib/mock-draft/kinds");
  const { seatForRoomPick } = await import("@/lib/mock-draft/order");
  const { createPoolLoaders, readShortInjuriesHeal, resolvePoolProjectionSource } = await import(
    "@/lib/mock-draft/pool-loader"
  );
  const { openRoom } = await import("@/lib/mock-draft/server/access");
  const { advanceRoom } = await import("@/lib/mock-draft/server/advance");
  const { readRoomChat } = await import("@/lib/mock-draft/server/chat");
  const { newShareCode, SENT_SETTINGS } = await import("@/lib/mock-draft/server/create-room");
  const { finishRoom, readStoredResults } = await import("@/lib/mock-draft/server/finish-room");
  const { releaseLease, takeLease } = await import("@/lib/mock-draft/server/lease");
  const { enterRoom } = await import("@/lib/mock-draft/server/member-view");
  const { callRoom } = await import("@/lib/mock-draft/server/results");
  const { checkRoomInput } = await import("@/lib/mock-draft/server/room-input");
  const { deletePool, pickPayload, readFrozenPool, savePool } = await import("@/lib/mock-draft/server/room-pool");
  const { readPicks, readRoomFormat, readRoomRow, readSeatRows, toSettings } = await import(
    "@/lib/mock-draft/server/rows"
  );
  const { readMockDraftSettingsForEdit } = await import("@/lib/mock-draft/settings-store");
  const { mapWithConcurrency } = await import("@/lib/supabase/fetch-all");

  const admin = createAdminClient();
  const stored = await readMockDraftSettingsForEdit(admin);
  if (!stored.ok || !stored.settings.feature.enabled) throw new Error("Mock drafts are off or not readable.");
  const settings = stored.settings;
  const caller = { userId: OWNER, settings };
  const kind = getKind("dynasty-startup")!;
  const [from, count] = PART.split(":").map(Number);

  async function createRoom(name: string): Promise<{ code: string; id: string }> {
    const code = await timed("create room", async () => {
      const input = {
        roomName: name, draftKind: "dynasty-startup", formatSlug: "dynasty-ppr-tep-sflex", teams: TEAMS,
        rounds: ROUNDS, lineup: { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 2, SUPER_FLEX: 1, K: 0, DEF: 0 },
        draftOrder: "snake", seatOrder: "manual", pickTimerSeconds: 120, cpuAutopick: true,
        cpuPickSpeedSeconds: SPEED, rookiePicks: false, rookieRounds: 1, watch: "anyone", chat: true,
      };
      const checked = await checkRoomInput(admin, OWNER, settings, input);
      if (!checked.ok) throw new Error(`settings refused: ${checked.message} ${JSON.stringify(checked.errors)}`);
      const all = { ...checked.data, rookieClassYear: null };
      const missing = SENT_SETTINGS.filter((key) => all[key] === undefined);
      if (missing.length > 0) throw new Error(`no value for ${missing.join(", ")}`);
      const shareCode = newShareCode();
      const { data, error } = await admin.rpc("mock_draft_create_room", {
        p_owner_id: OWNER,
        p_share_code: shareCode,
        p_settings: { ...all, lineup: { ...all.lineup } },
        p_cpu_plans: Array.from({ length: TEAMS }, () => RANDOM_CPU_PLAN),
        // One account owns every room, so its limit of 3 cannot hold here.
        p_max_open: 200,
      });
      if (error || data !== "ok") throw new Error(`room not made: ${error?.message ?? data}`);
      return shareCode;
    });
    const row = await readRoomRow(admin, { code });
    if (!row) throw new Error("new room not found");
    return { code, id: row.id };
  }

  /** As buildAndStart in start-room.ts, without the limit on starts. */
  async function startRoom(id: string): Promise<void> {
    await timed("start room, player list built", async () => {
      const lease = await takeLease(admin, id, 120);
      if (!lease) throw new Error("start lease not taken");
      try {
        const room = (await readRoomRow(admin, { id }))!;
        const now = new Date();
        const { formatSlug, teams, lineup, rookiePicks, rookieRounds } = toSettings(room);
        const snapshot = await kind.buildPool(
          {
            formatSlug, teams, lineup, rookiePicks, rookieRounds, rookieClassYear: 0,
            projectionSource: await resolvePoolProjectionSource(admin),
          },
          createPoolLoaders(admin),
          now,
        );
        const weights = mergeCpuWeights(kind.cpuProfile, settings.cpuWeights);
        const ids = snapshot.entries.flatMap((entry) => (entry.kind === "player" ? [entry.playerId] : []));
        const [injuries, heal] = await Promise.all([
          readPlayerInjuries(admin, ids),
          readShortInjuriesHeal(admin, now, weights.rules.lateSeasonWeek),
        ]);
        await savePool(admin, id, { ...snapshot, entries: addInjuries(snapshot.entries, injuries, heal) });
        const computers = (await readSeatRows(admin, id))
          .filter((seat) => seat.is_computer)
          .map(({ seat }) => ({ seat, plan: RANDOM_CPU_PLAN }));
        const cpu = resolveRoomCpu({
          roomId: id, kind: kind.slug, formatSlug, base: kind.cpuProfile, override: settings.cpuWeights, teams: computers,
        });
        const options = {
          cpuWeights: { ...cpu.weights, takeoverMode: takeoverCpuMode(kind.slug).slug },
          cpuPlans: Object.fromEntries(computers.map(({ seat }, turn) => [turn + 1, cpu.plans.get(seat)!])),
          computerPlans: { [RANDOM_CPU_PLAN]: computers.length },
          poolFor: {
            formatSlug: room.format_slug, teams: room.teams, lineup: room.lineup, rookiePicks: room.rookie_picks,
            rookieRounds: room.rookie_rounds, rookieClassYear: room.rookie_class_year,
          },
        };
        const started = await callRoom(admin, "mock_draft_set_state", {
          p_room_id: id, p_action: "start", p_actor_id: OWNER, p_actor_name: "LOADTEST",
          p_options: JSON.parse(JSON.stringify(options)),
        });
        if (!started.ok) throw new Error(`start refused: ${started.code}`);
      } finally {
        await releaseLease(admin, id, lease);
      }
    });
  }

  async function closeRoom(id: string): Promise<void> {
    const closed = await callRoom(admin, "mock_draft_set_state", {
      p_room_id: id, p_action: "close", p_actor_id: OWNER, p_actor_name: "LOADTEST",
    });
    if (closed.ok) await deletePool(admin, id);
    else part.errors.push(`room ${id} not closed: ${closed.code}`);
  }

  /** What readRoom reads, without its rate limit claim. */
  async function readRoomOnce(code: string): Promise<void> {
    await timed("room read", async () => {
      const opened = await openRoom(caller, code);
      if (!opened.ok) throw new Error(`room not opened: ${opened.code}`);
      const { room } = opened.data;
      await Promise.all([
        readRoomFormat(admin, room),
        readPicks(admin, room.id),
        readRoomChat(opened.data),
        enterRoom(admin, room, OWNER),
      ]);
    });
  }

  /** Each pick once, in order, for the right team, and each player once. */
  async function checkRoom(report: RoomReport, wantComplete: boolean): Promise<void> {
    const { data: rows, error } = await admin
      .from("mock_draft_picks")
      .select("pick_no, seq, seat, player_id, picked_at, made_by")
      .eq("room_id", report.id)
      .order("pick_no", { ascending: true });
    if (error) throw error;
    const room = await admin
      .from("mock_draft_rooms")
      .select("status, pick_seq")
      .eq("id", report.id)
      .single();
    if (room.error) throw room.error;
    report.status = room.data.status;
    report.picks = rows.length;
    const bad = (text: string) => report.faults.push(text);
    if (rows.some((row, i) => row.pick_no !== i + 1 || row.seq !== i + 1)) bad("a pick is missing, doubled or out of order");
    if (rows.some((row, i) => i > 0 && Date.parse(row.picked_at) < Date.parse(rows[i - 1].picked_at))) bad("pick times go back");
    if (new Set(rows.map((row) => row.player_id)).size !== rows.length) bad("a player was drafted twice");
    if (rows.some((row) => row.seat !== seatForRoomPick(row.pick_no, TEAMS, "snake"))) bad("a pick has the wrong team");
    if (room.data.pick_seq !== rows.length) bad("the room's pick count is wrong");
    if (wantComplete) {
      if (room.data.status !== "complete" || rows.length !== TEAMS * ROUNDS) bad(`not finished: ${rows.length} picks`);
      if (!(await readStoredResults(admin, report.id))) bad("no grades stored");
      const pool = await admin.from("mock_draft_room_pools").select("room_id").eq("room_id", report.id);
      if (pool.error || pool.data.length > 0) bad("player list not deleted");
    }
    // Between two computer picks: the whole time one takes, and the wait when the speed is not 0.
    rows.forEach((row, i) => {
      const before = rows[i - 1];
      if (row.made_by === "computer" && before?.made_by === "computer") {
        part.samples.push({ kind: "computer pick", ms: Date.parse(row.picked_at) - Date.parse(before.picked_at) });
      }
    });
  }

  const listener = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
  const arrivals: { at: number; pickedAt: number }[] = [];
  async function listen(id: string): Promise<boolean> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        part.events.state = "timed out";
        resolve(false);
      }, 8000);
      listener
        .channel(`mock-draft:${id}`, { config: { private: true } })
        .on("broadcast", { event: "pick" }, ({ payload }) => {
          part.events.got += 1;
          arrivals.push({ at: Date.now(), pickedAt: Date.parse((payload as { pickedAt: string }).pickedAt) });
        })
        .subscribe((state, error) => {
          part.events.state = error ? `${state}: ${error.message}` : state;
          if (state === "CLOSED") return;
          clearTimeout(timer);
          resolve(state === "SUBSCRIBED");
        });
    });
  }

  async function peopleRoom(index: number): Promise<void> {
    await sleep(index * RAMP_MS);
    const name = `LOADTEST p${ROOMS} s${SPEED} ${index + 1}`;
    const { code, id } = await createRoom(name);
    const report: RoomReport = { name, code, id, status: "", picks: 0, faults: [], liveFrom: 0, liveTo: 0 };
    part.rooms.push(report);
    let live = true;
    let reader: Promise<void> = Promise.resolve();
    let beats: Promise<void> = Promise.resolve();
    try {
      const claimed = await timed("take a team", () =>
        callRoom(admin, "mock_draft_claim_seat", {
          p_room_id: id, p_seat: PERSON_SEAT, p_member_id: OWNER, p_display_name: "LOADTEST person",
        }),
      );
      if (!claimed.ok) throw new Error(`team not taken: ${claimed.code}`);
      const listening = await listen(id);
      await startRoom(id);
      report.liveFrom = Date.now();
      const every = async (ms: number, run: () => Promise<unknown>) => {
        while (live && !stopped()) {
          await run().catch((error: unknown) => part.errors.push(`beside the draft: ${String(error)}`));
          await sleep(ms);
        }
      };
      reader = every(3000, () => readRoomOnce(code));
      beats = every(2500, () =>
        timed("heartbeat", () => callRoom(admin, "mock_draft_heartbeat", { p_room_id: id, p_member_id: OWNER })),
      );

      while (!stopped()) {
        if (Date.now() - report.liveFrom > ROOM_LIMIT_MS) throw new Error("room took too long");
        const moved = await advanceRoom(id, { waitForDue: true });
        part.outcomes[moved.outcome] = (part.outcomes[moved.outcome] ?? 0) + 1;
        if (moved.outcome === "more") continue;
        if (moved.outcome === "busy") {
          await sleep(300);
          continue;
        }
        if (moved.outcome !== "waiting") throw new Error(`draft stopped: ${moved.outcome}`);

        // What the person's browser already holds.
        const room = await readRoomRow(admin, { id });
        const pickNo = room?.current_pick_no;
        if (!room || !pickNo) throw new Error("nobody is on the clock");
        if (seatForRoomPick(pickNo, TEAMS, "snake") !== PERSON_SEAT) continue;
        const taken = new Set((await readPicks(admin, id)).picks.map((pick) => pick.entryId));
        await sleep(500 + Math.random() * 1000);

        const result = await timed("person pick", async () => {
          const opened = await openRoom(caller, code);
          if (!opened.ok) throw new Error(`room not opened: ${opened.code}`);
          const pool = await readFrozenPool(admin, id);
          const entry = pool?.entries.find((e) => e.kind === "player" && !taken.has(e.entryId));
          if (!pool || !entry) throw new Error("nobody left to pick");
          return callRoom(admin, "mock_draft_commit_pick", {
            p_room_id: id, p_expected_pick_no: pickNo, p_entry: pickPayload(entry, pool), p_made_by: "member",
            p_actor_id: OWNER, p_actor_seat: PERSON_SEAT, p_actor_name: "LOADTEST person",
          });
        });
        if (!result.ok) throw new Error(`person pick refused: ${result.code}`);
        if (result.data.status === "complete") {
          report.liveTo = Date.now();
          live = false;
          const results = await timed("finish and grade", () => finishRoom(admin, id));
          if (!results) fault("grades not stored");
          break;
        }
      }
      if (listening) part.events.wanted += TEAMS * ROUNDS;
    } catch (error) {
      fault(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
    live = false;
    report.liveTo ||= Date.now();
    await Promise.all([reader, beats]);
    await checkRoom(report, true);
    if (report.status !== "complete") await closeRoom(id);
  }

  /** The loop of app/api/cron/mock-draft-advance, for these rooms only. */
  async function workerRun(ids: string[]): Promise<void> {
    const stopAt = Date.now() + 58_000;
    let queue = ids.map((id) => ({ id, at: 0 }));
    const visit = async ({ id }: { id: string }): Promise<void> => {
      const left = stopAt - Date.now();
      if (left < 1000) return;
      const moved = await timed("worker visit", () =>
        advanceRoom(id, { maxPicks: 30, budgetMs: Math.min(8000, left), finishUnattended: true }),
      );
      part.outcomes[moved.outcome] = (part.outcomes[moved.outcome] ?? 0) + 1;
      if (moved.outcome === "more") queue.push({ id, at: Date.now() });
      else if (moved.outcome === "busy") queue.push({ id, at: Date.now() + 5000 });
      else if (moved.outcome === "waiting" && moved.dueAt) {
        queue.push({ id, at: Math.max(Date.parse(moved.dueAt), Date.now() + 1000) });
      }
    };
    while (queue.length > 0 && Date.now() <= stopAt - 1000 && !stopped()) {
      const now = Date.now();
      const ready = queue.filter((item) => item.at <= now);
      if (ready.length === 0) {
        await sleep(Math.min(...queue.map((item) => item.at)) - now);
        continue;
      }
      queue = queue.filter((item) => item.at > now);
      await mapWithConcurrency(ready, 5, visit);
    }
  }

  const indexes = Array.from({ length: count }, (_, i) => from + i);
  if (MODE === "people") {
    await Promise.all(
      indexes.map((index) => peopleRoom(index).catch((error: unknown) => fault(`room ${index + 1}: ${String(error)}`))),
    );
  } else {
    const made: RoomReport[] = [];
    for (const index of indexes) {
      if (stopped()) break;
      const name = `LOADTEST w${ROOMS} s${SPEED} ${index + 1}`;
      const room = await createRoom(name);
      const report = { name, ...room, status: "", picks: 0, faults: [], liveFrom: 0, liveTo: 0 };
      part.rooms.push(report);
      made.push(report);
    }
    try {
      await mapWithConcurrency(made, 4, (room) => startRoom(room.id));
      const startedAt = Date.now();
      await workerRun(made.map((room) => room.id));
      for (const room of made) Object.assign(room, { liveFrom: startedAt, liveTo: Date.now() });
    } catch (error) {
      fault(String(error));
    }
    for (const room of made) {
      await checkRoom(room, false);
      if (room.status !== "complete") await closeRoom(room.id);
    }
  }

  await sleep(1500);
  const gaps = clockGaps.sort((a, b) => a - b);
  const clock = quantile(gaps, 0.5);
  for (const { at, pickedAt } of arrivals) {
    part.samples.push({ kind: "live event after the pick was saved", ms: at + clock - pickedAt });
  }
  await listener.removeAllChannels();
  part.clock = clock;
  part.loopDelayP99 = delay.percentile(99) / 1e6;
  part.loopDelayMax = delay.max / 1e6;
  writeFileSync(OUT, JSON.stringify(part));
  process.exit(0);
}

function table(title: string, samples: readonly Sample[]): void {
  console.log(title);
  for (const kind of [...new Set(samples.map((s) => s.kind))].sort()) {
    const ms = samples.filter((s) => s.kind === kind).map((s) => s.ms).sort((a, b) => a - b);
    console.log(
      `  ${kind}: count ${ms.length}, median ${Math.round(quantile(ms, 0.5))}, p95 ${Math.round(quantile(ms, 0.95))}, worst ${Math.round(ms[ms.length - 1])} ms`,
    );
  }
}

async function main(): Promise<void> {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  if (!uuid.test(OWNER) || !OUT) throw new Error("--owner and --out are required.");
  if (!Number.isInteger(ROOMS) || ROOMS < 1 || ROOMS > MAX_ROOMS) throw new Error(`--rooms is 1 to ${MAX_ROOMS}.`);
  if (MODE !== "people" && MODE !== "worker") throw new Error("--mode is people or worker.");
  if (MODE === "people" && ROUNDS % 2 === 0) throw new Error("--rounds must be odd.");

  const startedAt = Date.now();
  console.log(`START ${new Date(startedAt).toISOString()} ${MODE}, ${ROOMS} rooms, speed ${SPEED}, ${ROUNDS} rounds`);
  // The worker is one process. People's requests are spread over several.
  const size = MODE === "worker" ? ROOMS : ROOMS_PER_PROCESS;
  const files: string[] = [];
  const children = Array.from({ length: Math.ceil(ROOMS / size) }, (_, i) => {
    const file = `${OUT}.part${i}`;
    files.push(file);
    const args = process.argv.slice(2).filter((arg) => !arg.startsWith("--out="));
    return new Promise<number | null>((resolve) => {
      fork(process.argv[1], [...args, `--part=${i * size}:${Math.min(size, ROOMS - i * size)}`, `--out=${file}`], {
        execArgv: process.execArgv,
      }).on("exit", resolve);
    });
  });
  const codes = await Promise.all(children);
  if (codes.some((code) => code !== 0)) console.log(`A PROCESS FAILED: exit codes ${codes.join(", ")}`);
  const parts = files.flatMap((file): Part[] => {
    try {
      return [JSON.parse(readFileSync(file, "utf8")) as Part];
    } catch {
      console.log(`No numbers from ${file}`);
      return [];
    }
  });
  const rooms = parts.flatMap((p) => p.rooms);
  const errors = parts.flatMap((p) => p.errors);
  const outcomes: Record<string, number> = {};
  for (const p of parts) for (const [key, n] of Object.entries(p.outcomes)) outcomes[key] = (outcomes[key] ?? 0) + n;
  const live = rooms.filter((room) => room.liveFrom > 0);
  const atOnce = Math.max(
    0,
    ...live.map((room) => live.filter((o) => o.liveFrom <= room.liveFrom && o.liveTo > room.liveFrom).length),
  );
  const picks = rooms.reduce((sum, room) => sum + room.picks, 0);
  const seconds = (Math.max(...live.map((r) => r.liveTo)) - Math.min(...live.map((r) => r.liveFrom))) / 1000;

  table("TIMES", parts.flatMap((p) => p.samples));
  table("API CALLS", parts.flatMap((p) => p.calls));
  console.log(`ROOMS ${rooms.length}, complete ${rooms.filter((r) => r.status === "complete").length}, most live at once ${atOnce}`);
  console.log(`PICKS ${picks} in ${seconds.toFixed(1)} s, ${(picks / seconds).toFixed(1)} a second`);
  console.log(`OUTCOMES ${JSON.stringify(outcomes)}`);
  console.log(`LIVE EVENTS ${JSON.stringify(parts.map((p) => p.events))}`);
  console.log(`CLOCK of the database ahead by, ms: ${parts.map((p) => Math.round(p.clock)).join(", ")}`);
  console.log(
    `THIS COMPUTER held up, p99 and worst ms: ${parts.map((p) => `${Math.round(p.loopDelayP99)}/${Math.round(p.loopDelayMax)}`).join(", ")}`,
  );
  console.log(`ROOM FAULTS ${rooms.filter((r) => r.faults.length > 0).map((r) => `${r.code}: ${r.faults.join("; ")}`).join(" | ") || "none"}`);
  console.log(`ERRORS ${errors.length}`);
  for (const error of [...new Set(errors)].slice(0, 15)) console.log(`  ${error}`);
  for (const room of rooms) console.log(`ROOM ${room.code} ${room.id} ${room.status} ${room.picks} ${room.name}`);
  console.log(`END after ${((Date.now() - startedAt) / 1000).toFixed(0)} s`);
  writeFileSync(OUT, JSON.stringify({ startedAt, parts }));
}

(PART ? runPart() : main()).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
