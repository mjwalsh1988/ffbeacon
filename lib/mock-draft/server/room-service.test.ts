import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildSyntheticPool } from "../test-fixtures";
import type { InjuryInfo } from "../types";
import {
  answer, callerFor, CODE, FakeDatabase, MEMBER, OWNER, personIn, ROOM_ID, roomDatabase, roomRow, viewRow, WATCHER,
} from "./test-client";

const mocks = vi.hoisted(() => ({
  db: null as unknown as { client: unknown },
  claim: vi.fn(),
  permission: vi.fn(),
  access: vi.fn(),
  board: vi.fn(),
  injuries: vi.fn(),
  buildPool: vi.fn(),
  shortHeal: false,
  lateSeasonWeek: 0,
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => mocks.db.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: mocks.claim }));
vi.mock("@/lib/permissions/check", () => ({
  hasPermissionForUser: mocks.permission,
  resolveMemberBadge: async () => ({ style: "tag_violet", label: "Staff" }),
}));
vi.mock("@/lib/membership/access", () => ({ readFeatureAccessForUser: mocks.access }));
vi.mock("@/lib/ranking-boards/load-board", () => ({ loadBoardWithPlayers: mocks.board }));
vi.mock("@/lib/injury-history/read", () => ({ readPlayerInjuries: mocks.injuries }));
vi.mock("../pool-loader", () => ({
  resolvePoolProjectionSource: async () => "test-source",
  readShortInjuriesHeal: async (_db: unknown, _now: Date, lateSeasonWeek: number) => {
    mocks.lateSeasonWeek = lateSeasonWeek;
    return mocks.shortHeal;
  },
  createPoolLoaders: () => ({
    loadFormatRows: async () =>
      ["dynasty-ppr-sflex", "dynasty-ppr-std"].map((slug, i) => ({
        slug, displayName: slug, leagueType: "dynasty", scoringType: "ppr", isActive: true,
        isSuperflex: i === 0, tePremiumBonus: 0, displayOrder: i,
      })),
    loadSupportedFormatSlugs: async () => null,
    loadPlayers: mocks.buildPool,
    loadRookiePicks: async () => [],
  }),
}));

import { CPU_MODES } from "../cpu-modes";
import { createRoom, editLobby } from "./create-room";
import { leaveAllRooms } from "./leave-rooms";
import { heartbeat, setOrder, setQueue, setViewSettings } from "./member-view";
import { readRoom, readRoomPool } from "./read-room";
import { closeRoom, closeUnattended, handOverRoom, pauseRoom, pauseUnattended } from "./room-controls";
import { openSeat, orderSeats, renameSeat, setAutopick, setSeatPlan, takeSeat } from "./seats";
import { refuse } from "./results";
import { forgetPool } from "./room-pool";
import { startRoom } from "./start-room";

let db: FakeDatabase;
const setUp = (next: FakeDatabase) => {
  db = next;
  mocks.db = next;
  return next;
};
const owner = callerFor(OWNER);
const member = callerFor(MEMBER);
const watcher = callerFor(WATCHER);

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.claim.mockReset().mockResolvedValue(true);
  mocks.permission.mockReset().mockResolvedValue(false);
  mocks.access.mockReset().mockResolvedValue("no");
  mocks.board.mockReset();
  mocks.injuries.mockReset().mockResolvedValue(new Map());
  mocks.buildPool.mockReset().mockResolvedValue({
    players: buildSyntheticPool().filter((entry) => entry.kind === "player"),
    adpAsOf: "2026-12-30",
  });
  setUp(roomDatabase());
});
afterEach(() => void vi.restoreAllMocks());

const claimed = () => mocks.claim.mock.calls.map(([limit]) => limit.bucket);

/** mock_draft_create_room as 0485 has it: the room and its teams together, or neither. */
function createInDatabase(args: Record<string, unknown>): unknown {
  const rooms = (db.tables.mock_draft_rooms ??= []);
  const open = rooms.filter((r) => r.owner_id === args.p_owner_id && !r.closed_at && r.status !== "complete");
  if (open.length >= (args.p_max_open as number)) return "too_many_rooms";
  if (rooms.some((r) => r.share_code === args.p_share_code)) return "code_taken";
  const settings = args.p_settings as Record<string, unknown>;
  const ids = { owner_id: args.p_owner_id, created_by: args.p_owner_id };
  rooms.push({ ...ids, share_code: args.p_share_code, name: settings.roomName, teams: settings.teams, status: "lobby", closed_at: null });
  db.tables.mock_draft_seats = (args.p_cpu_plans as string[]).map((cpu_plan, i) => ({ seat: i + 1, cpu_plan }));
  return "ok";
}

describe("createRoom", () => {
  beforeEach(() => {
    setUp(new FakeDatabase());
    db.handlers.mock_draft_create_room = createInDatabase;
  });

  it("writes the room and one computer seat per team", async () => {
    const result = await createRoom(owner, { teams: 10 });
    expect(result).toEqual({ ok: true, data: { code: expect.stringMatching(/^[0-9a-z]{10}$/) } });
    expect(db.tables.mock_draft_rooms[0]).toMatchObject({ owner_id: OWNER, created_by: OWNER, teams: 10 });
    expect(db.tables.mock_draft_rooms[0].name).toBe("Olive's mock draft");
    expect(db.tables.mock_draft_seats.map((s) => s.seat)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("gives each team the mode carried from a finished draft, and random for one it does not offer", async () => {
    const cpuPlans = ["win_now", "retired_mode", "mix", "rebuild", 7];
    expect((await createRoom(owner, { teams: 10, cpuPlans })).ok).toBe(true);
    expect(db.tables.mock_draft_seats.map((s) => s.cpu_plan)).toEqual([
      "win_now", "mix", "mix", "rebuild", ...Array(6).fill("mix"),
    ]);
  });

  it("makes every team random with no modes, or with something else in their place", async () => {
    await createRoom(owner, { teams: 10, cpuPlans: "win_now" });
    expect(db.tables.mock_draft_seats.map((s) => s.cpu_plan)).toEqual(Array(10).fill("mix"));
  });

  it("sends the room and its teams in one call, and writes no table itself", async () => {
    db.broken.add("mock_draft_rooms.insert").add("mock_draft_seats.insert").add("mock_draft_rooms.delete");
    const result = await createRoom(owner, { teams: 12, pickTimerSeconds: null });
    const calls = db.callsTo("mock_draft_create_room");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ p_owner_id: OWNER, p_max_open: 3, p_cpu_plans: Array(12).fill("mix") });
    expect(result).toEqual({ ok: true, data: { code: calls[0].p_share_code } });
    // The keys the function reads.
    expect(Object.keys(calls[0].p_settings as object).sort()).toEqual([
      "chat", "cpuAutopick", "cpuPickSpeedSeconds", "draftKind", "draftOrder", "formatSlug", "lineup",
      "pickTimerSeconds", "rookieClassYear", "rookiePicks", "rookieRounds", "roomName", "rounds", "seatOrder",
      "teams", "watch",
    ]);
  });

  it("never takes the owner from the input", async () => {
    await createRoom(owner, { owner_id: MEMBER, ownerId: MEMBER });
    expect(db.tables.mock_draft_rooms[0].owner_id).toBe(OWNER);
  });

  it("refuses when the feature is off", async () => {
    const off = callerFor(OWNER);
    off.settings.feature.enabled = false;
    expect(await createRoom(off, {})).toMatchObject({ code: "feature_off" });
  });

  it("checks settings before it uses a create slot", async () => {
    expect(await createRoom(owner, { teams: 11 })).toMatchObject({
      code: "invalid_input",
      errors: [{ field: "teams" }],
    });
    expect(await createRoom(owner, { draftKind: "nope" })).toMatchObject({ code: "invalid_input" });
    expect(await createRoom(owner, null)).toMatchObject({ code: "invalid_input" });
    expect(claimed()).toEqual(["mock-draft-action", "mock-draft-action", "mock-draft-action"]);
  });

  it("refuses a blocked room name, and any typed name when the list cannot be read", async () => {
    const strict = callerFor(OWNER);
    strict.settings.blockedWords = ["darn"];
    expect(await createRoom(strict, { roomName: "The DARN room" })).toMatchObject({ code: "invalid_input" });
    strict.settings.blockedWordsUnreadable = true;
    expect(await createRoom(strict, { roomName: "Fine room" })).toMatchObject({ code: "failed" });
  });

  it("stops at the open room limit and lists the rooms", async () => {
    const mine = (id: string, extra = {}) => roomRow({ id, share_code: id.padEnd(10, "0"), ...extra });
    db.tables.mock_draft_rooms = [
      mine("a"), mine("b", { status: "paused" }),
      mine("c", { status: "complete" }), mine("d", { closed_at: "x" }), mine("e", { owner_id: MEMBER }),
    ];
    expect((await createRoom(owner, {})).ok).toBe(true);
    const result = await createRoom(owner, {});
    expect(result).toMatchObject({
      code: "too_many_rooms",
      message: "You already have 3 open rooms. Close one to start another.",
    });
    expect(result.ok ? [] : result.openRooms).toHaveLength(3);
  });

  it("counts a refused form, and reads nothing once the limit is spent", async () => {
    expect(await createRoom(owner, { teams: 11 })).toMatchObject({ code: "invalid_input" });
    expect(claimed()).toEqual(["mock-draft-action"]);
    mocks.claim.mockResolvedValue(false);
    db.broken.add("auth").add("user_preferences");
    expect(await createRoom(owner, { teams: 11 })).toMatchObject({ code: "rate_limited" });
  });

  it("says too quickly for a full limit and failed for a broken one", async () => {
    mocks.claim.mockResolvedValue(false);
    expect(await createRoom(owner, {})).toMatchObject({ code: "rate_limited" });
    mocks.claim.mockImplementation(async ({ onFailure }) => (onFailure(), false));
    expect(await createRoom(owner, {})).toMatchObject({ code: "failed" });
    expect(db.tables.mock_draft_rooms ?? []).toHaveLength(0);
  });

  describe("the two create limits", () => {
    const NOW = Date.parse("2027-01-01T15:00:00Z");
    const spent = (bucket: string) => mocks.claim.mockImplementation(async (limit) => limit.bucket !== bucket);
    const hit = (userId: string, minutesAgo: number) => ({
      bucket: "mock-draft-create",
      key: `user:${userId}`,
      window_started_at: new Date(NOW - minutesAgo * 60_000).toISOString(),
    });
    beforeEach(() => void vi.spyOn(Date, "now").mockReturnValue(NOW));

    it("keeps the few seconds limit as too quickly", async () => {
      spent("mock-draft-create-burst");
      expect(await createRoom(owner, {})).toMatchObject({
        code: "rate_limited",
        message: "You are doing that too quickly. Wait a few seconds and try again.",
      });
    });

    it("says in how many minutes the hourly limit ends, from the member's own count", async () => {
      spent("mock-draft-create");
      db.tables.rate_limit_hits = [hit(MEMBER, 5), hit(OWNER, 47.5)];
      expect(await createRoom(owner, {})).toMatchObject({
        code: "create_limit",
        message: "You have reached the hourly limit on new rooms. You can create a room again in about 13 minutes.",
      });
      expect(db.tables.mock_draft_rooms ?? []).toHaveLength(0);
    });

    it("says one minute at the very end of the hour", async () => {
      spent("mock-draft-create");
      db.tables.rate_limit_hits = [hit(OWNER, 60)];
      expect(await createRoom(owner, {})).toMatchObject({ message: expect.stringMatching(/in about 1 minute\.$/) });
    });

    it("says within an hour when the count cannot be read", async () => {
      spent("mock-draft-create");
      db.broken.add("rate_limit_hits");
      expect(await createRoom(owner, {})).toMatchObject({
        code: "create_limit",
        message: "You have reached the hourly limit on new rooms. You can create a room again within an hour.",
      });
    });
  });

  it("fails when the open rooms cannot be listed after the limit", async () => {
    db.handlers.mock_draft_create_room = () => "too_many_rooms";
    db.broken.add("mock_draft_rooms.select");
    expect(await createRoom(owner, {})).toMatchObject({
      code: "failed",
      message: "The room was not created. Your choices are still here. Try again.",
    });
  });

  it("tries another code when one is taken, and gives up on any other error", async () => {
    const answers: unknown[] = ["code_taken", "code_taken"];
    db.handlers.mock_draft_create_room = (args) => answers.shift() ?? createInDatabase(args);
    const result = await createRoom(owner, {});
    const codes = db.callsTo("mock_draft_create_room").map((args) => args.p_share_code);
    expect(new Set(codes).size).toBe(3);
    expect(result).toEqual({ ok: true, data: { code: codes[2] } });

    db.calls = [];
    db.handlers.mock_draft_create_room = () => "code_taken";
    expect(await createRoom(owner, {})).toMatchObject({ code: "failed" });
    expect(db.calls).toHaveLength(3);
  });

  it.each([
    ["an error", Object.assign(new Error("check"), { code: "23514" })],
    ["an answer it does not know", "something_else"],
    ["no answer", null],
  ])("says the room was not created after %s, and does not send it again", async (_label, given) => {
    db.handlers.mock_draft_create_room = () => given;
    expect(await createRoom(owner, {})).toMatchObject({
      code: "failed",
      message: "The room was not created. Your choices are still here. Try again.",
    });
    expect(db.calls).toHaveLength(1);
  });
});

describe("editLobby", () => {
  it("sends every setting, keeping what was not sent", async () => {
    setUp(roomDatabase({ status: "lobby", current_pick_no: null }));
    db.handlers.mock_draft_edit_lobby = () => answer("ok", { room_status: "lobby" });
    expect((await editLobby(owner, CODE, { teams: 12, draftKind: "other" })).ok).toBe(true);
    const [args] = db.callsTo("mock_draft_edit_lobby");
    expect(args).toMatchObject({ p_room_id: ROOM_ID, p_actor_id: OWNER, p_actor_name: "Olive" });
    expect(Object.keys(args.p_settings as object).sort()).toEqual([
      "chat", "cpuAutopick", "cpuPickSpeedSeconds", "draftOrder", "formatSlug", "lineup", "pickTimerSeconds",
      "rookieClassYear", "rookiePicks", "rookieRounds", "roomName", "rounds", "seatOrder", "teams", "watch",
    ]);
    expect(args.p_settings).toMatchObject({ teams: 12, roomName: "Test room", rookieClassYear: null });
  });

  it("claims before it checks the form", async () => {
    setUp(roomDatabase({ status: "lobby" }));
    mocks.claim.mockResolvedValue(false);
    db.broken.add("auth").add("user_preferences");
    expect(await editLobby(owner, CODE, { teams: 13 })).toMatchObject({ code: "rate_limited" });
  });

  it("is for the owner, in the lobby, with allowed values", async () => {
    setUp(roomDatabase({ status: "lobby" }));
    expect(await editLobby(member, CODE, { teams: 12 })).toMatchObject({ code: "not_owner" });
    expect(await editLobby(owner, CODE, { teams: 13 })).toMatchObject({ code: "invalid_input" });
    setUp(roomDatabase());
    expect(await editLobby(owner, CODE, { teams: 12 })).toMatchObject({ code: "room_live" });
    expect(db.calls).toEqual([]);
  });
});

describe("readRoom", () => {
  const secrets = { queue: ["p:99999999-0000-4000-8000-000000000099"], imported_label: "Secret board" };

  it("never holds an account id or another member's view", async () => {
    setUp(roomDatabase());
    db.tables.mock_draft_member_views = [
      viewRow({ member_id: OWNER, member_key: "owner-key", ...secrets, imported_player_ids: ["secret-player"], imported_at: "x" }),
      viewRow({ member_id: MEMBER, member_key: "my-key", queue: ["r:2027"] }),
    ];
    db.tables.mock_draft_messages = [
      { id: "m1", room_id: ROOM_ID, is_system: false, sender_id: OWNER, sender_seat: 1, sender_name: "Olive", badge_style: null, badge_label: null, body: "hi", created_at: "1", removed_at: null },
      { id: "m2", room_id: ROOM_ID, is_system: false, sender_id: MEMBER, sender_seat: 2, sender_name: "Max", badge_style: null, badge_label: null, body: "yo", created_at: "2", removed_at: null },
      { id: "m3", room_id: ROOM_ID, is_system: false, sender_id: OWNER, sender_seat: 1, sender_name: "Olive", badge_style: null, badge_label: null, body: "removed words", created_at: "3", removed_at: "4" },
    ];
    const result = await readRoom(member, CODE);
    if (!result.ok) throw new Error(result.code);
    const text = JSON.stringify(result.data);
    for (const secret of [OWNER, MEMBER, "owner-key", "Secret board", "secret-player", secrets.queue[0], "removed words", "member_id", "sender_id"]) {
      expect(text).not.toContain(secret);
    }
    expect(result.data.me).toMatchObject({ seat: 2, isOwner: false, canManage: false, view: { memberKey: "my-key", queue: ["r:2027"] } });
    expect(result.data.room).toMatchObject({ ownerName: "Olive", ownerSeat: 1, lastPickNo: null, version: 5 });
    expect(result.data.chat.map((line) => [line.text, line.own])).toEqual([["hi", false], ["yo", true]]);
  });

  it("makes a view on the first visit, but not in a finished room", async () => {
    expect((await readRoom(watcher, CODE)).ok).toBe(true);
    expect(db.tables.mock_draft_member_views).toHaveLength(1);
    setUp(roomDatabase({ status: "complete", current_pick_no: null }));
    expect(await readRoom(watcher, CODE)).toMatchObject({ ok: true, data: { me: { view: { memberKey: null } } } });
    expect(db.tables.mock_draft_member_views).toHaveLength(0);
  });

  it("names the pick made last, not the one changed last", async () => {
    const pick = (pick_no: number, seq: number, created_at: string) => ({
      room_id: ROOM_ID, pick_no, round: 1, seat: pick_no, seq, picked_at: created_at, made_by: "member",
      player_id: `id-${pick_no}`, rookie_class_year: null, player_name: "A", player_position: "QB",
      nfl_team: null, overall_rank: 1, value: null, changed: seq === 9, created_at,
    });
    db.tables.mock_draft_picks = [pick(1, 9, "2026-12-31T00:00:01+00:00"), pick(2, 2, "2026-12-31T00:00:02.5+00:00")];
    expect(await readRoom(member, CODE)).toMatchObject({ data: { room: { lastPickNo: 2 } } });
  });

  it("gives the channel, which holds the room id, only to someone who may listen", async () => {
    expect(await readRoom(watcher, CODE)).toMatchObject({ data: { me: { channel: `mock-draft:${ROOM_ID}` } } });
    setUp(roomDatabase({ watch: "seated", status: "lobby", current_pick_no: null }));
    const result = await readRoom(watcher, CODE);
    expect(result).toMatchObject({ ok: true, data: { me: { channel: null } } });
    expect(JSON.stringify(result)).not.toContain(ROOM_ID);
    expect(await readRoom(member, CODE)).toMatchObject({ data: { me: { channel: `mock-draft:${ROOM_ID}` } } });
  });

  it("sends a visitor with no team in a drafters-only lobby no chat", async () => {
    setUp(roomDatabase({ watch: "seated", status: "lobby", current_pick_no: null }));
    db.tables.mock_draft_messages = [
      { id: "m1", room_id: ROOM_ID, is_system: false, sender_id: OWNER, sender_seat: 1, sender_name: "Olive", badge_style: null, badge_label: null, body: "hi", created_at: "1", removed_at: null },
    ];
    expect(await readRoom(watcher, CODE)).toMatchObject({ ok: true, data: { chat: [] } });
    expect(await readRoom(member, CODE)).toMatchObject({ data: { chat: [{ text: "hi" }] } });
    mocks.permission.mockResolvedValue(true);
    expect(await readRoom(watcher, CODE)).toMatchObject({ data: { chat: [{ text: "hi" }] } });
  });

  it("stops the heartbeat of a visitor once a drafters-only draft starts", async () => {
    setUp(roomDatabase({ watch: "seated" }));
    db.handlers.mock_draft_heartbeat = () => answer("ok");
    expect(await heartbeat(watcher, CODE)).toMatchObject({ code: "drafters_only" });
    expect(db.calls).toEqual([]);
    expect((await heartbeat(member, CODE)).ok).toBe(true);
    expect((await heartbeat(owner, CODE)).ok).toBe(true);
    setUp(roomDatabase({ watch: "seated", status: "lobby" }));
    db.handlers.mock_draft_heartbeat = () => answer("ok");
    expect((await heartbeat(watcher, CODE)).ok).toBe(true);
  });

  it("tells a member they are muted, in the heartbeat and the room, and the owner who is", async () => {
    db.handlers.mock_draft_heartbeat = () => answer("ok");
    db.tables.mock_draft_mutes = [MEMBER, OWNER].map((member_id) => ({
      room_id: ROOM_ID, member_id, member_key: `${member_id === MEMBER ? "max" : "olive"}-key`, muted_by: OWNER, created_at: "1",
    }));
    expect(await heartbeat(member, CODE)).toMatchObject({ ok: true, data: { version: 6, muted: true } });
    expect(await heartbeat(watcher, CODE)).toMatchObject({ ok: true, data: { muted: false } });
    // A mute from before they owned the room does not count.
    expect(await heartbeat(owner, CODE)).toMatchObject({ ok: true, data: { muted: false } });
    expect(await readRoom(member, CODE)).toMatchObject({ data: { me: { muted: true, canModerate: false, mutedKeys: null } } });
    expect(await readRoom(owner, CODE)).toMatchObject({
      data: { me: { muted: false, canModerate: true, mutedKeys: expect.arrayContaining(["max-key"]) } },
    });
    db.broken.add("mock_draft_mutes");
    expect(await heartbeat(member, CODE)).toMatchObject({ code: "failed" });
  });

  it("puts the sender's room key on each chat line", async () => {
    db.tables.mock_draft_messages = [
      { id: "m1", room_id: ROOM_ID, is_system: false, sender_id: OWNER, sender_key: "olive-key", sender_seat: 1, sender_name: "Olive", badge_style: null, badge_label: null, body: "hi", created_at: "1", removed_at: null },
    ];
    expect(await readRoom(member, CODE)).toMatchObject({ data: { chat: [{ senderKey: "olive-key", own: false }] } });
  });

  it("lets a chat moderator into a started room for drafters only, but not to run it", async () => {
    setUp(roomDatabase({ watch: "seated" }));
    mocks.permission.mockImplementation(async (_: string, key: string) => key === "mock_draft.moderate_chat");
    expect(await readRoom(watcher, CODE)).toMatchObject({
      ok: true, data: { me: { canManage: false, canModerate: true, channel: null } },
    });
    expect(await pauseRoom(watcher, CODE)).toMatchObject({ code: "not_owner" });
    expect(await closeRoom(watcher, CODE)).toMatchObject({ code: "not_owner" });
    expect(db.calls).toEqual([]);
  });

  it("bounds the heartbeat before it writes", async () => {
    db.handlers.mock_draft_heartbeat = () => answer("ok");
    expect((await heartbeat(member, CODE)).ok).toBe(true);
    expect(mocks.claim.mock.calls[0][0]).toMatchObject({
      bucket: "mock-draft-heartbeat", max: 30, windowSeconds: 60, sharedKey: `user:${MEMBER}`,
    });
    mocks.claim.mockResolvedValue(false);
    expect(await heartbeat(member, CODE)).toMatchObject({ code: "rate_limited" });
    expect(db.callsTo("mock_draft_heartbeat")).toHaveLength(1);
  });

  it("gives the player list its own, smaller limit", async () => {
    mocks.claim.mockResolvedValue(false);
    expect(await readRoomPool(member, CODE)).toMatchObject({ code: "rate_limited" });
    expect(mocks.claim.mock.calls[0][0]).toMatchObject({ bucket: "mock-draft-pool", max: 20, windowSeconds: 60 });
  });

  it("keeps watchers out of a started room for drafters only, except staff", async () => {
    setUp(roomDatabase({ watch: "seated" }));
    expect(await readRoom(watcher, CODE)).toMatchObject({ code: "drafters_only" });
    expect((await readRoom(member, CODE)).ok).toBe(true);
    mocks.permission.mockResolvedValue(true);
    expect((await readRoom(watcher, CODE)).ok).toBe(true);
  });

  it("answers a wrong code and a closed room the same way", async () => {
    setUp(roomDatabase({ closed_at: "x" }));
    const closed = await readRoom(owner, CODE);
    expect(await readRoom(owner, "zzzzzzzzzz")).toEqual(closed);
    expect(await readRoom(owner, "../etc")).toEqual(closed);
    expect(await heartbeat(owner, "zzzzzzzzzz")).toEqual(closed);
    expect(closed).toMatchObject({ code: "room_closed" });
  });

  it.each(["mock_draft_rooms", "mock_draft_seats", "mock_draft_picks", "mock_draft_messages", "mock_draft_member_views"])(
    "says failed, not empty, when %s cannot be read",
    async (table) => {
      db.broken.add(table);
      expect(await readRoom(member, CODE)).toMatchObject({ ok: false, code: "failed" });
    },
  );

  it("serves the pool only while a draft is on", async () => {
    setUp(roomDatabase({ status: "complete" }));
    expect(await readRoomPool(member, CODE)).toMatchObject({ code: "room_complete" });
  });
});

describe("startRoom", () => {
  beforeEach(() => {
    setUp(roomDatabase({ status: "lobby", current_pick_no: null }));
    db.handlers.try_acquire_mock_draft_lease = () => "token";
    db.handlers.release_mock_draft_lease = () => true;
    db.handlers.mock_draft_set_state = () => answer("ok");
  });

  it("saves the pool, freezes the computer drafter and names what the pool was built from", async () => {
    const pool = buildSyntheticPool().filter((entry) => entry.kind === "player");
    const none: InjuryInfo = { status: null, bodyPart: null, startedOn: null, level: null, missedBySeason: null, seasonsMissed: 0, limitedHistory: false };
    mocks.injuries.mockResolvedValue(
      new Map<string, InjuryInfo>([
        [pool[0].playerId, { ...none, level: 2 }],
        [pool[1].playerId, none],
        [pool[2].playerId, { ...none, limitedHistory: true }],
      ]),
    );
    expect((await startRoom(owner, CODE)).ok).toBe(true);
    const [saved] = db.tables.mock_draft_room_pools as { pool: { injury: unknown }[] }[];
    expect(saved).toMatchObject({ room_id: ROOM_ID, projection_source: "test-source", adp_as_of: "2026-12-30" });
    expect(saved.pool[0].injury).toMatchObject({ level: 2 });
    expect(saved.pool[1].injury).toBeNull();
    expect(saved.pool[2].injury).toMatchObject({ limitedHistory: true });
    // Nobody the read left out may pass for healthy.
    expect(saved.pool[1]).not.toHaveProperty("injuryUnknown");
    expect(saved.pool[3]).toMatchObject({ injury: null, injuryUnknown: true });
    const [args] = db.callsTo("mock_draft_set_state");
    const room = db.tables.mock_draft_rooms[0];
    expect(args).toMatchObject({
      p_action: "start",
      p_actor_id: OWNER,
      p_options: {
        poolFor: {
          formatSlug: "dynasty-ppr-sflex", teams: 10, lineup: room.lineup,
          rookiePicks: false, rookieRounds: 4, rookieClassYear: null,
        },
      },
    });
    const { cpuPlans, cpuWeights } = args.p_options as { cpuPlans: object; cpuWeights: object };
    // One mode for each random computer team, and what they were dealt for.
    const random = db.tables.mock_draft_seats.filter((seat) => seat.is_computer);
    expect(Object.keys(cpuPlans)).toEqual(random.map((_, i) => String(i + 1)));
    expect(args.p_options).toMatchObject({ computerPlans: { mix: random.length } });
    expect(cpuWeights).toMatchObject({ candidateCount: 30, takeoverMode: "balanced" });
    const dealt = Object.values(cpuPlans) as string[];
    const fewest = Math.floor(random.length / CPU_MODES.length);
    for (const { slug } of CPU_MODES) expect(dealt.filter((mode) => mode === slug).length).toBeGreaterThanOrEqual(fewest);
    expect(db.callsTo("release_mock_draft_lease")).toHaveLength(1);
  });

  it("deals for the computer teams there are, counting the ones the owner set", async () => {
    const computers = db.tables.mock_draft_seats.filter((seat) => seat.is_computer);
    for (const seat of computers.slice(0, 3)) seat.cpu_plan = "rebuild";
    expect((await startRoom(owner, CODE)).ok).toBe(true);
    const [args] = db.callsTo("mock_draft_set_state");
    const { cpuPlans, computerPlans } = args.p_options as { cpuPlans: object; computerPlans: object };
    expect(computerPlans).toEqual({ rebuild: 3, mix: computers.length - 3 });
    expect(Object.keys(cpuPlans)).toHaveLength(computers.length - 3);
    expect(Object.values(cpuPlans)).not.toContain("rebuild");
  });

  it.each([true, false])("keeps on the entry whether a short injury heals in time: %s", async (heals) => {
    const pool = buildSyntheticPool().filter((entry) => entry.kind === "player");
    const out: InjuryInfo = { status: "IR", bodyPart: "Ankle", startedOn: null, level: null, missedBySeason: null, seasonsMissed: 0, limitedHistory: false };
    mocks.injuries.mockResolvedValue(new Map([[pool[0].playerId, out], [pool[1].playerId, { ...out, bodyPart: "Knee - ACL" }]]));
    mocks.shortHeal = heals;
    expect((await startRoom(owner, CODE)).ok).toBe(true);
    mocks.shortHeal = false;
    // The draft kind's own week, not one written into the reader.
    expect(mocks.lateSeasonWeek).toBe(15);
    const [saved] = db.tables.mock_draft_room_pools as { pool: { injury: InjuryInfo }[] }[];
    expect(saved.pool[0].injury.shortTerm).toBe(heals ? true : undefined);
    expect(saved.pool[1].injury.shortTerm).toBeUndefined();
  });

  it("turns a team on a mode the room no longer offers back to random before the start", async () => {
    db.handlers.mock_draft_edit_seat = () => answer("ok");
    db.tables.mock_draft_seats.find((seat) => seat.seat === 4)!.cpu_plan = "retired_mode";
    db.tables.mock_draft_seats.find((seat) => seat.seat === 5)!.cpu_plan = CPU_MODES[0].slug;
    expect((await startRoom(owner, CODE)).ok).toBe(true);
    expect(db.callsTo("mock_draft_edit_seat")).toEqual([
      expect.objectContaining({ p_seat: 4, p_changes: { cpuPlan: "mix" }, p_actor_id: OWNER }),
    ]);
  });

  it("starts when someone sat down at that team in the meantime, and stops on any other refusal", async () => {
    db.tables.mock_draft_seats.find((seat) => seat.seat === 4)!.cpu_plan = "retired_mode";
    db.handlers.mock_draft_edit_seat = () => answer("seat_taken");
    expect((await startRoom(owner, CODE)).ok).toBe(true);
    db.handlers.mock_draft_edit_seat = () => answer("room_closed");
    expect(await startRoom(owner, CODE)).toMatchObject({ code: "room_closed" });
  });

  it("refuses a lineup computer teams cannot fill with the numbers it is about to freeze", async () => {
    // Fine when the room was made: kickers and defenses were taken in the last two rounds.
    const lineup = { ...(db.tables.mock_draft_rooms[0].lineup as object), K: 1, DEF: 1 };
    db.tables.mock_draft_rooms[0].lineup = lineup;
    expect((await startRoom(owner, CODE)).ok).toBe(true);
    db.calls = [];
    db.tables.mock_draft_room_pools = [];
    mocks.buildPool.mockClear();
    const changed = callerFor(OWNER);
    changed.settings.cpuWeights = { kickerDefenseFinalRounds: 1 };
    const message = "Computer teams cannot fill this many kicker and defense spots. Use fewer.";
    expect(await startRoom(changed, CODE)).toMatchObject({
      code: "invalid_input", message, errors: [{ field: "lineup", message }],
    });
    expect(mocks.buildPool).not.toHaveBeenCalled();
    expect(db.tables.mock_draft_room_pools).toEqual([]);
    expect(db.callsTo("mock_draft_set_state")).toEqual([]);
    expect(db.callsTo("release_mock_draft_lease")).toHaveLength(1);
  });

  it("finds a mode the room no longer offers on a team changed while the draft was starting", async () => {
    const seat = db.tables.mock_draft_seats.find((one) => one.seat === 4)!;
    db.handlers.mock_draft_edit_seat = () => {
      seat.cpu_plan = "mix";
      return answer("ok");
    };
    let starts = 0;
    db.handlers.mock_draft_set_state = () => {
      starts += 1;
      if (starts > 1) return answer("ok");
      seat.cpu_plan = "retired_mode";
      return answer("settings_moved", { room_status: "lobby" });
    };
    expect((await startRoom(owner, CODE)).ok).toBe(true);
    expect(db.callsTo("mock_draft_edit_seat")).toEqual([
      expect.objectContaining({ p_seat: 4, p_changes: { cpuPlan: "mix" } }),
    ]);
  });

  it("leaves no pool behind when the room was closed while it was built", async () => {
    db.handlers.mock_draft_set_state = () => answer("room_closed", { room_status: "closed" });
    expect(await startRoom(owner, CODE)).toMatchObject({ code: "room_closed" });
    expect(db.tables.mock_draft_room_pools).toEqual([]);
  });

  it("builds the pool once more when the settings moved, and no more than that", async () => {
    db.handlers.mock_draft_set_state = () => answer("settings_moved", { room_status: "lobby" });
    expect(await startRoom(owner, CODE)).toMatchObject({ code: "settings_moved" });
    expect(mocks.buildPool).toHaveBeenCalledTimes(2);
  });

  it("builds nothing for a member, a started room, or while another start runs", async () => {
    expect(await startRoom(member, CODE)).toMatchObject({ code: "not_owner" });
    db.handlers.try_acquire_mock_draft_lease = () => null;
    expect(await startRoom(owner, CODE)).toMatchObject({ code: "starting" });
    setUp(roomDatabase());
    expect(await startRoom(owner, CODE)).toMatchObject({ code: "room_live" });
    expect(mocks.buildPool).not.toHaveBeenCalled();
  });

  it("fails and gives the lease back when the pool or the injuries cannot be read", async () => {
    mocks.injuries.mockRejectedValue(new Error("no"));
    expect(await startRoom(owner, CODE)).toMatchObject({ code: "failed" });
    expect(db.callsTo("mock_draft_set_state")).toEqual([]);
    expect(db.callsTo("release_mock_draft_lease")).toHaveLength(1);
  });
});

describe("seats", () => {
  beforeEach(() => {
    for (const name of ["claim_seat", "vacate_seat", "edit_seat", "order_seats", "set_autopick"]) {
      db.handlers[`mock_draft_${name}`] = () => answer("ok");
    }
  });

  it("takes any mode the room offers, or random, and refuses anything else", async () => {
    setUp(roomDatabase({ status: "lobby" }));
    db.handlers.mock_draft_edit_seat = () => answer("ok");
    for (const plan of ["mix", ...CPU_MODES.map((mode) => mode.slug)]) {
      expect((await setSeatPlan(owner, CODE, { seat: 4, plan })).ok).toBe(true);
    }
    const sent = db.callsTo("mock_draft_edit_seat").length;
    for (const plan of ["tank", "", null, 3, "__proto__"]) {
      expect(await setSeatPlan(owner, CODE, { seat: 4, plan })).toMatchObject({ code: "invalid_input" });
    }
    expect(db.callsTo("mock_draft_edit_seat")).toHaveLength(sent);
  });

  it("claims with the account's own name and badge, not the typed name", async () => {
    db.names[WATCHER] = "Wren";
    expect((await takeSeat(watcher, CODE, { seat: 3, displayName: "Olive" })).ok).toBe(true);
    expect(db.callsTo("mock_draft_claim_seat")[0]).toMatchObject({
      p_member_id: WATCHER, p_seat: 3, p_display_name: "Wren", p_badge_style: "tag_violet", p_badge_label: "Staff",
    });
  });

  it("asks for a name when the account has none, and checks a typed one", async () => {
    const strict = callerFor(WATCHER);
    strict.settings.blockedWords = ["darn"];
    expect(await takeSeat(strict, CODE, { seat: 3 })).toMatchObject({ code: "name_needed" });
    expect(await takeSeat(strict, CODE, { seat: 3, displayName: "D\u200Barn it" })).toMatchObject({ code: "name_not_allowed" });
    expect(await takeSeat(strict, CODE, { seat: 3, displayName: "x".repeat(31) })).toMatchObject({ code: "name_not_allowed" });
    expect((await takeSeat(strict, CODE, { seat: 3, displayName: "Wren" })).ok).toBe(true);
  });

  it("limits taking teams after the start, per room, and not in the lobby", async () => {
    db.names[WATCHER] = "Wren";
    mocks.claim.mockImplementation(async ({ bucket }) => !bucket.startsWith("mock-draft-live-seat"));
    expect(await takeSeat(watcher, CODE, { seat: 3 })).toMatchObject({ code: "rate_limited" });
    expect(mocks.claim.mock.lastCall?.[0]).toMatchObject({ max: 3, sharedKey: `user:${WATCHER}`, bucket: `mock-draft-live-seat:${ROOM_ID}` });
    db.tables.mock_draft_rooms[0].status = "lobby";
    expect((await takeSeat(watcher, CODE, { seat: 3 })).ok).toBe(true);
  });

  it("uses no live seat slot on a team that cannot be taken", async () => {
    db.names[WATCHER] = "Wren";
    expect(await takeSeat(member, CODE, { seat: 3 })).toMatchObject({ code: "already_seated" });
    expect(await takeSeat(watcher, CODE, { seat: 2 })).toMatchObject({ code: "seat_taken" });
    expect(claimed().filter((bucket) => bucket.startsWith("mock-draft-live-seat"))).toEqual([]);
    expect(db.calls).toEqual([]);
  });

  it("tells a stranger nothing about a finished room for drafters only", async () => {
    setUp(roomDatabase({ watch: "seated", status: "complete", current_pick_no: null }));
    expect(await takeSeat(watcher, CODE, { seat: 3 })).toMatchObject({ code: "drafters_only" });
    expect(await takeSeat(member, CODE, { seat: 3 })).toMatchObject({ code: "room_complete" });
    expect(mocks.claim).not.toHaveBeenCalled();
    setUp(roomDatabase({ status: "complete", current_pick_no: null }));
    expect(await takeSeat(watcher, CODE, { seat: 3 })).toMatchObject({ code: "room_complete" });
  });

  it("does not let a member with a name on their account rename to another", async () => {
    await renameSeat(member, CODE, { displayName: "Olive" });
    expect(db.callsTo("mock_draft_edit_seat")[0]).toMatchObject({ p_changes: { displayName: "Max" }, p_actor_name: "Max" });
    delete db.names[MEMBER];
    await renameSeat(member, CODE, { displayName: "Maxine" });
    expect(db.callsTo("mock_draft_edit_seat")[1]).toMatchObject({ p_changes: { displayName: "Maxine" } });
  });

  it.each(["auth", "user_preferences"])("says failed, not no name, when %s cannot be read", async (broken) => {
    db.broken.add(broken);
    expect(await takeSeat(watcher, CODE, { seat: 3, displayName: "Wren" })).toMatchObject({ code: "failed" });
    expect(db.calls).toEqual([]);
  });

  it("cuts a long account name to what the seat can hold", async () => {
    db.tables.user_preferences = [{ user_id: WATCHER, first_name: "A".repeat(100), last_name: "Lee" }];
    expect((await takeSeat(watcher, CODE, { seat: 3 })).ok).toBe(true);
    expect(db.callsTo("mock_draft_claim_seat")[0].p_display_name).toBe("A".repeat(80));
  });

  it.each([0, 17, 1.5, "1", null])("refuses seat %s before reading anything", async (seat) => {
    expect(await takeSeat(member, CODE, { seat })).toMatchObject({ code: "seat_not_found" });
    expect(mocks.claim).not.toHaveBeenCalled();
  });

  it("opens a seat only while the person the screen named has it", async () => {
    expect(await openSeat(owner, CODE, { seat: 2, displayName: "Jo" })).toMatchObject({ code: "seat_moved" });
    expect(await openSeat(member, CODE, { seat: 2, displayName: "Max" })).toMatchObject({ code: "not_owner" });
    expect(db.calls).toEqual([]);
    expect((await openSeat(owner, CODE, { seat: 2, displayName: "Max" })).ok).toBe(true);
    expect(db.callsTo("mock_draft_vacate_seat")[0]).toMatchObject({
      p_seat: 2, p_action: "open", p_actor_id: OWNER, p_expected_member_id: MEMBER,
    });
  });

  it("asks the database nothing about an empty seat, so nobody who sits down meanwhile is removed", async () => {
    expect(await openSeat(owner, CODE, { seat: 3, displayName: "Max" })).toMatchObject({ code: "seat_empty" });
    expect(await openSeat(owner, CODE, { seat: 16, displayName: "Max" })).toMatchObject({ code: "seat_not_found" });
    expect(db.calls).toEqual([]);
  });

  it("says the team has someone else when it changed hands on the way to the database", async () => {
    db.handlers.mock_draft_vacate_seat = () => answer("seat_moved");
    expect(await openSeat(owner, CODE, { seat: 2, displayName: "Max" })).toMatchObject({
      ok: false, code: "seat_moved", message: "Someone else has that team now. Check the teams and try again.",
    });
  });

  it("does not tell an owner who makes the room smaller to remove someone", () => {
    expect(refuse("too_many_people").message).toBe(
      "More people have a team than that. Ask someone to leave their team, or keep more teams.",
    );
  });

  it("limits taking teams in the lobby, per member and room", async () => {
    setUp(roomDatabase({ status: "lobby" }));
    db.names[WATCHER] = "Wren";
    mocks.claim.mockImplementation(async ({ bucket }) => !bucket.startsWith("mock-draft-lobby-seat"));
    expect(await takeSeat(watcher, CODE, { seat: 3 })).toMatchObject({ code: "rate_limited" });
    expect(mocks.claim.mock.lastCall?.[0]).toMatchObject({
      max: 10, windowSeconds: 600, sharedKey: `user:${WATCHER}`, bucket: `mock-draft-lobby-seat:${ROOM_ID}`,
    });
    expect(db.calls).toEqual([]);
  });

  describe("a member the owner removed", () => {
    /** The state after the owner opened team 2. The database writes the row: 0481. */
    const removed = (room: Record<string, unknown> = {}) => {
      setUp(roomDatabase(room));
      Object.assign(db.tables.mock_draft_seats[1], { member_id: null, is_computer: true, display_name: null });
      db.tables.mock_draft_removals = [{ room_id: ROOM_ID, member_id: MEMBER }];
      db.handlers.mock_draft_claim_seat = () => answer("ok");
      db.handlers.mock_draft_heartbeat = ({ p_member_id }) => answer(p_member_id === MEMBER ? "removed_by_owner" : "ok");
    };

    it.each(["lobby", "live", "paused", "complete"])("gets nothing from the room, %s", async (status) => {
      removed({ status });
      const refused = { ok: false, code: "removed_by_owner", message: "The room owner removed you from this room." };
      expect(await readRoom(member, CODE)).toMatchObject(refused);
      expect(await readRoomPool(member, CODE)).toMatchObject(refused);
      expect(await takeSeat(member, CODE, { seat: 2 })).toMatchObject(refused);
      expect(await takeSeat(member, CODE, { seat: 3 })).toMatchObject(refused);
      expect(await heartbeat(member, CODE)).toMatchObject(refused);
      expect(await setQueue(member, CODE, [])).toMatchObject(refused);
      expect(db.callsTo("mock_draft_claim_seat")).toEqual([]);
      expect(db.tables.mock_draft_member_views).toEqual([]);
      // Nobody else is affected.
      expect((await readRoom(watcher, CODE)).ok).toBe(true);
      expect((await readRoom(owner, CODE)).ok).toBe(true);
    });

    it("is refused by the database when the service read was a moment too early", async () => {
      db.handlers.mock_draft_claim_seat = () => answer("removed_by_owner");
      db.names[WATCHER] = "Wren";
      expect(await takeSeat(watcher, CODE, { seat: 3 })).toMatchObject({ code: "removed_by_owner" });
    });

    it("may still go to another room", async () => {
      removed();
      db.tables.mock_draft_removals[0].room_id = "another-room";
      expect((await readRoom(member, CODE)).ok).toBe(true);
      expect((await takeSeat(member, CODE, { seat: 3 })).ok).toBe(true);
    });

    it("is not let in when the removals cannot be read", async () => {
      removed();
      db.broken.add("mock_draft_removals");
      expect(await readRoom(member, CODE)).toMatchObject({ code: "failed" });
      expect(await takeSeat(member, CODE, { seat: 3 })).toMatchObject({ code: "failed" });
    });

    it("gets the same heartbeat answer as for no such room once the limit is spent", async () => {
      removed();
      mocks.claim.mockResolvedValue(false);
      const nowhere = await heartbeat(member, "zzzzzzzzzz");
      expect(nowhere).toMatchObject({ code: "rate_limited" });
      expect(await heartbeat(member, CODE)).toEqual(nowhere);
    });

    it("cannot save a queue or a list order as staff, and can still save how the room is read aloud", async () => {
      removed();
      mocks.permission.mockResolvedValue(true);
      expect(await setQueue(member, CODE, [])).toMatchObject({ code: "not_in_room" });
      expect(await setOrder(member, CODE, { id: "adp" })).toMatchObject({ code: "not_in_room" });
      expect(db.tables.mock_draft_member_views).toEqual([]);
      expect((await setViewSettings(member, CODE, { picks: "off" })).ok).toBe(true);
    });

    it("can look and moderate as staff, with no team, chat or live channel", async () => {
      removed();
      mocks.permission.mockImplementation(async (_: string, key: string) => key === "mock_draft.moderate_chat");
      expect(await readRoom(member, CODE)).toMatchObject({
        ok: true, data: { me: { seat: null, channel: null, muted: true, canModerate: true } },
      });
      expect(await takeSeat(member, CODE, { seat: 3 })).toMatchObject({
        code: "not_in_room", message: "The room owner removed you from this room, so you cannot take a team here.",
      });
      expect(await heartbeat(member, CODE)).toMatchObject({ ok: true, data: { version: 6, seat: null, muted: true } });
      expect(db.callsTo("mock_draft_claim_seat")).toEqual([]);
    });
  });

  it("does not let a muted member write through a name, and still lets them clear it", async () => {
    db.tables.mock_draft_mutes = [{ room_id: ROOM_ID, member_id: MEMBER }];
    expect(await renameSeat(member, CODE, { teamName: "Read this" })).toMatchObject({ code: "muted" });
    delete db.names[MEMBER];
    expect(await renameSeat(member, CODE, { displayName: "Read this" })).toMatchObject({ code: "muted" });
    expect(db.calls).toEqual([]);
    expect((await renameSeat(member, CODE, { teamName: "" })).ok).toBe(true);
  });

  it("drops the team name a muted member types when they take a team", async () => {
    db.names[WATCHER] = "Wren";
    db.tables.mock_draft_mutes = [{ room_id: ROOM_ID, member_id: WATCHER }];
    expect((await takeSeat(watcher, CODE, { seat: 3, teamName: "Read this" })).ok).toBe(true);
    expect(db.callsTo("mock_draft_claim_seat")[0]).not.toHaveProperty("p_team_name");
  });

  it("does not show a blocked account name for an owner with no team", async () => {
    const strict = callerFor(OWNER);
    strict.settings.blockedWords = ["olive"];
    Object.assign(db.tables.mock_draft_seats[0], { member_id: null, is_computer: true, display_name: null });
    await setAutopick(strict, CODE, { seat: 2, autopick: true });
    expect(db.callsTo("mock_draft_set_autopick")[0].p_actor_name).toBeUndefined();
    const snapshot = await readRoom(strict, CODE);
    expect(snapshot.ok && snapshot.data.room.ownerName).toBeNull();
  });

  it("clears a team name with an empty one and leaves autopick alone", async () => {
    Object.assign(db.tables.mock_draft_seats[1], { autopick: true });
    await renameSeat(member, CODE, { teamName: " " });
    expect(db.callsTo("mock_draft_edit_seat")[0]).toMatchObject({ p_seat: 2, p_changes: { teamName: null } });
    expect(db.callsTo("mock_draft_set_autopick")).toEqual([]);
  });

  it("lets a member take their own team back, and only the owner do more", async () => {
    await setAutopick(member, CODE, { seat: 2, autopick: false });
    expect(db.callsTo("mock_draft_set_autopick")[0]).toMatchObject({ p_action: "auto" });
    expect(await setAutopick(member, CODE, { seat: 2, autopick: true })).toMatchObject({ code: "not_owner" });
    expect(await setAutopick(member, CODE, { seat: 1, autopick: false })).toMatchObject({ code: "not_owner" });
    await setAutopick(owner, CODE, { seat: 2, autopick: true });
    expect(db.callsTo("mock_draft_set_autopick")[1]).toMatchObject({ p_action: "autopick", p_autopick: true });
  });

  it("refuses an order that is not seat numbers", async () => {
    expect(await orderSeats(owner, CODE, [1, "2"])).toMatchObject({ code: "bad_order" });
  });
});

describe("the member's view", () => {
  const boardId = "dddddddd-0000-4000-8000-000000000001";
  const board = {
    status: "ok",
    board: { id: boardId, name: "My board", tiersEnabled: true, tierBreaks: [1, 9], tierLabels: { "1": "Top" } },
    players: [{ playerId: "one" }, { playerId: "two" }],
  };

  beforeEach(() => {
    forgetPool(ROOM_ID);
    db.tables.mock_draft_room_pools = [
      { room_id: ROOM_ID, pool: [{ kind: "rookie_pick", entryId: "r:2027" }], projection_source: "s", adp_as_of: null, captured_at: "x" },
    ];
  });

  it("saves only ids that are in the room's player list", async () => {
    const stranger = "p:99999999-0000-4000-8000-000000000099";
    expect(await setQueue(member, CODE, ["r:2027", stranger])).toMatchObject({ code: "entry_not_in_room" });
    expect(db.tables.mock_draft_member_views).toEqual([]);
    setUp(roomDatabase({ status: "lobby", current_pick_no: null }));
    expect(await setQueue(member, CODE, [stranger])).toEqual({ ok: true, data: { queue: [stranger] } });
  });

  it("changes only the caller's own row", async () => {
    db.tables.mock_draft_member_views = [viewRow({ member_id: OWNER }), viewRow()];
    expect(await setQueue(member, CODE, ["r:2027", "r:2027"])).toEqual({ ok: true, data: { queue: ["r:2027"] } });
    expect(db.tables.mock_draft_member_views.map((row) => row.queue)).toEqual([[], ["r:2027"]]);
  });

  it("refuses a queue that is not entry ids, or is too long", async () => {
    for (const queue of ["r:2027", ["x"], [1], Array(501).fill("r:2027")]) {
      expect(await setQueue(member, CODE, queue)).toMatchObject({ code: "invalid_input" });
    }
  });

  it("needs the membership feature or the publish permission for a board", async () => {
    mocks.board.mockResolvedValue(board);
    const choice = { id: "my_board", boardId };
    expect(await setOrder(member, CODE, choice)).toMatchObject({ code: "boards_members_only" });
    mocks.access.mockResolvedValue("unknown");
    expect(await setOrder(member, CODE, choice)).toMatchObject({ code: "failed" });
    expect(mocks.board).not.toHaveBeenCalled();
    mocks.permission.mockImplementation(async (_id, key) => key === "mock_draft.publish_board");
    expect((await setOrder(member, CODE, choice)).ok).toBe(true);
    mocks.permission.mockResolvedValue(false);
    mocks.access.mockResolvedValue("yes");
    expect(await setOrder(member, CODE, choice)).toMatchObject({
      data: { orderId: "my_board", imported: { label: "My board", playerIds: ["one", "two"], tierBreaks: [1] } },
    });
    expect(mocks.board.mock.lastCall?.[1]).toEqual({ kind: "owner", userId: MEMBER });
  });

  it("reads no membership once the board limit is spent", async () => {
    mocks.claim.mockResolvedValue(false);
    expect(await setOrder(member, CODE, { id: "my_board", boardId })).toMatchObject({ code: "rate_limited" });
    expect(mocks.access).not.toHaveBeenCalled();
    expect(mocks.permission).not.toHaveBeenCalled();
  });

  it("keeps the copied board when another order is chosen, without a membership", async () => {
    db.tables.mock_draft_member_views = [
      viewRow({ order_id: "my_board", order_board_id: boardId, imported_player_ids: ["one"], imported_label: "Mine", imported_at: "x" }),
    ];
    expect(await setOrder(member, CODE, { id: "adp" })).toMatchObject({
      data: { orderId: "adp", orderBoardId: boardId, imported: { playerIds: ["one"] } },
    });
  });

  it("leaves autopick on through a queue, list order or settings change", async () => {
    Object.assign(db.tables.mock_draft_seats[1], { autopick: true });
    expect((await setQueue(member, CODE, ["r:2027"])).ok).toBe(true);
    expect((await setOrder(member, CODE, { id: "adp" })).ok).toBe(true);
    expect((await setViewSettings(member, CODE, { picks: "off" })).ok).toBe(true);
    expect(db.callsTo("mock_draft_set_autopick")).toEqual([]);
  });

  it("keeps only well formed tier names from a board", async () => {
    mocks.access.mockResolvedValue("yes");
    mocks.board.mockResolvedValue({
      ...board,
      board: { ...board.board, tierLabels: { "1": "x".repeat(500), "30": "Last", "31": "No", "0": "No", a: "No", "2": { deep: 1 }, "3": 7 } },
    });
    expect(await setOrder(member, CODE, { id: "my_board", boardId })).toMatchObject({
      data: { imported: { tierLabels: { "1": "x".repeat(40), "30": "Last" } } },
    });
    expect(Object.keys(db.tables.mock_draft_member_views[0].imported_tier_labels as object)).toEqual(["1", "30"]);
  });

  it("refuses an unknown order, board id or format", async () => {
    for (const choice of [null, { id: "best" }, { id: "my_board", boardId: "1" }, { id: "values", formatSlug: "nope" }]) {
      expect(await setOrder(member, CODE, choice)).toMatchObject({ code: "invalid_input" });
    }
    mocks.access.mockResolvedValue("yes");
    mocks.board.mockResolvedValue({ status: "not_found" });
    expect(await setOrder(member, CODE, { id: "staff_board", boardId })).toMatchObject({ code: "board_not_found" });
  });

  it("saves good settings and refuses a bad one whole", async () => {
    expect(await setViewSettings(member, CODE, { picks: "off", clock: false, trayStop: "tall" })).toMatchObject({
      data: { announce: { picks: "off", clock: false }, trayStop: "tall" },
    });
    expect(await setViewSettings(member, CODE, { picks: "all", clock: "yes" })).toMatchObject({ code: "invalid_input" });
    expect(db.tables.mock_draft_member_views[0].announce_picks).toBe("off");
  });

  it("saves settings in a finished room, and marks nobody back there", async () => {
    setUp(roomDatabase({ status: "complete", current_pick_no: null }));
    Object.assign(db.tables.mock_draft_seats[1], { autopick: true });
    db.tables.mock_draft_member_views = [viewRow()];
    expect(await setViewSettings(member, CODE, { chat: "off" })).toMatchObject({
      data: { announce: { chat: "off" } },
    });
    expect(db.tables.mock_draft_member_views[0].announce_chat).toBe("off");
    expect(db.callsTo("mock_draft_set_autopick")).toEqual([]);
    expect(await setQueue(member, CODE, [])).toMatchObject({ ok: false });
    expect(await setOrder(member, CODE, { id: "adp" })).toMatchObject({ ok: false });
  });

  it("makes no row in a finished room for someone who was never in it", async () => {
    setUp(roomDatabase({ status: "complete", current_pick_no: null }));
    db.tables.mock_draft_member_views = [];
    expect(await setViewSettings(watcher, CODE, { chat: "off" })).toMatchObject({ code: "not_in_room" });
    expect(db.tables.mock_draft_member_views).toHaveLength(0);
  });
});

describe("room controls", () => {
  beforeEach(() => {
    db.handlers.mock_draft_set_state = () => answer("ok");
  });

  it("lets the owner and staff pause and close, and nobody else", async () => {
    expect(await pauseRoom(member, CODE)).toMatchObject({ code: "not_owner" });
    expect((await pauseRoom(owner, CODE)).ok).toBe(true);
    mocks.permission.mockResolvedValue(true);
    expect((await closeRoom(watcher, CODE)).ok).toBe(true);
    expect(db.callsTo("mock_draft_set_state")).toMatchObject([
      { p_action: "pause", p_actor_name: "Olive" },
      { p_action: "close", p_actor_name: "FF Beacon staff" },
    ]);
    expect(await handOverRoom(watcher, CODE, { seat: 2, displayName: "Max" })).toMatchObject({ code: "not_owner" });
  });

  it("sends the name the screen showed with a hand over", async () => {
    expect(await handOverRoom(owner, CODE, { seat: 2, displayName: undefined })).toMatchObject({ code: "invalid_input" });
    await handOverRoom(owner, CODE, { seat: 2, displayName: "Max" });
    expect(db.callsTo("mock_draft_set_state")[0].p_options).toEqual({ seat: 2, displayName: "Max" });
  });

  const roomsOf = (ownerId: string, count: number) =>
    Array.from({ length: count }, (_, i) =>
      roomRow({ id: `other-${i}`, share_code: `other${i}`.padEnd(10, "0"), owner_id: ownerId, name: "Max's secret room" }),
    );

  it("does not hand a room to someone at their open room limit, and says nothing of their rooms", async () => {
    db.tables.mock_draft_rooms.push(...roomsOf(MEMBER, 3));
    const refused = await handOverRoom(owner, CODE, { seat: 2, displayName: "Max" });
    expect(refused).toEqual({
      ok: false,
      code: "too_many_rooms",
      room: null,
      message: "That person already has as many open rooms as one member may have.",
    });
    expect(db.calls).toEqual([]);
    expect(claimed()).toEqual(["mock-draft-action"]);
  });

  it("hands over under the limit, claiming one slot", async () => {
    db.tables.mock_draft_rooms.push(...roomsOf(MEMBER, 2), ...roomsOf(OWNER, 3));
    expect((await handOverRoom(owner, CODE, { seat: 2, displayName: "Max" })).ok).toBe(true);
    expect(claimed()).toEqual(["mock-draft-action"]);
    expect(db.callsTo("mock_draft_set_state")).toHaveLength(1);
  });

  it("does not hand over when the receiver's rooms cannot be counted", async () => {
    mocks.claim.mockImplementation(async () => (db.broken.add("mock_draft_rooms.select"), true));
    expect(await handOverRoom(owner, CODE, { seat: 2, displayName: "Max" })).toMatchObject({ code: "failed" });
    expect(db.calls).toEqual([]);
  });

  it("sends idleSeconds with an automatic pause and close", async () => {
    await pauseUnattended(ROOM_ID);
    await closeUnattended(ROOM_ID, 72 * 3600);
    expect(db.callsTo("mock_draft_set_state")).toEqual([
      { p_room_id: ROOM_ID, p_action: "pause", p_automatic: true, p_options: { idleSeconds: 1800 } },
      { p_room_id: ROOM_ID, p_action: "close", p_automatic: true, p_options: { idleSeconds: 259200 } },
    ]);
  });

  it("stops at the limit before it asks the database", async () => {
    mocks.claim.mockResolvedValue(false);
    expect(await pauseRoom(owner, CODE)).toMatchObject({ code: "rate_limited" });
    expect(claimed()).toEqual(["mock-draft-action"]);
    expect(db.calls).toEqual([]);
  });
});

describe("leaveAllRooms", () => {
  beforeEach(() => {
    db.tables.mock_draft_seats.forEach((row) => (row.mock_draft_rooms = { status: "live", closed_at: null }));
    db.handlers.mock_draft_vacate_seat = () => answer("ok");
    db.handlers.mock_draft_set_state = () => answer("ok");
  });

  it("leaves the team, then hands the room to the lowest person", async () => {
    await leaveAllRooms(db.client, OWNER);
    expect(db.calls).toMatchObject([
      { name: "mock_draft_vacate_seat", args: { p_seat: 1, p_action: "leave", p_actor_id: OWNER } },
      { name: "mock_draft_set_state", args: { p_action: "hand_over", p_options: { seat: 2, displayName: "Max" } } },
    ]);
  });

  it("closes a room with nobody else in it", async () => {
    db.tables.mock_draft_seats = [personIn(1, OWNER, "Olive", { mock_draft_rooms: { status: "live", closed_at: null } })];
    await leaveAllRooms(db.client, OWNER);
    expect(db.calls.at(-1)).toMatchObject({ args: { p_action: "close" } });
  });

  it("throws when a call fails, so the deletion can stop", async () => {
    db.handlers.mock_draft_vacate_seat = () => new Error("boom");
    await expect(leaveAllRooms(db.client, MEMBER)).rejects.toThrow("leave failed");
  });
});
