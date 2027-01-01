import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSyntheticPool } from "../test-fixtures";
import { answer, callerFor, CODE, FakeDatabase, MEMBER, OWNER, ROOM_ID, roomDatabase, WATCHER } from "./test-client";

const mocks = vi.hoisted(() => ({ db: null as unknown as { client: unknown }, claim: vi.fn(), after: vi.fn() }));
vi.mock("next/server", () => ({ after: mocks.after }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.db.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: mocks.claim }));
vi.mock("@/lib/permissions/check", () => ({ hasPermissionForUser: async () => false }));
vi.mock("./room-projections", () => ({
  loadRoomProjections: async () => ({ board: null, throughWeek: 14, display: { min: 1, max: 99, sharpness: 1 } }),
}));

import { changePick, letComputerPick, makePick, pickForTeam, rollBackTo, undoLastPick } from "./picks";
import { forgetPool } from "./room-pool";

const pool = buildSyntheticPool();
const first = pool[0];
const owner = callerFor(OWNER);
const member = callerFor(MEMBER);
let db: FakeDatabase;

function setUp(room = {}) {
  db = roomDatabase(room);
  mocks.db = db;
  forgetPool(ROOM_ID);
  db.tables.mock_draft_room_pools = [
    { room_id: ROOM_ID, pool, projection_source: "test", adp_as_of: null, captured_at: "x" },
  ];
  db.tables.format_configs = [
    { slug: "dynasty-ppr-sflex", display_name: "Superflex", league_type: "dynasty", scoring_type: "ppr", is_active: false, is_superflex: true, te_premium_bonus: 0, display_order: 1 },
  ];
  db.handlers.mock_draft_commit_pick = () => answer("ok", { pick_no: 1 });
  db.handlers.mock_draft_change_pick = () => answer("ok");
  db.handlers.mock_draft_remove_picks = () => answer("ok");
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.claim.mockReset().mockResolvedValue(true);
  // As outside a request, where the work is done at once.
  mocks.after.mockReset().mockImplementation(() => {
    throw new Error("outside a request");
  });
  setUp();
});
afterEach(() => void vi.restoreAllMocks());

describe("makePick", () => {
  it("sends the browser's pick number, and the player from the pool", async () => {
    // The room is on pick 1. A double press still carries the number it was made for.
    const input = { pickNo: 7, entryId: first.entryId, name: "Forged", value: 1 };
    expect((await makePick(member, CODE, input)).ok).toBe(true);
    const [args] = db.callsTo("mock_draft_commit_pick");
    expect(args).toMatchObject({
      p_expected_pick_no: 7, p_made_by: "member", p_actor_id: MEMBER, p_actor_seat: 2, p_force: false,
    });
    expect(args.p_entry).toMatchObject({ name: first.kind === "player" ? first.name : "", entryId: first.entryId });
  });

  it("says a moved pick was already made, and names a taken player", async () => {
    db.handlers.mock_draft_commit_pick = () => answer("pick_moved");
    expect(await makePick(member, CODE, { pickNo: 1, entryId: first.entryId })).toMatchObject({
      code: "pick_moved",
      message: "That pick was already made. Check the draft and try again.",
    });
    db.handlers.mock_draft_commit_pick = () => answer("player_taken");
    expect(await makePick(member, CODE, { pickNo: 1, entryId: first.entryId })).toMatchObject({
      message: expect.stringMatching(/ was just taken\. Pick someone else\.$/),
    });
  });

  it.each([
    [{ pickNo: undefined, entryId: first.entryId }, "invalid_input"],
    [{ pickNo: 0, entryId: first.entryId }, "invalid_input"],
    [{ pickNo: 1, entryId: "nope" }, "invalid_input"],
    [{ pickNo: 1, entryId: "p:99999999-0000-4000-8000-000000000099" }, "entry_not_in_room"],
  ])("refuses %j", async (input, code) => {
    expect(await makePick(member, CODE, input)).toMatchObject({ code });
    expect(db.calls).toEqual([]);
  });

  it("refuses someone with no team, and a room that is not live", async () => {
    const input = { pickNo: 1, entryId: first.entryId };
    expect(await makePick(callerFor(WATCHER), CODE, input)).toMatchObject({ code: "not_your_seat" });
    setUp({ status: "paused" });
    expect(await makePick(member, CODE, input)).toMatchObject({ code: "room_paused" });
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  const lastPick = () => {
    Object.assign(db.tables.mock_draft_rooms[0], { status: "complete", current_pick_no: null });
    db.tables.mock_draft_picks = Array.from({ length: 200 }, (_, i) => ({
      room_id: ROOM_ID, pick_no: i + 1, round: Math.floor(i / 10) + 1, seat: (i % 10) + 1, seq: i + 1,
      picked_at: "x", made_by: "computer", changed: false, rookie_class_year: null, player_id: `p${i}`,
      player_name: "A", player_position: "RB", nfl_team: null, overall_rank: i + 1, value: 1,
    }));
    return answer("ok", { room_status: "complete", current_pick_no: null });
  };

  it("stores the results and deletes the pool after the last pick", async () => {
    db.handlers.mock_draft_commit_pick = lastPick;
    await makePick(member, CODE, { pickNo: 200, entryId: first.entryId });
    expect(db.tables.mock_draft_rooms[0].results).toMatchObject({ gradeVersion: 2 });
    expect(db.tables.mock_draft_room_pools).toEqual([]);
  });

  it("answers the last pick before the results are worked out", async () => {
    let later: (() => Promise<void>) | null = null;
    mocks.after.mockImplementation((task: () => Promise<void>) => void (later = task));
    db.handlers.mock_draft_commit_pick = lastPick;
    expect((await makePick(member, CODE, { pickNo: 200, entryId: first.entryId })).ok).toBe(true);
    expect(db.tables.mock_draft_room_pools).toHaveLength(1);
    await later!();
    expect(db.tables.mock_draft_room_pools).toEqual([]);
  });

  it("keeps the last pick and the pool when the results cannot be stored", async () => {
    db.handlers.mock_draft_commit_pick = lastPick;
    db.broken.add("mock_draft_rooms.update");
    expect((await makePick(member, CODE, { pickNo: 200, entryId: first.entryId })).ok).toBe(true);
    expect(db.tables.mock_draft_room_pools).toHaveLength(1);
  });

  it("fails when the pool is missing", async () => {
    db.tables.mock_draft_room_pools = [];
    expect(await makePick(member, CODE, { pickNo: 1, entryId: first.entryId })).toMatchObject({ code: "failed" });
  });
});

describe("the draft position and age kept with a pick", () => {
  const facts = { adp: 12.4, adpAsOf: "2026-12-28", age: 24.61 };
  const entry = (over: object) => pool.map((e, i) => (i === 0 ? { ...e, adp: 12.4, ageDecimal: 24.61, ...over } : e));
  const use = (entries: unknown[], adpAsOf: string | null = "2026-12-28") =>
    void Object.assign(db.tables.mock_draft_room_pools[0], { pool: entries, adp_as_of: adpAsOf });
  const sent = (name: string) => db.callsTo(name).map((args) => args.p_entry);

  it("goes with a member pick, an owner pick, a computer pick and a changed pick", async () => {
    use(pool.map((e) => ({ ...e, adp: 12.4, ageDecimal: 24.61 })));
    const input = { pickNo: 1, entryId: first.entryId, adp: 1, age: 1 };
    await makePick(member, CODE, input);
    await pickForTeam(owner, CODE, input);
    await letComputerPick(owner, CODE, input);
    await changePick(owner, CODE, input);
    expect(sent("mock_draft_commit_pick")).toMatchObject([facts, facts, facts]);
    expect(sent("mock_draft_change_pick")).toMatchObject([facts]);
  });

  it("is null, never zero, when the pool has none, and a date never stands alone", async () => {
    for (const none of [null, 0, undefined]) {
      setUp();
      use(entry({ adp: none, ageDecimal: none }));
      await makePick(member, CODE, { pickNo: 1, entryId: first.entryId });
      expect(sent("mock_draft_commit_pick")).toMatchObject([{ adp: null, adpAsOf: null, age: null }]);
    }
  });

  it("is kept with no date when the pool has none", async () => {
    use(entry({}), null);
    await makePick(member, CODE, { pickNo: 1, entryId: first.entryId });
    expect(sent("mock_draft_commit_pick")).toMatchObject([{ adp: 12.4, adpAsOf: null, age: 24.61 }]);
  });

  it("is never sent for a rookie pick", async () => {
    use([{ kind: "rookie_pick", entryId: "r:2027", classYear: 2027, round: 1, slot: 1, estimatedValue: 900 }]);
    await makePick(member, CODE, { pickNo: 1, entryId: "r:2027" });
    expect(sent("mock_draft_commit_pick")).toEqual([{ kind: "rookie_pick", entryId: "r:2027", classYear: 2027 }]);
  });
});

describe("the room owner", () => {
  it("picks for a team as the owner", async () => {
    expect(await pickForTeam(member, CODE, { pickNo: 1, entryId: first.entryId })).toMatchObject({ code: "not_owner" });
    await pickForTeam(owner, CODE, { pickNo: 1, entryId: first.entryId });
    expect(db.callsTo("mock_draft_commit_pick")).toMatchObject([{ p_made_by: "owner", p_actor_id: OWNER }]);
  });

  it("has the computer pick, forced and with the owner as actor", async () => {
    expect(await letComputerPick(member, CODE, { pickNo: 1 })).toMatchObject({ code: "not_owner" });
    expect(await letComputerPick(owner, CODE, { pickNo: 2 })).toMatchObject({ code: "pick_moved" });
    expect((await letComputerPick(owner, CODE, { pickNo: 1 })).ok).toBe(true);
    expect(db.callsTo("mock_draft_commit_pick")).toMatchObject([
      { p_expected_pick_no: 1, p_made_by: "computer", p_actor_id: OWNER, p_force: true },
    ]);
  });

  it("says so when the computer has nobody to pick", async () => {
    db.tables.mock_draft_room_pools[0].pool = [];
    expect(await letComputerPick(owner, CODE, { pickNo: 1 })).toMatchObject({ code: "no_choice" });
  });

  it("changes, undoes and rolls back by pick number", async () => {
    await changePick(owner, CODE, { pickNo: 3, entryId: first.entryId });
    await undoLastPick(owner, CODE, 9);
    await rollBackTo(owner, CODE, 4);
    expect(db.calls.map(({ args }) => [args.p_action, args.p_pick_no])).toEqual([[undefined, 3], ["undo", 9], ["rewind", 4]]);
    expect(await undoLastPick(owner, CODE, undefined)).toMatchObject({ code: "invalid_input" });
    db.handlers.mock_draft_remove_picks = () => answer("pick_moved");
    expect(await undoLastPick(owner, CODE, 9)).toMatchObject({
      message: "Another pick is the last one now. Check the draft and try again.",
    });
    setUp({ status: "complete" });
    expect(await undoLastPick(owner, CODE, 9)).toMatchObject({ code: "room_complete" });
  });
});
