/**
 * What really leaves each route, with the real room service behind it and only the
 * database, the account service and other sites' features stood in for.
 */

import { readdirSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { forgetPool } from "@/lib/mock-draft/server/room-pool";
import {
  answer, callerFor, CODE, type FakeDatabase, MEMBER, OWNER, personIn, ROOM_ID, roomDatabase, seatRow, viewRow,
  WATCHER,
} from "@/lib/mock-draft/server/test-client";
import { buildSyntheticPool } from "@/lib/mock-draft/test-fixtures";
import type { PlayerEntry } from "@/lib/mock-draft/types";

const m = vi.hoisted(() => ({ client: null as unknown, userId: "" }));

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: vi.fn(),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => m.client }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => m.client,
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: m.userId } }, error: null }) },
  }),
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedJson: async () => null }));
vi.mock("@/lib/account-tracking/suspension", () => ({ isAccountSuspended: async () => false }));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  requireMockDraftSettings: async () => callerFor(MEMBER).settings,
}));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: async () => true }));
vi.mock("@/lib/permissions/check", () => ({
  hasPermissionForUser: async () => false,
  resolveMemberBadge: async () => null,
  resolveMemberBadges: async () => new Map(),
}));
vi.mock("@/lib/membership/access", () => ({ readFeatureAccessForUser: async () => "yes" }));
vi.mock("@/lib/injury-history/read", () => ({ readPlayerInjuries: async () => new Map() }));
vi.mock("@/lib/mock-draft/pool-loader", async () => {
  const { buildSyntheticPool: build } = await import("@/lib/mock-draft/test-fixtures");
  return {
    resolvePoolProjectionSource: async () => "test-source",
    readShortInjuriesHeal: async () => false,
    readPoolAdpDate: async () => ({ date: "2026-12-02", changed: true }),
    createPoolLoaders: () => ({
      loadFormatRows: async () => [
        {
          slug: "dynasty-ppr-sflex", displayName: "Superflex", leagueType: "dynasty", scoringType: "ppr", isActive: true,
          isSuperflex: true, tePremiumBonus: 0, displayOrder: 1,
        },
      ],
      loadSupportedFormatSlugs: async () => null,
      loadPlayers: async () => ({ players: build().filter((entry) => entry.kind === "player"), adpAsOf: null }),
      loadRookiePicks: async () => [],
    }),
  };
});

const OTHERS_PLAYER = "p:eeeeeeee-0000-4000-8000-000000000001";
const OTHERS_BOARD = "ffffffff-0000-4000-8000-000000000001";
const OTHERS_KEY = "cccccccc-0000-4000-8000-000000000002";
const MY_BOARD = "dddddddd-0000-4000-8000-000000000009";
/** On the chat lines, which everyone in the room may read. */
const SENDER_KEY = "cccccccc-0000-4000-8000-000000000004";
const OWNERS_LINE = "abababab-0000-4000-8000-000000000001";
const MEMBERS_LINE = "abababab-0000-4000-8000-000000000002";
const EMAIL = "olive@secret.test";
/** The storage path holds the account id, and this file name. */
const FILE = "avatar-secret-1.png";

const pool = buildSyntheticPool();
const player = pool.find((entry): entry is PlayerEntry => entry.kind === "player")!;

type Row = Record<string, unknown>;

let db: FakeDatabase;

/** The shared fixture has no in, gt, storage, email or join date. */
function setUp(room: Row = {}) {
  db = roomDatabase(room);
  Object.assign(db.tables, {
    mock_draft_member_views: [
      viewRow({ member_id: OWNER, member_key: OTHERS_KEY, queue: [OTHERS_PLAYER], order_board_id: OTHERS_BOARD }),
    ],
    mock_draft_messages: [
      { id: OWNERS_LINE, sender_id: OWNER, sender_seat: 1, sender_name: "Olive", body: "Good luck" },
      { id: MEMBERS_LINE, sender_id: MEMBER, sender_seat: 2, sender_name: "Max", body: "You too" },
    ].map((line) => ({
      ...line, room_id: ROOM_ID, is_system: false, sender_key: SENDER_KEY, badge_style: null, badge_label: null,
      created_at: "2026-12-31T00:00:00+00:00", removed_at: null,
    })),
    mock_draft_mutes: [
      { room_id: ROOM_ID, member_id: WATCHER, member_key: SENDER_KEY, muted_by: OWNER, created_at: "2026-12-31T00:00:00Z" },
    ],
    mock_draft_message_reports: [],
    mock_draft_room_pools: [
      { room_id: ROOM_ID, pool, projection_source: "test-source", adp_as_of: null, captured_at: "x" },
    ],
    user_preferences: [OWNER, MEMBER].map((id) => ({
      user_id: id, first_name: null, last_name: null, bio: "Likes tight ends.", avatar_path: `${id}/${FILE}`,
    })),
    players: [{ id: player.playerId, slug: "a-player", years_experience: 1 }],
    user_roles: [{ user_id: OWNER, roles: { role_permissions: [{ permission_key: "mock_draft.publish_board" }] } }],
    mock_draft_public_boards: [
      {
        board_id: OTHERS_BOARD, publisher_id: OWNER, label: "Staff list",
        user_ranking_boards: { user_id: OWNER, updated_at: "2026-12-01T00:00:00Z", format_configs: null },
      },
    ],
    user_ranking_boards: [
      { id: MY_BOARD, user_id: MEMBER, name: "Mine" },
      { id: OTHERS_BOARD, user_id: OWNER, name: "Theirs" },
    ].map((board) => ({
      ...board, scope: "overall", includes_defenders: false, updated_at: "2026-12-01T00:00:00Z", format_configs: null,
      tiers_enabled: false, tier_breaks: [], tier_labels: {}, user_ranking_board_players: [{ count: 1 }],
    })),
    user_ranking_board_players: [],
  });

  const rpc = [
    "heartbeat", "set_state", "edit_lobby", "claim_seat", "vacate_seat", "edit_seat", "order_seats", "set_autopick",
    "commit_pick", "change_pick", "remove_picks", "remove_message", "set_mute",
  ];
  for (const name of rpc) {
    // Fields the database never sends, to show that only the known ones are passed on.
    db.handlers[`mock_draft_${name}`] = () => answer("ok", { member_id: OWNER, owner_id: OWNER });
  }
  db.handlers.mock_draft_post_message = (args) => {
    db.tables.mock_draft_messages.push({
      id: args.p_message_id, room_id: ROOM_ID, is_system: false, sender_id: args.p_sender_id, sender_key: SENDER_KEY,
      sender_seat: 2, sender_name: args.p_sender_name, badge_style: null, badge_label: null, body: args.p_body,
      created_at: "2026-12-31T00:01:00+00:00", removed_at: null,
    });
    return answer("ok", { member_id: OWNER, owner_id: OWNER });
  };
  db.handlers.mock_draft_create_room = () => "ok";
  db.handlers.try_acquire_mock_draft_lease = () => "token";
  db.handlers.release_mock_draft_lease = () => true;

  const base = db.client as unknown as { from: (table: string) => Row; rpc: unknown };
  m.client = {
    rpc: base.rpc,
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: {
            user: { id, email: EMAIL, created_at: "2026-03-01T12:00:00Z", user_metadata: { display_name: db.names[id] } },
          },
          error: null,
        }),
      },
    },
    storage: {
      from: () => ({
        download: async () => ({ data: new Blob([Buffer.from("89504e470d0a1a0a", "hex")]), error: null }),
      }),
    },
    from: (table: string) => {
      const builder = base.from(table) as Row & { then: unknown };
      const extra: ((row: Row) => boolean)[] = [];
      const add = (keep: (row: Row) => boolean) => (extra.push(keep), builder);
      const then = builder.then as (ok: (v: { data: unknown }) => unknown, no: (e: unknown) => unknown) => unknown;
      return Object.assign(builder, {
        in: (column: string, values: unknown[]) => add((row) => values.includes(row[column])),
        gt: (column: string, value: number) => add((row) => (row[column] as number) > value),
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
          then(
            (found) =>
              ok(
                Array.isArray(found.data)
                  ? { ...found, data: (found.data as Row[]).filter((row) => extra.every((keep) => keep(row))) }
                  : found,
              ),
            no,
          ),
      });
    },
  };
}

beforeEach(() => {
  bustMemo("mock-draft");
  forgetPool(ROOM_ID);
});

interface Case {
  /** Folder under app/api/mock-draft. */
  at: string;
  as?: string;
  room?: Row;
  params?: Record<string, string>;
  /** Set for a POST. */
  body?: unknown;
}

const lobby = { status: "lobby", current_pick_no: null };
const paused = { status: "paused" };
const room = (at: string, extra: Partial<Case> = {}): Case => ({ at: at ? `[code]/${at}` : "[code]", ...extra });
const post = (at: string, body: unknown, extra: Partial<Case> = {}): Case => room(at, { body, ...extra });
const pick = { pickNo: 1, entryId: player.entryId };
const finished = {
  status: "complete", current_pick_no: null, completed_at: "2026-12-31T01:00:00Z",
  results: { resultsVersion: 3, grades: null, lineups: null, awards: null, steals: [] },
};

const CASES: Case[] = [
  { at: "", body: { teams: 10 } },
  { at: "boards" },
  { at: "mine", as: OWNER },
  room(""),
  room("pool"),
  room("player/[playerId]", { params: { playerId: player.playerId } }),
  room("member/[seatOrKey]", { params: { seatOrKey: "1" } }),
  room("member/[seatOrKey]/avatar", { params: { seatOrKey: "1" } }),
  post("heartbeat", {}),
  post("tick", {}),
  post("start", {}, { as: OWNER, room: lobby }),
  post("pause", {}, { as: OWNER }),
  post("resume", {}, { as: OWNER, room: paused }),
  post("close", {}, { as: OWNER }),
  post("reset-clock", {}, { as: OWNER }),
  post("live-settings", { cpuAutopick: false }, { as: OWNER, room: paused }),
  post("settings", { rounds: 15 }, { as: OWNER, room: lobby }),
  post("hand-over", { seat: 2, displayName: "Max" }, { as: OWNER }),
  post("pick", pick),
  post("pick/for-team", pick, { as: OWNER }),
  post("pick/computer", { pickNo: 1 }, { as: OWNER }),
  post("pick/change", pick, { as: OWNER }),
  post("pick/remove", { pickNo: 1 }, { as: OWNER }),
  post("pick/undo", { pickNo: 1 }, { as: OWNER }),
  post("pick/roll-back", { pickNo: 1 }, { as: OWNER }),
  post("seat/take", { seat: 3, displayName: "Wren" }, { as: WATCHER, room: lobby }),
  post("seat/leave", {}),
  post("seat/rename", { teamName: "Owls" }),
  post("seat/open", { seat: 2, displayName: "Max" }, { as: OWNER }),
  post("seat/autopick", { seat: 2, autopick: false }),
  post("seat/plan", { seat: 3, plan: "rebuild" }, { as: OWNER, room: lobby }),
  post("seat/order", { from: [2, 1] }, { as: OWNER, room: lobby }),
  post("queue", { queue: [player.entryId] }),
  post("order", { id: "staff_board", boardId: OTHERS_BOARD }),
  post("view", { picks: "off" }),
  post("chat", { messageId: "abababab-0000-4000-8000-000000000009", text: "Hello" }),
  post("chat/report", { messageId: OWNERS_LINE, reason: "Rude" }),
  post("chat/remove", { messageId: MEMBERS_LINE }, { as: OWNER }),
  post("chat/mute", { messageId: MEMBERS_LINE }, { as: OWNER }),
  post("chat/unmute", { messageId: MEMBERS_LINE }, { as: OWNER }),
  post("share", { name: "Owls" }, { room: finished }),
  post("share/off", {}, { room: finished }),
];

const root = path.join(process.cwd(), "app/api/mock-draft");

async function send(c: Case, code = CODE) {
  const route = (await import(/* @vite-ignore */ path.join(root, c.at, "route.ts"))) as Record<
    string,
    (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>
  >;
  const method = c.body === undefined ? "GET" : "POST";
  const req = new Request("http://test/x", {
    method,
    headers: { "x-requested-with": "ff-beacon" },
    ...(method === "POST" ? { body: JSON.stringify(c.body) } : {}),
  });
  return route[method](req, { params: Promise.resolve({ code, ...c.params }) });
}

function names(value: unknown): string[] {
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => [key, ...names(inner)]);
}

const PRIVATE = ["user_id", "userId", "email", "member_id", "memberId", "sender_id", "owner_id", "publisher_id", "publisherId"];

async function expectNothingPrivate(res: Response) {
  // The words are in the body, and a header must not carry them either.
  const text = await res.text();
  const all = text + JSON.stringify([...res.headers]);
  for (const secret of [OWNER, MEMBER, WATCHER, EMAIL, FILE, OTHERS_PLAYER, OTHERS_KEY]) {
    expect(all).not.toContain(secret);
  }
  if (res.headers.get("content-type")?.includes("json")) {
    const fields = names(JSON.parse(text));
    for (const field of PRIVATE) expect(fields).not.toContain(field);
  }
  return text;
}

it("walks every route", () => {
  const files = readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((file) => file.split(path.sep).join("/"))
    .filter((file) => /(^|\/)route\.ts$/.test(file))
    .map((file) => file.replace(/\/?route\.ts$/, ""));
  expect(files.sort()).toEqual(CASES.map((c) => c.at).sort());
});

describe.each(CASES.map((c) => [c.at || "create", c] as const))("%s", (_name, c) => {
  it("carries no account id, email, picture path or another member's queue", async () => {
    setUp(c.room);
    m.userId = c.as ?? MEMBER;
    const res = await send(c);
    // A refusal would prove nothing about the real answer.
    expect(res.status, await res.clone().text()).toBe(200);
    await expectNothingPrivate(res);
  });
});

it("carries none of it on a watcher's card either", async () => {
  setUp();
  db.tables.mock_draft_member_views.push(viewRow({ member_id: WATCHER, member_key: "cccccccc-0000-4000-8000-000000000003" }));
  db.tables.mock_draft_seats[3] = seatRow(4);
  db.tables.mock_draft_seats[4] = personIn(5, WATCHER, "Wes");
  m.userId = MEMBER;
  const res = await send(room("member/[seatOrKey]", { params: { seatOrKey: "cccccccc-0000-4000-8000-000000000003" } }));
  expect(res.status).toBe(200);
  await expectNothingPrivate(res);
});

it("lists a room owned by someone else with no trace of that account", async () => {
  // The filter reads the joined seat row, which the stand-in database does not join.
  setUp({ mock_draft_seats: { member_id: MEMBER } });
  m.userId = MEMBER;
  expect(await expectNothingPrivate(await send({ at: "mine" }))).toContain("Test room");
});

it("answers the ADP dates by format with the boards", async () => {
  setUp();
  m.userId = MEMBER;
  expect(await expectNothingPrivate(await send({ at: "boards" }))).toContain(
    '"adpDates":{"dynasty-ppr-sflex":{"date":"2026-12-02","changed":true}}',
  );
});

it("carries the chat line, and the words of the room", async () => {
  setUp();
  m.userId = MEMBER;
  expect(await expectNothingPrivate(await send(room("")))).toContain("Good luck");
});

it("tells who is muted to the owner only, by room key", async () => {
  setUp();
  m.userId = MEMBER;
  expect(await expectNothingPrivate(await send(room("")))).toContain('"mutedKeys":null');
  m.userId = OWNER;
  expect(await (await send(room(""))).text()).toContain(`"mutedKeys":["${SENDER_KEY}"]`);
});

it("answers someone the owner removed as if there were no room, on every route", async () => {
  // The two below name no room, so they have no removal to ask about.
  for (const c of CASES.filter((one) => one.at.startsWith("[code]"))) {
    setUp(c.room);
    for (const seat of db.tables.mock_draft_seats) {
      if (seat.member_id === MEMBER) Object.assign(seat, seatRow(seat.seat as number));
    }
    db.tables.mock_draft_removals = [{ room_id: ROOM_ID, member_id: MEMBER }];
    db.handlers.mock_draft_heartbeat = () => answer("removed_by_owner");
    m.userId = MEMBER;
    const removed = await send(c);
    expect(removed.status, c.at).toBe(404);
    expect(await removed.text(), c.at).toBe(await (await send(c, "zzzzzzzzzz")).text());
  }
});

it("answers a stranger to a drafters only room as if there were no room", async () => {
  setUp({ watch: "seated" });
  m.userId = WATCHER;
  const hidden = await send(room(""));
  const missing = await send(room(""), "zzzzzzzzzz");
  const malformed = await send(room(""), "nope");
  expect([hidden.status, missing.status, malformed.status]).toEqual([404, 404, 404]);
  const bodies = await Promise.all([hidden, missing, malformed].map((res) => res.text()));
  expect(new Set(bodies).size).toBe(1);
});
