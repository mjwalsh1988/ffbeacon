import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { seatForRoomPick } from "../order";
import { buildSyntheticPool } from "../test-fixtures";
import type { PlayerEntry } from "../types";
import {
  answer, callerFor, CODE, FakeDatabase, MEMBER, OWNER, personIn, ROOM_ID, roomDatabase, seatRow, viewRow,
} from "./test-client";

const mocks = vi.hoisted(() => ({ db: null as unknown as { client: unknown }, claim: vi.fn(), ranks: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.db.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: mocks.claim }));
vi.mock("@/lib/permissions/check", () => ({ hasPermissionForUser: async () => false }));
vi.mock("./room-projections", () => ({
  loadRoomProjections: async () => ({ board: null, throughWeek: 14, display: { min: 1, max: 99, sharpness: 1 } }),
}));
vi.mock("@/lib/on-the-clock/board-loader", () => ({ loadRankedBoard: mocks.ranks }));

import { advanceRoom, tickRoom } from "./advance";
import { forgetPool } from "./room-pool";

const NOW = Date.parse("2026-12-31T12:00:00Z");
const at = (ms: number) => new Date(NOW + ms).toISOString();
const players = buildSyntheticPool().filter((entry): entry is PlayerEntry => entry.kind === "player");
let db: FakeDatabase;

/** A small copy of the rules in mock_draft_commit_pick. */
function commitPick(args: Record<string, unknown>) {
  const room = db.tables.mock_draft_rooms[0];
  const figures = () => ({
    version: room.version, room_status: room.status, current_pick_no: room.current_pick_no, deadline_at: room.pick_deadline_at,
  });
  if (room.status !== "live") return answer(`room_${room.status}`, figures());
  if (room.current_pick_no !== args.p_expected_pick_no) return answer("pick_moved", figures());
  const pickNo = room.current_pick_no as number;
  const seat = db.tables.mock_draft_seats[seatForRoomPick(pickNo, 10, "snake") - 1];
  const deadline = room.pick_deadline_at as string | null;
  const due = deadline === null ? seat.is_computer || seat.autopick : Date.parse(deadline) <= Date.now();
  if (!room.cpu_autopick || (!args.p_force && !due)) return answer("not_due", figures());
  const entry = args.p_entry as PlayerEntry;
  if (db.tables.mock_draft_picks.some((pick) => pick.player_id === entry.playerId)) return answer("player_taken", figures());
  const picked_at = new Date().toISOString();
  db.tables.mock_draft_picks.push({
    room_id: ROOM_ID, pick_no: pickNo, round: 1, seat: seat.seat, seq: pickNo, picked_at, created_at: picked_at,
    made_by: args.p_made_by, player_id: entry.playerId, rookie_class_year: null, player_name: entry.name,
    player_position: entry.position, nfl_team: null, overall_rank: entry.overallRank, value: entry.value, changed: false,
  });
  if (args.p_made_by === "timer") {
    seat.consecutive_timeouts = (seat.consecutive_timeouts as number) + 1;
    seat.autopick = (seat.consecutive_timeouts as number) >= 2;
  }
  const last = pickNo === (room.rounds as number) * 10;
  const next = db.tables.mock_draft_seats[seatForRoomPick(Math.min(pickNo + 1, 200), 10, "snake") - 1];
  const ms = next.is_computer || next.autopick ? speed : 60_000;
  Object.assign(room, {
    version: (room.version as number) + 1,
    current_pick_no: last ? null : pickNo + 1,
    status: last ? "complete" : "live",
    pick_deadline_at: last ? null : new Date(Date.now() + ms).toISOString(),
  });
  return answer("ok", { ...figures(), pick_no: pickNo, seq: pickNo, picked_at, seat: seat.seat });
}

/** How long a computer team waits. Zero so a run needs no clock. */
let speed = 0;

function setUp(room = {}, seats?: Record<string, unknown>[]) {
  db = roomDatabase({ pick_deadline_at: at(0), ...room });
  mocks.db = db;
  forgetPool(ROOM_ID);
  db.tables.mock_draft_seats = seats ?? Array.from({ length: 10 }, (_, i) => seatRow(i + 1));
  db.tables.mock_draft_room_pools = [
    { room_id: ROOM_ID, pool: players, projection_source: "test", adp_as_of: null, captured_at: "x" },
  ];
  db.tables.format_configs = [
    { slug: "dynasty-ppr-sflex", display_name: "Superflex", league_type: "dynasty", scoring_type: "ppr", is_active: true, is_superflex: true, te_premium_bonus: 0, display_order: 1 },
  ];
  db.handlers = {
    try_acquire_mock_draft_lease: () => "token",
    release_mock_draft_lease: () => true,
    mock_draft_commit_pick: commitPick,
    mock_draft_set_state: () => answer("ok", { room_status: "paused" }),
    mock_draft_post_message: () => answer("ok"),
  };
}

const commits = () => db.callsTo("mock_draft_commit_pick");
const picked = () => (commits()[0]?.p_entry as PlayerEntry | undefined)?.entryId;
/** A person in team 1, on the clock, out of time. */
const latePerson = (view = {}, room = {}) => {
  setUp(room, [personIn(1, MEMBER, "Max"), ...Array.from({ length: 9 }, (_, i) => seatRow(i + 2))]);
  db.tables.mock_draft_member_views = [viewRow(view)];
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.claim.mockReset().mockResolvedValue(true);
  mocks.ranks.mockReset();
  speed = 0;
  setUp();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a run of computer teams", () => {
  it("picks until its bound, with nobody taken twice and no actor", async () => {
    expect(await advanceRoom(ROOM_ID, { maxPicks: 15 })).toMatchObject({ outcome: "more", picksMade: 15 });
    expect(new Set(db.tables.mock_draft_picks.map((pick) => pick.player_id)).size).toBe(15);
    for (const args of commits()) {
      expect(args).toMatchObject({ p_made_by: "computer", p_force: false });
      expect(args.p_entry).toHaveProperty("adp");
      expect(args.p_entry).toHaveProperty("adpAsOf");
      expect(args.p_entry).toHaveProperty("age");
      expect(args).not.toHaveProperty("p_actor_id");
    }
    expect(db.callsTo("release_mock_draft_lease")).toMatchObject([{ p_token: "token" }]);
  });

  it("makes the same picks every time", async () => {
    await advanceRoom(ROOM_ID, { maxPicks: 12 });
    const before = db.tables.mock_draft_picks.map((pick) => pick.player_id);
    setUp();
    await advanceRoom(ROOM_ID, { maxPicks: 12 });
    expect(db.tables.mock_draft_picks.map((pick) => pick.player_id)).toEqual(before);
  });

  it("finishes the draft, stores the results and deletes the pool", async () => {
    expect(await advanceRoom(ROOM_ID, { maxPicks: 500 })).toMatchObject({ outcome: "complete", picksMade: 200 });
    expect(db.tables.mock_draft_rooms[0].results).toMatchObject({ gradeVersion: 2 });
    expect(db.tables.mock_draft_room_pools).toEqual([]);
  });

  it("stops at a person and says when their time is up", async () => {
    setUp({}, [seatRow(1), personIn(2, MEMBER, "Max"), ...Array.from({ length: 8 }, (_, i) => seatRow(i + 3))]);
    expect(await advanceRoom(ROOM_ID)).toEqual({ outcome: "waiting", picksMade: 1, dueAt: at(60_000) });
  });

  it("stops at its time budget", async () => {
    db.handlers.mock_draft_commit_pick = (args) => {
      vi.setSystemTime(Date.now() + 4000);
      return commitPick(args);
    };
    expect(await advanceRoom(ROOM_ID, { budgetMs: 10_000 })).toMatchObject({ outcome: "more", picksMade: 3 });
  });

  it("does nothing early, unless it was asked to wait", async () => {
    speed = 2000;
    setUp({ pick_deadline_at: at(2000) });
    expect(await advanceRoom(ROOM_ID)).toEqual({ outcome: "waiting", picksMade: 0, dueAt: at(2000) });
    const running = advanceRoom(ROOM_ID, { waitForDue: true, budgetMs: 10_000 });
    await vi.advanceTimersByTimeAsync(11_000);
    expect(await running).toMatchObject({ outcome: "waiting", picksMade: 4 });
  });

  it("picks for a computer team that has no deadline", async () => {
    setUp({ pick_deadline_at: null, pick_timer_seconds: null });
    expect(await advanceRoom(ROOM_ID, { maxPicks: 1 })).toMatchObject({ outcome: "more", picksMade: 1 });
  });
});

describe("waiting for a deadline", () => {
  const maxUp = () =>
    setUp({ pick_deadline_at: at(60_000) }, [
      personIn(1, MEMBER, "Max"), ...Array.from({ length: 9 }, (_, i) => seatRow(i + 2)),
    ]);

  it("sees a person's early pick and does not sleep to their old deadline", async () => {
    speed = 2000;
    maxUp();
    const running = advanceRoom(ROOM_ID, { waitForDue: true, budgetMs: 70_000, maxPicks: 1 });
    await vi.advanceTimersByTimeAsync(2000);
    expect(commits()).toEqual([]);
    // Max picks, so the computer team after them is due now.
    Object.assign(db.tables.mock_draft_rooms[0], { current_pick_no: 2, pick_deadline_at: at(2000), version: 6 });
    await vi.advanceTimersByTimeAsync(1200);
    expect(commits()).toMatchObject([{ p_expected_pick_no: 2 }]);
    await vi.advanceTimersByTimeAsync(70_000);
    await running;
  });

  it("does not read the whole room again while nothing changes", async () => {
    maxUp();
    const from = vi.fn();
    const real = db.client;
    mocks.db = { client: { ...real, rpc: real.rpc, from: (table: string) => (from(table), real.from(table as never)) } };
    const running = advanceRoom(ROOM_ID, { waitForDue: true, budgetMs: 70_000, maxPicks: 1 });
    await vi.advanceTimersByTimeAsync(70_000);
    expect(await running).toMatchObject({ picksMade: 1 });
    // The seats are read with the whole turn, never for a look.
    expect(from.mock.calls.filter(([table]) => table === "mock_draft_seats").length).toBeLessThan(5);
  });

  it("waits out a database clock that is a little behind", async () => {
    db.handlers.mock_draft_commit_pick = (args) => (Date.now() < NOW + 50 ? answer("not_due") : commitPick(args));
    const running = advanceRoom(ROOM_ID, { maxPicks: 1 });
    await vi.advanceTimersByTimeAsync(500);
    expect(await running).toMatchObject({ outcome: "more", picksMade: 1 });
  });

  it("asks again when the database says the clock has not run out", async () => {
    latePerson({}, { cpu_autopick: false });
    db.handlers.mock_draft_set_state = () => answer(Date.now() < NOW + 50 ? "not_due" : "ok");
    const running = advanceRoom(ROOM_ID);
    await vi.advanceTimersByTimeAsync(500);
    expect(await running).toMatchObject({ outcome: "waiting" });
    expect(db.callsTo("mock_draft_set_state")).toHaveLength(2);
  });

  it("waits for a deadline under a second away without being asked", async () => {
    setUp({ pick_deadline_at: at(500) });
    speed = 2000;
    const running = advanceRoom(ROOM_ID);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await running).toMatchObject({ outcome: "waiting", picksMade: 1 });
  });

  it("never asks for a lease or a run longer than the longest lease", async () => {
    await advanceRoom(ROOM_ID, { budgetMs: 10_000_000, maxPicks: 1 });
    expect(db.callsTo("try_acquire_mock_draft_lease")[0]).toMatchObject({ p_seconds: 300 });
  });
});

describe("a person whose time ran out", () => {
  it("gets the first player left in their queue", async () => {
    const [taken, wanted] = [players[30], players[60]];
    latePerson({ queue: ["r:2027", taken.entryId, wanted.entryId] }, { current_pick_no: 20 });
    db.tables.mock_draft_picks = [
      { room_id: ROOM_ID, pick_no: 1, round: 1, seat: 1, seq: 1, picked_at: at(-1), created_at: at(-1), made_by: "member", player_id: taken.playerId, rookie_class_year: null, player_name: taken.name, player_position: taken.position, nfl_team: null, overall_rank: 31, value: 1, changed: false },
    ];
    await advanceRoom(ROOM_ID, { maxPicks: 1 });
    expect(picked()).toBe(wanted.entryId);
    expect(commits()[0]).toMatchObject({ p_made_by: "timer", p_force: false });
  });

  it("gets the best left in their own ranking when the queue is empty", async () => {
    const top = players[90];
    latePerson({
      order_id: "my_board", imported_player_ids: [top.playerId, players[0].playerId], imported_tier_breaks: [], imported_label: "Mine", imported_at: "x",
    });
    await advanceRoom(ROOM_ID, { maxPicks: 1 });
    expect(picked()).toBe(top.entryId);
  });

  it("does not take one position without end from a ranking", async () => {
    const quarterbacks = players.filter((player) => player.position === "QB");
    latePerson(
      { order_id: "my_board", imported_player_ids: quarterbacks.map((qb) => qb.playerId), imported_tier_breaks: [], imported_label: "Mine", imported_at: "x" },
      { current_pick_no: 81 },
    );
    db.tables.mock_draft_picks = [1, 20, 21, 40].map((pick_no, i) => ({
      room_id: ROOM_ID, pick_no, round: i + 1, seat: 1, seq: i + 1, picked_at: at(-1), created_at: at(-1), made_by: "member", player_id: quarterbacks[i].playerId, rookie_class_year: null, player_name: "QB", player_position: "QB", nfl_team: null, overall_rank: i + 1, value: 1, changed: false,
    }));
    await advanceRoom(ROOM_ID, { maxPicks: 1 });
    expect((commits()[0].p_entry as PlayerEntry).position).not.toBe("QB");
  });

  it("uses the ranks of another format, and still picks when they cannot be read", async () => {
    latePerson({ order_id: "values", order_format_slug: "dynasty-ppr-std" });
    mocks.ranks.mockResolvedValue({ status: "ok", players: [{ playerId: players[75].playerId, overallRank: 1 }] });
    await advanceRoom(ROOM_ID, { maxPicks: 1 });
    expect(picked()).toBe(players[75].entryId);
    latePerson({ order_id: "values", order_format_slug: "dynasty-half-std" });
    mocks.ranks.mockResolvedValue({ status: "error" });
    expect(await advanceRoom(ROOM_ID, { maxPicks: 1 })).toMatchObject({ picksMade: 1 });
  });

  it("does not guess when their queue cannot be read", async () => {
    latePerson({ queue: [players[5].entryId] });
    db.broken.add("mock_draft_member_views");
    expect(await advanceRoom(ROOM_ID)).toMatchObject({ outcome: "failed", picksMade: 0 });
    expect(commits()).toEqual([]);
    expect(db.callsTo("release_mock_draft_lease")).toHaveLength(1);
  });

  it("is left alone with computer picking off, and the passed clock is cleared once", async () => {
    latePerson({}, { cpu_autopick: false });
    expect(await advanceRoom(ROOM_ID, { finishUnattended: true })).toMatchObject({ outcome: "waiting", dueAt: null });
    expect(db.callsTo("mock_draft_set_state")).toMatchObject([{ p_action: "expire_clock" }]);
    expect(commits()).toEqual([]);
    latePerson({}, { cpu_autopick: false, pick_deadline_at: null });
    await advanceRoom(ROOM_ID);
    expect(db.callsTo("mock_draft_set_state")).toEqual([]);
  });
});

describe("a room nobody is in", () => {
  const twoPeople = (seen: string) => {
    setUp({ pick_deadline_at: at(3_600_000), started_at: at(-600_000) }, [
      personIn(1, MEMBER, "Max"), personIn(2, OWNER, "Olive"), ...Array.from({ length: 8 }, (_, i) => seatRow(i + 3)),
    ]);
    db.tables.mock_draft_member_views = [viewRow({ last_seen_at: at(-900_000) }), viewRow({ member_id: OWNER, last_seen_at: seen })];
  };

  it("drafts on at the computer's speed when the worker asks", async () => {
    twoPeople(at(-121_000));
    const result = await advanceRoom(ROOM_ID, { finishUnattended: true });
    expect(result).toEqual({ outcome: "waiting", picksMade: 1, dueAt: at(2000) });
    expect(commits()).toMatchObject([{ p_made_by: "timer", p_force: true }]);
    expect(commits()[0]).not.toHaveProperty("p_actor_id");
  });

  it("honors the clock when someone was just here, or nobody asked", async () => {
    twoPeople(at(-60_000));
    expect(await advanceRoom(ROOM_ID, { finishUnattended: true })).toMatchObject({ picksMade: 0, dueAt: at(3_600_000) });
    twoPeople(at(-121_000));
    expect(await advanceRoom(ROOM_ID)).toMatchObject({ picksMade: 0, dueAt: at(3_600_000) });
  });
});

describe("what can go wrong", () => {
  it("pauses with a line in the chat when there is nobody to pick", async () => {
    db.tables.mock_draft_room_pools[0].pool = players.map((player) => ({ ...player, position: "K" }));
    expect(await advanceRoom(ROOM_ID)).toMatchObject({ outcome: "stuck", picksMade: 0 });
    expect(db.callsTo("mock_draft_set_state")).toMatchObject([{ p_action: "pause", p_actor_name: "FF Beacon" }]);
    expect(db.callsTo("mock_draft_post_message")[0].p_body).toBe(
      'Paused because the computer has nobody it may pick for Team 1. The room owner can set "When time runs out" to Wait, resume, and pick for them.',
    );
    expect(commits()).toEqual([]);
  });

  it("does nothing without the lease", async () => {
    db.handlers.try_acquire_mock_draft_lease = () => null;
    expect(await advanceRoom(ROOM_ID)).toEqual({ outcome: "busy", picksMade: 0, dueAt: null });
    expect(db.calls).toHaveLength(1);
  });

  it("reads the room again after a refusal, and gives up after three in a row", async () => {
    let refused = 0;
    db.handlers.mock_draft_commit_pick = (args) => (refused++ === 0 ? answer("pick_moved") : commitPick(args));
    expect(await advanceRoom(ROOM_ID, { maxPicks: 2 })).toMatchObject({ outcome: "more", picksMade: 2 });
    db.calls = [];
    db.handlers.mock_draft_commit_pick = () => answer("pick_moved");
    expect(await advanceRoom(ROOM_ID)).toMatchObject({ outcome: "busy", picksMade: 0 });
    expect(commits()).toHaveLength(3);
  });

  it("never throws, whatever breaks", async () => {
    db.handlers.release_mock_draft_lease = () => new Error("gone");
    expect(await advanceRoom(ROOM_ID, { maxPicks: 1 })).toMatchObject({ outcome: "more" });
    db.handlers.try_acquire_mock_draft_lease = () => new Error("down");
    expect(await advanceRoom(ROOM_ID)).toMatchObject({ outcome: "failed" });
    setUp();
    db.tables.mock_draft_room_pools = [];
    expect(await advanceRoom(ROOM_ID)).toMatchObject({ outcome: "failed" });
    setUp();
    db.handlers.mock_draft_commit_pick = () => new Error("down");
    expect(await advanceRoom(ROOM_ID)).toMatchObject({ outcome: "failed" });
    expect(commits()).toHaveLength(1);
  });

  it.each([{ status: "paused" }, { status: "lobby" }, { closed_at: "x" }])("leaves a room alone: %j", async (room) => {
    setUp(room);
    expect(await advanceRoom(ROOM_ID)).toMatchObject({ outcome: "not_live" });
  });
});

describe("tickRoom", () => {
  it("counts per member and per room, then advances", async () => {
    expect(await tickRoom(callerFor(OWNER), CODE, { maxPicks: 1 })).toMatchObject({ ok: true, data: { picksMade: 1 } });
    expect(mocks.claim.mock.calls.map(([limit]) => limit.sharedKey)).toEqual([`user:${OWNER}`, `room:${ROOM_ID}`]);
    mocks.claim.mockResolvedValue(false);
    expect(await tickRoom(callerFor(OWNER), CODE)).toMatchObject({ code: "rate_limited" });
  });

  it("moves a drafters only room on after the caller's own change cost them their team", async () => {
    setUp({ watch: "seated" });
    expect(await tickRoom(callerFor(MEMBER), CODE, { maxPicks: 1 })).toMatchObject({ code: "drafters_only" });
    expect(await tickRoom(callerFor(MEMBER), CODE, { maxPicks: 1, ownChange: true })).toMatchObject({
      ok: true,
      data: { picksMade: 1 },
    });
  });
});
