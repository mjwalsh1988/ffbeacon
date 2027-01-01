import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CPU_WEIGHTS } from "../cpu-weights";
import { buildSyntheticPool, simulateDraft, syntheticFormat } from "../test-fixtures";
import type { LineupSlots } from "../types";
import { callerFor, CODE, type FakeDatabase, MEMBER, ROOM_ID, roomDatabase, WATCHER } from "./test-client";

const mocks = vi.hoisted(() => ({
  db: null as unknown as { client: unknown },
  claim: vi.fn(),
  projections: vi.fn(),
  grading: vi.fn(),
}));
vi.mock("@/lib/on-the-clock/settings", async (original) => ({
  ...(await original<object>()),
  readOnTheClockSettings: mocks.grading,
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.db.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: mocks.claim }));
vi.mock("@/lib/permissions/check", () => ({ hasPermissionForUser: async () => false }));
vi.mock("./room-projections", () => ({ loadRoomProjections: mocks.projections }));

import { DEFAULT_ON_THE_CLOCK_SETTINGS } from "@/lib/on-the-clock/default-settings";
import { finishRoom } from "./finish-room";
import { readRoomResults } from "./read-results";
import { bustMemo } from "@/lib/memo-ttl";
import { forgetPool } from "./room-pool";

const lineup: LineupSlots = { QB: 1, RB: 2, WR: 3, TE: 1, FLEX: 1, SUPER_FLEX: 1, K: 0, DEF: 0 };
const pool = buildSyntheticPool({ teams: 10 }).map((entry) =>
  entry.kind === "player" ? { ...entry, adp: entry.overallRank } : entry,
);
const picks = simulateDraft({
  roomId: ROOM_ID, pool, format: syntheticFormat(true), lineup, teams: 10, weights: DEFAULT_CPU_WEIGHTS,
}).map((pick) => ({
  room_id: ROOM_ID, pick_no: pick.pickNo, round: pick.round, seat: pick.seat, seq: pick.seq, picked_at: pick.pickedAt,
  created_at: pick.pickedAt, made_by: "computer", changed: false, rookie_class_year: null,
  ...(pick.kind === "player"
    ? {
        player_id: pick.playerId, player_name: pick.name, player_position: pick.position, nfl_team: null,
        overall_rank: pick.overallRank, value: pick.value,
      }
    : {}),
}));
let db: FakeDatabase;
const room = () => db.tables.mock_draft_rooms[0];
const pools = () => db.tables.mock_draft_room_pools;

function setUp(extra = {}) {
  db = roomDatabase({ status: "complete", current_pick_no: null, completed_at: "2026-12-31T01:00:00Z", results: null, ...extra });
  mocks.db = db;
  forgetPool(ROOM_ID);
  db.tables.mock_draft_picks = structuredClone(picks);
  db.tables.mock_draft_room_pools = [
    { room_id: ROOM_ID, pool, projection_source: "test", adp_as_of: null, captured_at: "x" },
  ];
  db.tables.format_configs = [
    { slug: "dynasty-ppr-sflex", display_name: "Superflex", league_type: "dynasty", scoring_type: "ppr", is_active: true, is_superflex: true, te_premium_bonus: 0, display_order: 1 },
  ];
}

const none = { board: null, throughWeek: 14, display: { min: 1, max: 99, sharpness: 1 }, projectionWindow: null };
/** Projections for every player in the pool, so lineups are ranked. */
const some = {
  ...none,
  projectionWindow: { season: 2027, fromWeek: 1, throughWeek: 14 },
  board: {
    version: "t", scoringSignature: "", season: 2027, fromWeek: 1, weeks: [1], scoringBase: "pts_ppr",
    projectionSource: "test",
    players: Object.fromEntries(
      pool.flatMap((entry) =>
        entry.kind === "player"
          ? [[entry.playerId, {
              playerId: entry.playerId, position: entry.position, seasonPoints: 10, pointsPerWeek: 10,
              weeks: [{ week: 1, points: 10, sigma: 1, opponent: null, oppMult: 1 }], beatRate: 0.5, reliability: 1,
              availability: null, shownAvailability: null, weeksRuledOut: 0, ratioStdev: null, weeksPlayed: 10,
            }]]
          : [],
      ),
    ),
  },
};
const grading = (enabled: boolean) => ({
  ok: true,
  settings: { ...DEFAULT_ON_THE_CLOCK_SETTINGS, grades: { ...DEFAULT_ON_THE_CLOCK_SETTINGS.grades, enabled } },
});

beforeEach(() => {
  mocks.grading.mockReset().mockResolvedValue(grading(true));
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.claim.mockReset().mockResolvedValue(true);
  mocks.projections.mockReset().mockResolvedValue(none);
  setUp();
});
afterEach(() => void vi.restoreAllMocks());

describe("finishRoom", () => {
  it("stores the grades, then deletes the pool", async () => {
    const results = await finishRoom(db.client, ROOM_ID);
    expect(results?.grades).toHaveLength(10);
    expect(room().results).toEqual(results);
    expect(pools()).toEqual([]);
  });

  it("does not compute again once they are stored", async () => {
    const first = await finishRoom(db.client, ROOM_ID);
    expect(await finishRoom(db.client, ROOM_ID)).toEqual(first);
    expect(mocks.projections).toHaveBeenCalledTimes(1);
  });

  it("keeps the first stored result when two calls overlap", async () => {
    mocks.projections.mockResolvedValueOnce(some).mockResolvedValueOnce(none);
    const [a, b] = await Promise.all([finishRoom(db.client, ROOM_ID), finishRoom(db.client, ROOM_ID)]);
    expect(mocks.projections).toHaveBeenCalledTimes(2);
    expect(a).toEqual(b);
    expect(room().results).toEqual(a);
  });

  it("gives a caller that finds the pool already gone the other caller's result", async () => {
    const theirs = await finishRoom(db.client, ROOM_ID);
    setUp();
    const client = db.client;
    const from = client.from.bind(client);
    client.from = ((table: "mock_draft_room_pools") => {
      // The other call stores and deletes between this one's first read and its pool read.
      if (table === "mock_draft_room_pools") Object.assign(room(), { results: theirs });
      if (table === "mock_draft_room_pools") db.tables.mock_draft_room_pools = [];
      return from(table);
    }) as typeof client.from;
    expect(await finishRoom(client, ROOM_ID)).toEqual(theirs);
    expect(mocks.projections).toHaveBeenCalledTimes(1);
  });

  it("stores nothing and says so when the pool is gone", async () => {
    db.tables.mock_draft_room_pools = [];
    expect(await finishRoom(db.client, ROOM_ID)).toBeNull();
    expect(room().results).toBeNull();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining("no results and no player pool"), ROOM_ID);
  });

  it("asks for the pool's projection source as of the last pick", async () => {
    await finishRoom(db.client, ROOM_ID);
    expect(mocks.projections.mock.calls[0][2]).toEqual({ source: "test", finishedAt: "2026-12-31T01:00:00Z" });
  });

  it("stores what the results were built from", async () => {
    mocks.projections.mockResolvedValue(some);
    expect(await finishRoom(db.client, ROOM_ID)).toMatchObject({
      resultsVersion: 3,
      valueSourceName: "FF Beacon",
      formatSlug: "dynasty-ppr-sflex",
      formatName: "Superflex",
      poolProjectionSource: "test",
      poolCapturedAt: "x",
      projectionWindow: { season: 2027, fromWeek: 1, throughWeek: 14 },
    });
  });

  it("reads each stored letter off the current scale, and leaves what is stored alone", async () => {
    const first = await finishRoom(db.client, ROOM_ID);
    const old = first?.grades?.map((grade) => ({ ...grade, letter: "F", review: "F, somewhere in the room." }));
    room().results = { ...first, gradeVersion: 1, grades: old };
    const read = await finishRoom(db.client, ROOM_ID);
    expect(read?.grades?.map((grade) => grade.letter)).toEqual(first?.grades?.map((grade) => grade.letter));
    // The review is worded again from the stored scores.
    expect(read?.grades?.map((grade) => grade.review)).toEqual(first?.grades?.map((grade) => grade.review));
    expect(room().results).toMatchObject({ gradeVersion: 1, grades: old });
  });

  it("warns when a room had neither draft position data nor projections", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await finishRoom(db.client, ROOM_ID);
    expect(warn).not.toHaveBeenCalled();
    setUp();
    db.tables.mock_draft_room_pools[0].pool = pool.map((entry) =>
      entry.kind === "player" ? { ...entry, adp: null } : entry,
    );
    await finishRoom(db.client, ROOM_ID);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("no draft position data"), ROOM_ID);
  });

  it("stores the awards and steals while the pool still exists", async () => {
    mocks.projections.mockResolvedValue(some);
    const results = await finishRoom(db.client, ROOM_ID);
    expect(results?.awards?.length).toBeGreaterThan(0);
    expect(results?.steals).toEqual(expect.any(Array));
    expect(pools()).toEqual([]);
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({
      data: { awards: results?.awards, steals: results?.steals },
    });
  });

  it("works the steals of an older version out again by the one rule, and never shows the stored ones", async () => {
    const now = (await finishRoom(db.client, ROOM_ID))!;
    const wrong = [{ seat: 1, pickNo: 1, playerId: "x", playerName: "Everyone", position: "RB", surplus: 4000 }];
    const award = { id: "steal-of-draft", seat: 9, title: "The Steal of the Draft", category: "Best Single Pick", metric: "+4,000 over the market price of pick 1" };
    room().results = { ...now, resultsVersion: 2, steals: wrong, awards: [award] };
    const read = (await finishRoom(db.client, ROOM_ID))!;
    // This pool's ADP is its rank, so both ways find the same picks.
    expect(read.steals.map((steal) => steal.pickNo)).toEqual(now.steals.map((steal) => steal.pickNo));
    expect(read.steals.length).toBeGreaterThan(0);
    expect(read.awards).toEqual([expect.objectContaining({ id: "steal-of-draft", seat: read.steals[0].seat })]);
    expect(JSON.stringify(read)).not.toContain("market price of pick");
    expect(room().results).toMatchObject({ resultsVersion: 2, steals: wrong });
    db.broken.add("mock_draft_picks");
    expect(await finishRoom(db.client, ROOM_ID)).toBeNull();
  });

  it("gives an older room's Best Drafter to its top grade, and refuses to guess from half its picks", async () => {
    const now = (await finishRoom(db.client, ROOM_ID))!;
    const wrong = now.grades!.find((grade) => grade.rank === 7)!.rosterId;
    const award = { id: "best-drafter", seat: wrong, title: "The North Star Award", category: "Best Drafter", metric: "+30,791 value over market across 20 picks" };
    room().results = { ...now, resultsVersion: 2, steals: [], awards: [award] };
    const read = (await finishRoom(db.client, ROOM_ID))!;
    expect(read.awards).toEqual([expect.objectContaining({ id: "best-drafter", seat: now.grades!.find((grade) => grade.rank === 1)!.rosterId })]);
    db.tables.mock_draft_picks.pop();
    expect(await finishRoom(db.client, ROOM_ID)).toBeNull();
    expect(console.error).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ message: "mock draft has 199 of 200 picks" }));
  });

  it("names every team of a tie in a room stored before ties were named, and changes nothing stored", async () => {
    const now = (await finishRoom(db.client, ROOM_ID))!;
    const top = Math.max(...now.grades!.map((grade) => grade.score));
    const first = now.grades!.find((grade) => grade.rank === 1)!.rosterId;
    const second = now.grades!.find((grade) => grade.rank === 2)!.rosterId;
    const grades = now.grades!.map((grade) => (grade.rosterId === second ? { ...grade, score: top } : grade));
    const award = { id: "best-drafter", seat: first, title: "The North Star Award", category: "Best Drafter", metric: "Highest grade in the room" };
    room().results = { ...now, grades, awards: [award] };
    db.broken.add("mock_draft_picks");
    const read = (await finishRoom(db.client, ROOM_ID))!;
    expect(read.resultsVersion).toBe(3);
    expect(read.awards!.map((one) => [one.id, one.seat]).sort()).toEqual(
      [["best-drafter", first], ["best-drafter", second]].sort(),
    );
    expect(read.awards!.every((one) => one.metric?.startsWith("Tied for the highest grade"))).toBe(true);
    expect(read.steals).toEqual(now.steals);
    expect(room().results).toMatchObject({ awards: [award] });
    // An award that was switched off stays off.
    room().results = { ...now, grades, awards: [] };
    expect((await finishRoom(db.client, ROOM_ID))!.awards).toEqual([]);
  });

  it("reads version 1, which had no awards, as awards not known", async () => {
    const { awards: _awards, steals: _steals, ...old } = (await finishRoom(db.client, ROOM_ID))!;
    room().results = { ...old, resultsVersion: 1 };
    expect(await finishRoom(db.client, ROOM_ID)).toMatchObject({ resultsVersion: 1, awards: null, steals: expect.any(Array) });
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({
      data: { awards: null, steals: expect.any(Array), gradesFailed: false, grades: { length: 10 } },
    });
  });

  it("does not read stored results of a shape it does not know", async () => {
    setUp({ results: { resultsVersion: 99, grades: [] } });
    expect(await finishRoom(db.client, ROOM_ID)).toBeNull();
    expect(pools()).toHaveLength(1);
  });

  it.each([
    ["a pick is missing", () => void db.tables.mock_draft_picks.pop()],
    ["the pool is empty", () => void (db.tables.mock_draft_room_pools[0].pool = [])],
  ])("stores nothing when %s", async (_label, damage) => {
    damage();
    expect(await finishRoom(db.client, ROOM_ID)).toBeNull();
    expect(room().results).toBeNull();
    expect(pools()).toHaveLength(1);
  });

  it.each([
    ["the write", () => db.broken.add("mock_draft_rooms.update")],
    ["the projections read", () => mocks.projections.mockRejectedValue(new Error("boom"))],
    ["the picks read", () => db.broken.add("mock_draft_picks")],
    ["the pool read", () => db.broken.add("mock_draft_room_pools.select")],
    ["the value source read", () => db.broken.add("source_registry")],
  ])("keeps the pool when %s fails, and the next call stores them", async (_label, fail) => {
    fail();
    expect(await finishRoom(db.client, ROOM_ID)).toBeNull();
    expect(room().results).toBeNull();
    expect(pools()).toHaveLength(1);
    db.broken.clear();
    mocks.projections.mockResolvedValue(none);
    expect((await finishRoom(db.client, ROOM_ID))?.grades).toHaveLength(10);
    expect(pools()).toEqual([]);
  });

  it("does nothing to a room that is still going", async () => {
    setUp({ status: "live", current_pick_no: 5 });
    expect(await finishRoom(db.client, ROOM_ID)).toBeNull();
    expect(pools()).toHaveLength(1);
  });
});

describe("readRoomResults", () => {
  it("gives the stored grades without the pool, and no account id", async () => {
    await finishRoom(db.client, ROOM_ID);
    const read = await readRoomResults(callerFor(MEMBER), CODE);
    expect(read).toMatchObject({ ok: true, data: { finished: true, mySeat: 2, gradesFailed: false, lineups: null } });
    expect(read.ok && read.data.finished && read.data.picks.length).toBe(200);
    expect(JSON.stringify(read)).not.toContain(MEMBER);
    expect(mocks.projections).toHaveBeenCalledTimes(1);
  });

  it("stores them on the first open when the draft could not", async () => {
    expect(await readRoomResults(callerFor(WATCHER), CODE)).toMatchObject({
      data: { mySeat: null, gradesFailed: false, grades: { length: 10 } },
    });
    expect(room().results).not.toBeNull();
  });

  it("says the grades failed and still gives the picks", async () => {
    db.broken.add("mock_draft_rooms.update");
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({
      ok: true,
      data: { gradesFailed: true, grades: null, lineups: null, picks: { length: 200 } },
    });
  });

  it("says a draft is still going, and keeps a drafters only room closed to others", async () => {
    setUp({ status: "live", current_pick_no: 5 });
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toEqual({
      ok: true,
      data: { finished: false, code: CODE, roomName: "Test room" },
    });
    setUp({ watch: "seated" });
    expect(await readRoomResults(callerFor(WATCHER), CODE)).toMatchObject({ code: "drafters_only" });
  });

  it("gives the value source name the results were built with", async () => {
    await finishRoom(db.client, ROOM_ID);
    db.tables.source_registry[0].display_name = "Renamed";
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({
      data: { valueSourceName: "FF Beacon", gradesOff: false },
    });
  });

  it("keeps the format name the results were built with, also once the format is gone", async () => {
    await finishRoom(db.client, ROOM_ID);
    db.tables.format_configs[0].display_name = "Renamed";
    bustMemo("mock-draft");
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({ data: { formatName: "Superflex" } });
    db.tables.format_configs = [];
    bustMemo("mock-draft");
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({
      ok: true,
      data: { formatName: "Superflex", gradesFailed: false },
    });
  });

  it("fails when neither the results nor the format can give a name", async () => {
    db.tables.format_configs = [];
    bustMemo("mock-draft");
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({ ok: false, code: "failed" });
  });

  it("hides grades while grading is switched off, and keeps them for later", async () => {
    mocks.grading.mockResolvedValue(grading(false));
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({
      data: { grades: null, gradesOff: true, gradesFailed: false, awards: expect.any(Array) },
    });
    // That award says the grade.
    expect(JSON.stringify(room().results)).toContain("best-drafter");
    expect(JSON.stringify(await readRoomResults(callerFor(MEMBER), CODE))).not.toContain("best-drafter");
    mocks.grading.mockResolvedValue(grading(true));
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({
      data: { grades: { length: 10 }, gradesOff: false },
    });
  });

  it("says grades failed when the switch cannot be read", async () => {
    await finishRoom(db.client, ROOM_ID);
    mocks.grading.mockResolvedValue({ ok: false });
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({
      data: { grades: null, gradesOff: false, gradesFailed: true },
    });
  });

  it("claims a slot before any work", async () => {
    mocks.claim.mockResolvedValue(false);
    expect(await readRoomResults(callerFor(MEMBER), CODE)).toMatchObject({ code: "rate_limited" });
    expect(pools()).toHaveLength(1);
  });
});
