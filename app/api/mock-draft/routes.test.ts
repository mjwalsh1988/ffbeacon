/**
 * Every mock draft route, with the room service mocked. One table lists them all, and
 * a route file missing from it fails, so each one is put through the same refusals.
 */

import { readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => {
  const names = [
    "createRoom", "editLobby", "startRoom", "readRoom", "readRoomPool", "readPlayerCard", "readMemberCard",
    "readMemberAvatar", "readBoardChoices", "readMyRooms", "heartbeat", "setQueue", "setOrder", "setViewSettings", "takeSeat",
    "leaveSeat", "openSeat", "renameSeat", "setSeatPlan", "orderSeats", "setAutopick", "makePick", "pickForTeam",
    "letComputerPick", "changePick", "removePick", "undoLastPick", "rollBackTo", "pauseRoom", "resumeRoom",
    "closeRoom", "changeLiveSettings", "resetClock", "handOverRoom", "tickRoom",
    "sendMessage", "reportMessage", "removeMessage", "muteSender", "unmuteSender", "turnOnShare", "turnOffShare",
  ] as const;
  return {
    service: Object.fromEntries(names.map((name) => [name, vi.fn()])) as Record<
      (typeof names)[number],
      ReturnType<typeof vi.fn>
    >,
    settings: vi.fn(),
    getUser: vi.fn(),
    suspended: vi.fn(),
    after: vi.fn(),
  };
});

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: m.after,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: m.getUser } }),
  createAdminClient: () => {
    throw new Error("a route must not reach the database");
  },
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: m.suspended }));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  getMockDraftSettings: async () => m.settings().catch(() => defaultMockDraftSettings()),
  requireMockDraftSettings: m.settings,
}));
vi.mock("@/lib/mock-draft/server/create-room", () => m.service);
vi.mock("@/lib/mock-draft/server/start-room", () => m.service);
vi.mock("@/lib/mock-draft/server/read-room", () => m.service);
vi.mock("@/lib/mock-draft/server/player-card", () => m.service);
vi.mock("@/lib/mock-draft/server/member-card", () => m.service);
vi.mock("@/lib/mock-draft/server/board-choices", () => m.service);
vi.mock("@/lib/mock-draft/server/my-rooms", () => m.service);
vi.mock("@/lib/mock-draft/server/member-view", () => ({
  ...m.service,
  TRAY_STOPS: ["collapsed", "half", "tall"],
}));
vi.mock("@/lib/mock-draft/server/seats", () => m.service);
vi.mock("@/lib/mock-draft/server/picks", () => m.service);
vi.mock("@/lib/mock-draft/server/room-controls", () => m.service);
vi.mock("@/lib/mock-draft/server/advance", () => m.service);
vi.mock("@/lib/mock-draft/server/chat", () => m.service);
vi.mock("@/lib/mock-draft/server/share-card", () => m.service);

import { defaultMockDraftSettings } from "@/lib/mock-draft/settings-rules";
import { refuse, type RefusalCode } from "@/lib/mock-draft/server/results";

const USER = "aaaaaaaa-0000-4000-8000-000000000009";
const CODE = "abc123def4";
const UUID = "bbbbbbbb-0000-4000-8000-000000000001";
const ENTRY = `p:${UUID}`;

interface Case {
  /** Folder under app/api/mock-draft. */
  at: string;
  service: keyof typeof m.service;
  params?: Record<string, string>;
  /** Set for a POST. */
  body?: unknown;
  /** What the service gets after the caller. */
  args: unknown[];
  /** Bodies that must be refused before the service. */
  bad?: unknown[];
  ticks?: boolean;
}

const pickBad = [
  {}, { pickNo: 1 }, { pickNo: 0, entryId: ENTRY }, { pickNo: 481, entryId: ENTRY }, { pickNo: 1.5, entryId: ENTRY },
  { pickNo: "1", entryId: ENTRY }, { pickNo: 1, entryId: 7 }, { pickNo: 1, entryId: "x".repeat(39) },
  { pickNo: 1, entryId: ENTRY, seat: 3 },
];
const pickNoBad = [{}, { pickNo: 0 }, { pickNo: 481 }, { pickNo: null }, { pickNo: 1, force: true }];
const namedSeatBad = [
  {}, { seat: 2 }, { seat: 0, displayName: "Max" }, { seat: 17, displayName: "Max" }, { seat: 2, displayName: "" },
  { seat: 2, displayName: "x".repeat(201) }, { seat: 2, displayName: "Max", memberId: UUID },
];
const pick = { pickNo: 4, entryId: ENTRY };
const muteBad = [{}, { messageId: "1" }, { memberKey: "1" }, { messageId: UUID, memberKey: UUID }, { seat: 2 }];
const named = { seat: 2, displayName: "Max" };

const room = (at: string, service: Case["service"], extra: Partial<Case> = {}): Case => ({
  at: `[code]/${at}`,
  service,
  body: {},
  args: [CODE],
  bad: [{ code: CODE }, [], "text", null],
  ...extra,
});
const withBody = (at: string, service: Case["service"], body: unknown, bad: unknown[], extra: Partial<Case> = {}) =>
  room(at, service, { body, args: [CODE, body], bad, ...extra });

const CASES: Case[] = [
  {
    at: "",
    service: "createRoom",
    body: { teams: 12, roomName: "Test", pickTimerSeconds: null, cpuPlans: ["win_now", "retired_mode"] },
    args: [{ teams: 12, roomName: "Test", pickTimerSeconds: null, cpuPlans: ["win_now", "retired_mode"] }],
    bad: [{ cpuPlans: "win_now" }, { cpuPlans: Array(17).fill("mix") }, { cpuPlans: [1] }, { cpuPlans: ["x".repeat(41)] }, { ownerId: UUID }, { roomName: "x".repeat(201) }, { teams: 101 }, { rounds: -1 }, { lineup: { QB: 1 } }, { chat: "yes" }],
  },
  { at: "boards", service: "readBoardChoices", args: [] },
  { at: "mine", service: "readMyRooms", args: [] },
  { at: "[code]", service: "readRoom", args: [CODE] },
  { at: "[code]/pool", service: "readRoomPool", args: [CODE] },
  { at: "[code]/player/[playerId]", service: "readPlayerCard", params: { playerId: UUID }, args: [CODE, UUID] },
  { at: "[code]/member/[seatOrKey]", service: "readMemberCard", params: { seatOrKey: "2" }, args: [CODE, "2"] },
  { at: "[code]/member/[seatOrKey]/avatar", service: "readMemberAvatar", params: { seatOrKey: "2" }, args: [CODE, "2"] },
  room("heartbeat", "heartbeat"),
  room("tick", "tickRoom"),
  room("start", "startRoom", { ticks: true }),
  room("pause", "pauseRoom"),
  room("resume", "resumeRoom", { ticks: true }),
  room("close", "closeRoom"),
  room("reset-clock", "resetClock"),
  withBody("live-settings", "changeLiveSettings", { cpuAutopick: false }, [{ teams: 10 }, { pickTimerSeconds: 3601 }, { cpuPickSpeedSeconds: -1 }]),
  withBody("settings", "editLobby", { rounds: 15 }, [{ status: "live" }, { cpuPlans: ["mix"] }, { rounds: 101 }, { formatSlug: "x".repeat(65) }]),
  withBody("hand-over", "handOverRoom", named, namedSeatBad),
  withBody("pick", "makePick", pick, pickBad, { ticks: true }),
  withBody("pick/for-team", "pickForTeam", pick, pickBad, { ticks: true }),
  withBody("pick/computer", "letComputerPick", { pickNo: 4 }, pickNoBad, { ticks: true }),
  withBody("pick/change", "changePick", pick, pickBad),
  withBody("pick/remove", "removePick", { pickNo: 4 }, pickNoBad, { args: [CODE, 4] }),
  withBody("pick/undo", "undoLastPick", { pickNo: 4 }, pickNoBad, { args: [CODE, 4] }),
  withBody("pick/roll-back", "rollBackTo", { pickNo: 4 }, pickNoBad, { args: [CODE, 4] }),
  withBody("seat/take", "takeSeat", { seat: 3, displayName: "Max", teamName: null }, [
    {}, { seat: 17 }, { seat: 3, displayName: "x".repeat(201) }, { seat: 3, teamName: 5 }, { seat: 3, userId: UUID }, { seat: 3, badge: "Admin" },
  ], { ticks: true }),
  room("seat/leave", "leaveSeat", { ticks: true, bad: [{ seat: 2 }] }),
  withBody("seat/rename", "renameSeat", { teamName: "Owls" }, [{ seat: 2, teamName: "Owls" }, { teamName: "x".repeat(201) }]),
  withBody("seat/open", "openSeat", named, namedSeatBad, { ticks: true }),
  withBody("seat/autopick", "setAutopick", { seat: 2, autopick: false }, [{ seat: 2 }, { seat: 2, autopick: 1 }, { seat: 0, autopick: true }], { ticks: true }),
  withBody("seat/plan", "setSeatPlan", { seat: 2, plan: "rebuild" }, [{ seat: 2, plan: "tank" }, { plan: "mix" }]),
  withBody("seat/order", "orderSeats", { from: [2, 1] }, [{ from: [] }, { from: Array(17).fill(1) }, { from: [0] }, { from: "2,1" }], { args: [CODE, [2, 1]] }),
  withBody("queue", "setQueue", { queue: [ENTRY] }, [{}, { queue: Array(501).fill("r:2027") }, { queue: [5] }, { queue: ["x".repeat(39)] }, { queue: [], seat: 1 }], { args: [CODE, [ENTRY]] }),
  withBody("order", "setOrder", { id: "my_board", boardId: UUID }, [
    {}, { id: "nope" }, { id: "my_board" }, { id: "my_board", boardId: "1" }, { id: "adp", boardId: UUID },
    { id: "values", formatSlug: "x".repeat(65) }, { id: "staff_board", boardId: UUID, allowed: true },
  ]),
  withBody("view", "setViewSettings", { picks: "all", trayStop: "half" }, [{ picks: "some" }, { clock: "on" }, { queue: [] }, { trayStop: "full" }]),
  withBody("chat", "sendMessage", { messageId: UUID, text: "Hi" }, [
    {}, { messageId: "1", text: "Hi" }, { messageId: UUID, text: "x".repeat(2001) }, { messageId: UUID, text: "Hi", seat: 2 },
  ]),
  withBody("chat/report", "reportMessage", { messageId: UUID, reason: "Rude" }, [{}, { messageId: UUID, reason: 5 }]),
  withBody("chat/remove", "removeMessage", { messageId: UUID }, [{}, { messageId: "1" }, { memberKey: UUID }], { args: [CODE, UUID] }),
  withBody("chat/mute", "muteSender", { memberKey: UUID }, muteBad),
  withBody("chat/unmute", "unmuteSender", { messageId: UUID }, muteBad),
  withBody("share", "turnOnShare", { name: "Owls" }, [
    {}, { name: 5 }, { name: "x".repeat(201) }, { name: "Owls", seat: 2 }, { name: "Owls", token: "a".repeat(32) },
  ], { args: [CODE, "Owls"] }),
  room("share/off", "turnOffShare", { bad: [{ seat: 2 }, { token: "a".repeat(32) }] }),
];

const root = path.join(process.cwd(), "app/api/mock-draft");
const isPicture = (c: Case) => c.service === "readMemberAvatar";
const label = (c: Case) => c.at || "create";

interface Sent {
  body?: unknown;
  raw?: string;
  headers?: Record<string, string>;
}

async function send(c: Case, { body = c.body, raw, headers = { "x-requested-with": "ff-beacon" } }: Sent = {}) {
  const file = path.join(root, c.at, "route.ts");
  const route = (await import(/* @vite-ignore */ file)) as Record<
    string,
    (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>
  >;
  const method = c.body === undefined ? "GET" : "POST";
  // One method per file.
  expect(["GET", "POST", "PUT", "PATCH", "DELETE"].filter((name) => name in route)).toEqual([method]);
  const req = new Request(`http://test/api/mock-draft/${c.at ? "x" : ""}`, {
    method,
    headers,
    ...(method === "POST" ? { body: raw ?? JSON.stringify(body) } : {}),
  });
  return route[method](req, { params: Promise.resolve({ code: CODE, ...c.params }) });
}

const change = {
  version: 6, status: "live", currentPickNo: 5, deadlineAt: null, pausedRemainingMs: null,
  pickNo: 4, seq: 4, pickedAt: null, seat: 2, memberKey: null,
};
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]).buffer;

/** Every field name anywhere in a JSON value. */
function fieldNames(value: unknown): string[] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => [
    ...(Array.isArray(value) ? [] : [key]),
    ...fieldNames(inner),
  ]);
}
const PRIVATE = /^(user_?id|member_?id|owner_?id|sender_?id|publisher_?id|email)$/i;

async function bodyOf(res: Response) {
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  const text = await res.text();
  const json = JSON.parse(text) as Record<string, unknown>;
  expect(fieldNames(json).filter((name) => PRIVATE.test(name))).toEqual([]);
  expect(text).not.toContain(USER);
  return json;
}

const settings = defaultMockDraftSettings();

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  settings.feature.enabled = true;
  m.settings.mockResolvedValue(settings);
  m.getUser.mockResolvedValue({ data: { user: { id: USER, email: "a@b.test" } }, error: null });
  m.suspended.mockResolvedValue(null);
  for (const c of CASES) {
    m.service[c.service].mockResolvedValue({ ok: true, data: isPicture(c) ? { bytes: PNG, type: "image/png" } : change });
  }
});
afterEach(() => void vi.restoreAllMocks());

const untouched = () => {
  for (const fn of Object.values(m.service)) expect(fn).not.toHaveBeenCalled();
  expect(m.after).not.toHaveBeenCalled();
};

it("lists every route file", () => {
  const files = readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /(^|\/)route\.ts$/.test(file))
    .map((file) => file.replace(/\/?route\.ts$/, ""));
  expect(files.sort()).toEqual(CASES.map((c) => c.at).sort());
});

describe.each(CASES.map((c) => [label(c), c] as const))("%s", (_name, c) => {
  it("passes the verified member and nothing else to the service", async () => {
    const res = await send(c);
    expect(res.status).toBe(200);
    expect(m.service[c.service]).toHaveBeenCalledTimes(1);
    expect(m.service[c.service]).toHaveBeenCalledWith({ userId: USER, settings }, ...c.args);
    expect(m.settings).toHaveBeenCalledTimes(1);
    if (isPicture(c)) {
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("cache-control")).toBe("private, no-store");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("cross-origin-resource-policy")).toBe("same-origin");
      expect(await res.arrayBuffer()).toEqual(PNG);
    } else {
      expect(await bodyOf(res)).toEqual({ ok: true, data: change });
    }
  });

  it("is a room that does not exist when the feature is off, whoever asks", async () => {
    m.service[c.service].mockResolvedValue(refuse("room_closed"));
    const missing = await (await send(c)).text();
    vi.clearAllMocks();
    settings.feature.enabled = false;
    m.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await send(c, { headers: {} });
    expect(res.status).toBe(404);
    expect(await res.text()).toBe(missing);
    expect(m.getUser).not.toHaveBeenCalled();
    untouched();
  });

  it("refuses a signed out caller, and says so apart from a failed check", async () => {
    m.getUser.mockResolvedValue({ data: { user: null }, error: null });
    const res = await send(c);
    expect(res.status).toBe(401);
    expect(await bodyOf(res)).toMatchObject({ code: "signed_out" });
    m.getUser.mockResolvedValue({ data: { user: null }, error: { status: 500, message: "down" } });
    const unchecked = await send(c);
    expect(unchecked.status).toBe(503);
    expect(await bodyOf(unchecked)).toMatchObject({ code: "session_unchecked" });
    expect(m.suspended).not.toHaveBeenCalled();
    untouched();
  });

  it("refuses a suspended account", async () => {
    m.suspended.mockResolvedValue(Response.json({ code: "suspended" }, { status: 403 }));
    const res = await send(c, { headers: {} });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ code: "suspended" });
    untouched();
  });

  it.skipIf(isPicture(c))("refuses a request from another site", async () => {
    const res = await send(c, { headers: { origin: "https://elsewhere.test" } });
    expect(res.status).toBe(403);
    expect(await bodyOf(res)).toMatchObject({ code: "bad_origin" });
    untouched();
  });

  it.skipIf(c.body === undefined)("refuses a body that is not in the right form", async () => {
    const over = `{"x":"${"y".repeat(33_000)}"}`;
    const sends: Sent[] = [
      ...(c.bad ?? []).map((body) => ({ raw: JSON.stringify(body) })),
      { raw: "{" },
      { raw: over },
      { body: { ...(c.body as object), userId: UUID } },
      { body: { ...(c.body as object), user_id: UUID } },
    ];
    for (const sent of sends) {
      const res = await send(c, sent);
      expect(res.status, JSON.stringify(sent).slice(0, 120)).toBe(400);
      expect(await bodyOf(res)).toMatchObject({ ok: false, code: "invalid_input" });
    }
    untouched();
  });

  it("answers each refusal in the service's own words", async () => {
    const statuses: Partial<Record<RefusalCode, number>> = {
      invalid_input: 400, name_needed: 400, not_owner: 403, not_your_seat: 403, boards_members_only: 403,
      rate_limited: 429, create_limit: 429, failed: 503, pick_moved: 409, player_taken: 409, room_paused: 409, room_complete: 409,
      seat_taken: 409, too_many_rooms: 409, board_not_found: 409,
    };
    for (const [code, status] of Object.entries(statuses) as [RefusalCode, number][]) {
      const refusal = refuse(code);
      m.service[c.service].mockResolvedValue(refusal);
      const res = await send(c);
      expect(res.status, code).toBe(status);
      expect(await bodyOf(res)).toEqual({ ok: false, error: refusal.message, code });
    }
    expect(m.after).not.toHaveBeenCalled();
  });

  it("gives one answer for no room, a closed room and a room the member may not see", async () => {
    const answers = new Set<string>();
    for (const code of ["room_closed", "drafters_only", "removed_by_owner", "feature_off"] as const) {
      m.service[c.service].mockResolvedValue(refuse(code));
      const res = await send(c);
      expect(res.status).toBe(404);
      answers.add(await res.text());
    }
    expect(answers.size).toBe(1);
  });

  it("hides anything thrown", async () => {
    m.service[c.service].mockRejectedValue(new Error("relation mock_draft_rooms does not exist"));
    const res = await send(c);
    expect(res.status).toBe(503);
    expect(await bodyOf(res)).toEqual({ ok: false, error: refuse("failed").message, code: "failed" });
    m.settings.mockRejectedValue(new Error("secret"));
    // Not a 404: that would tell a browser in a live draft that its room is gone.
    expect((await send(c)).status).toBe(503);
  });

  it(c.ticks ? "moves the draft on after the answer" : "starts no other work", async () => {
    await send(c);
    if (!c.ticks) return expect(m.after).not.toHaveBeenCalled();
    expect(m.after).toHaveBeenCalledTimes(1);
    expect(m.service.tickRoom).not.toHaveBeenCalled();
    await m.after.mock.calls[0][0]();
    expect(m.service.tickRoom).toHaveBeenCalledWith({ userId: USER, settings }, CODE, {
      waitForDue: true, ownChange: true,
    });
  });
});

it("passes on the room, the settings to fix and the open rooms", async () => {
  const [create] = CASES;
  const figures = { version: 7, status: "live" as const, currentPickNo: 5, deadlineAt: null, pausedRemainingMs: null };
  const errors = [{ field: "teams" as const, message: "Teams must be 10, 12, 14 or 16." }];
  const openRooms = [{ code: CODE, name: "Mine" }];
  m.service.createRoom.mockResolvedValue(refuse("too_many_rooms", { room: figures, errors, openRooms }));
  expect(await bodyOf(await send(create))).toMatchObject({ room: figures, errors, openRooms });
});

it("takes an empty body where a route needs none", async () => {
  const pause = CASES.find((c) => c.service === "pauseRoom")!;
  expect((await send(pause, { raw: "" })).status).toBe(200);
});

it("logs a draft that could not be moved on, and nothing about who asked", async () => {
  await send(CASES.find((c) => c.service === "leaveSeat")!);
  m.service.tickRoom.mockResolvedValue(refuse("pick_moved"));
  await m.after.mock.calls[0][0]();
  expect(console.error).not.toHaveBeenCalled();
  m.service.tickRoom.mockResolvedValue(refuse("failed"));
  await m.after.mock.calls[0][0]();
  expect(vi.mocked(console.error).mock.calls).toEqual([["[mock draft] draft not moved on"]]);
});

it("holds a full queue", async () => {
  const queue = CASES.find((c) => c.service === "setQueue")!;
  expect((await send(queue, { body: { queue: Array(500).fill(ENTRY) } })).status).toBe(200);
});
