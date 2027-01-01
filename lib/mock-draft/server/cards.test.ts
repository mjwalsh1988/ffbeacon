import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";
import { buildSyntheticPool } from "../test-fixtures";
import type { PlayerEntry } from "../types";
import { callerFor, CODE, MEMBER, OWNER, personIn, ROOM_ID, roomDatabase, seatRow, viewRow, WATCHER } from "./test-client";

type Row = Record<string, unknown>;

const m = vi.hoisted(() => ({
  client: null as unknown,
  claim: vi.fn(),
  permission: vi.fn(),
  access: vi.fn(),
  suspended: vi.fn(),
  mine: vi.fn(),
  offered: vi.fn(),
  reader: vi.fn(),
  adWindow: vi.fn(),
  download: vi.fn(),
  bonus: 0,
  adpDate: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => m.client }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: m.claim }));
vi.mock("@/lib/permissions/check", () => ({
  hasPermissionForUser: m.permission,
  resolveMemberBadge: async () => ({ style: "tag_violet", label: "Staff" }),
}));
vi.mock("@/lib/membership/access", () => ({ readFeatureAccessForUser: m.access }));
vi.mock("@/lib/account-tracking/suspension", () => ({ isAccountSuspended: m.suspended }));
vi.mock("@/lib/nfl-season", () => ({ currentNflSeason: () => "2026" }));
vi.mock("../public-boards", () => ({ listPublishedBoards: m.offered }));
vi.mock("@/lib/ranking-boards/load-board", async (original) => ({
  ...(await original<typeof import("@/lib/ranking-boards/load-board")>()),
  listBoardsForUser: m.mine,
}));
vi.mock("@/lib/membership/ad-state", () => ({ loadAdReader: m.reader, loadAdWindow: m.adWindow }));
vi.mock("../pool-loader", () => ({
  readPoolAdpDate: m.adpDate,
  createPoolLoaders: () => ({
    loadFormatRows: async () => [
      {
        slug: "dynasty-ppr-sflex", displayName: "Superflex", leagueType: "dynasty", scoringType: "ppr", isActive: true,
        isSuperflex: true, tePremiumBonus: m.bonus, displayOrder: 1,
      },
    ],
    loadSupportedFormatSlugs: async () => null,
  }),
}));

import { readBoardChoices } from "./board-choices";
import { readMemberAvatar, readMemberCard } from "./member-card";
import { readPlayerCard } from "./player-card";
import { forgetPool } from "./room-pool";

const KEY = "cccccccc-0000-4000-8000-000000000001";
const member = callerFor(MEMBER);
let db: ReturnType<typeof roomDatabase>;

/** The shared fixture has no in, gt, storage or join date. */
function setUp(room: Row = {}) {
  db = roomDatabase(room);
  const base = db.client as unknown as { from: (table: string) => Row; rpc: unknown };
  m.client = {
    ...base,
    rpc: base.rpc,
    auth: {
      admin: {
        getUserById: async (id: string) =>
          db.broken.has("auth")
            ? { data: { user: null }, error: { status: 500, message: "down" } }
            : {
                data: {
                  user: { id, email: "olive@secret.test", created_at: "2026-03-01T02:00:00Z", user_metadata: { display_name: db.names[id] } },
                },
                error: null,
              },
      },
    },
    storage: { from: () => ({ download: m.download }) },
    from: (table: string) => {
      const builder = base.from(table) as Record<string, unknown> & { then: unknown };
      const extra: ((row: Row) => boolean)[] = [];
      const add = (keep: (row: Row) => boolean) => {
        extra.push(keep);
        return builder;
      };
      const then = builder.then as (ok: (v: { data: unknown }) => unknown, no: (e: unknown) => unknown) => unknown;
      return Object.assign(builder, {
        in: (column: string, values: unknown[]) => add((row) => values.includes(row[column])),
        gt: (column: string, value: number) => add((row) => (row[column] as number) > value),
        then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
          then(
            (answer) =>
              ok(
                Array.isArray(answer.data)
                  ? { ...answer, data: (answer.data as Row[]).filter((row) => extra.every((keep) => keep(row))) }
                  : answer,
              ),
            no,
          ),
      });
    },
  };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.claim.mockReset().mockResolvedValue(true);
  m.permission.mockReset().mockResolvedValue(false);
  m.access.mockReset().mockResolvedValue("yes");
  m.suspended.mockReset().mockResolvedValue(false);
  m.mine.mockReset().mockResolvedValue([]);
  m.offered.mockReset().mockResolvedValue([]);
  m.download.mockReset();
  m.reader.mockReset().mockResolvedValue("sell");
  m.adWindow.mockReset().mockResolvedValue({ state: "on", startDate: "x" });
  m.bonus = 0;
  bustMemo("mock-draft");
  forgetPool(ROOM_ID);
  setUp();
});
afterEach(() => void vi.restoreAllMocks());

describe("readMemberCard", () => {
  const prefs = (userId: string, extra: Row = {}) => ({
    user_id: userId, first_name: "Oliveira", last_name: "Secretname", bio: " Likes tight ends. ",
    avatar_path: `${userId}/avatar-1.png`, sleeper_username: "hidden", ...extra,
  });

  it("holds the allowed fields only, and no account id", async () => {
    db.tables.user_preferences = [prefs(OWNER)];
    const card = await readMemberCard(member, CODE, "1");
    expect(card).toEqual({
      ok: true,
      data: {
        name: "Olive", badge: null, avatarUrl: `/api/mock-draft/${CODE}/member/1/avatar`,
        // The evening of February 28 in New York.
        memberSince: "February 2026", bio: "Likes tight ends.", seat: 1, memberKey: null,
      },
    });
    expect(JSON.stringify(card)).not.toMatch(new RegExp(`${OWNER}|secret|Oliveira|hidden|avatar-1`, "i"));
  });

  it("finds a watcher by their key in this room only", async () => {
    db.names[WATCHER] = "Wes";
    db.tables.mock_draft_member_views = [viewRow({ member_id: WATCHER, member_key: KEY })];
    db.tables.user_preferences = [prefs(WATCHER, { avatar_path: null, bio: null })];
    expect(await readMemberCard(member, CODE, KEY)).toMatchObject({
      data: { name: "Wes", badge: { label: "Staff" }, seat: null, avatarUrl: null, bio: null },
    });
    db.tables.mock_draft_member_views[0].room_id = "another room";
    expect(await readMemberCard(member, CODE, KEY)).toMatchObject({ ok: false, code: "seat_empty" });
  });

  it("gives a seat's room key to the owner and chat moderators only", async () => {
    db.tables.mock_draft_member_views = [viewRow({ member_id: MEMBER, member_key: KEY })];
    expect(await readMemberCard(callerFor(OWNER), CODE, "2")).toMatchObject({ data: { seat: 2, memberKey: KEY } });
    expect(await readMemberCard(callerFor(WATCHER), CODE, "2")).toMatchObject({ data: { memberKey: null } });
    m.permission.mockImplementation(async (_: string, key: string) => key === "mock_draft.moderate_chat");
    expect(await readMemberCard(callerFor(WATCHER), CODE, "2")).toMatchObject({ data: { memberKey: KEY } });
    // Whoever asked by key has it already.
    m.permission.mockResolvedValue(false);
    expect(await readMemberCard(callerFor(WATCHER), CODE, KEY)).toMatchObject({ data: { seat: 2, memberKey: KEY } });
    db.broken.add("mock_draft_member_views");
    expect(await readMemberCard(callerFor(OWNER), CODE, "2")).toMatchObject({ code: "failed" });
  });

  it("gives a neutral name to a watcher with none, or one that is blocked", async () => {
    db.tables.mock_draft_member_views = [viewRow({ member_id: WATCHER, member_key: KEY })];
    expect(await readMemberCard(member, CODE, KEY)).toMatchObject({ data: { name: expect.stringMatching(/^Scout-/) } });
    db.names[WATCHER] = "Darn Wes";
    db.tables.user_preferences = [prefs(WATCHER, { bio: "darn it" })];
    const strict = callerFor(MEMBER);
    strict.settings.blockedWords = ["darn"];
    expect(await readMemberCard(strict, CODE, KEY)).toMatchObject({
      data: { name: expect.stringMatching(/^Scout-/), bio: null },
    });
  });

  it("has no card for a computer team or a seat that is not there", async () => {
    expect(await readMemberCard(member, CODE, "3")).toMatchObject({ code: "seat_empty" });
    expect(await readMemberCard(member, CODE, "11")).toMatchObject({ code: "seat_empty" });
  });

  it("still names a seat whose account is gone", async () => {
    setUp({ status: "complete" });
    db.tables.mock_draft_seats[3] = seatRow(4, { is_computer: false });
    expect(await readMemberCard(member, CODE, "4")).toEqual({
      ok: true,
      data: { name: "Former member", badge: null, avatarUrl: null, memberSince: null, bio: null, seat: 4, memberKey: null },
    });
  });

  it("refuses junk before it uses a slot, and never takes an account id", async () => {
    for (const bad of ["0", "17", "01", "x", "", undefined, 2, `${KEY}/..`]) {
      expect(await readMemberCard(member, CODE, bad)).toMatchObject({ code: "invalid_input" });
    }
    expect(m.claim).not.toHaveBeenCalled();
    expect(await readMemberCard(member, CODE, OWNER)).toMatchObject({ code: "seat_empty" });
  });

  it("follows the room's rules and the limit", async () => {
    setUp({ watch: "seated" });
    expect(await readMemberCard(callerFor(WATCHER), CODE, "1")).toMatchObject({ code: "drafters_only" });
    m.claim.mockResolvedValue(false);
    expect(await readMemberCard(member, CODE, "1")).toMatchObject({ code: "rate_limited" });
  });

  it("does not show a failed read as an empty card", async () => {
    db.broken.add("user_preferences");
    expect(await readMemberCard(member, CODE, "1")).toMatchObject({ code: "failed" });
    db.broken.clear();
    db.broken.add("auth");
    expect(await readMemberCard(member, CODE, "1")).toMatchObject({ code: "failed" });
  });
});

describe("a suspended member", () => {
  it("answers like someone with no bio and no picture", async () => {
    db.tables.user_preferences = [{ user_id: OWNER, bio: "Abuse", avatar_path: `${OWNER}/avatar-1.png` }];
    m.suspended.mockImplementation(async (id: string) => id === OWNER);
    const card = await readMemberCard(member, CODE, "1");
    expect(card).toEqual({
      ok: true,
      data: { name: "Olive", badge: null, avatarUrl: null, memberSince: "February 2026", bio: null, seat: 1, memberKey: null },
    });
    db.tables.user_preferences = [{ user_id: OWNER, bio: null, avatar_path: null }];
    m.suspended.mockResolvedValue(false);
    expect(await readMemberCard(member, CODE, "1")).toEqual(card);
  });

  it("has no picture served", async () => {
    db.tables.user_preferences = [{ user_id: OWNER, avatar_path: `${OWNER}/avatar-1.png` }];
    m.suspended.mockResolvedValue(true);
    expect(await readMemberAvatar(member, CODE, "1")).toMatchObject({ code: "seat_empty" });
    expect(m.suspended.mock.calls[0][0]).toBe(OWNER);
    expect(m.download).not.toHaveBeenCalled();
  });
});

describe("readMemberAvatar", () => {
  const file = (hex: string) => ({ data: new Blob([Buffer.from(hex, "hex")]), error: null });
  const webp = "52494646000000005745425056503820";
  const path = (value: string | null) => (db.tables.user_preferences = [{ user_id: OWNER, avatar_path: value }]);

  it("reads the member's own file and works out its type from the bytes", async () => {
    path(`${OWNER}/avatar-1.webp`);
    m.download.mockResolvedValue(file(webp));
    expect(await readMemberAvatar(member, CODE, "1")).toMatchObject({ ok: true, data: { type: "image/webp" } });
    expect(m.download).toHaveBeenCalledWith(`${OWNER}/avatar-1.webp`);
    for (const [hex, type] of [["89504e470d0a1a0a", "image/png"], ["ffd8ffe000104a46", "image/jpeg"], ["474946383961", "image/gif"]]) {
      m.download.mockResolvedValue(file(hex));
      expect(await readMemberAvatar(member, CODE, "1")).toMatchObject({ data: { type } });
    }
  });

  it("serves nothing that is not a picture", async () => {
    path(`${OWNER}/avatar-1.png`);
    m.download.mockResolvedValue(file(Buffer.from("<svg onload=1>").toString("hex")));
    expect(await readMemberAvatar(member, CODE, "1")).toMatchObject({ code: "seat_empty" });
  });

  it("never reads outside the member's folder", async () => {
    for (const bad of [null, `${MEMBER}/avatar-1.png`, `${OWNER}/../${MEMBER}/a.png`, `${OWNER}/..`, `${OWNER}/a/b.png`]) {
      path(bad);
      expect(await readMemberAvatar(member, CODE, "1")).toMatchObject({ code: "seat_empty" });
    }
    expect(m.download).not.toHaveBeenCalled();
  });

  it("answers no picture for a file that has been removed", async () => {
    path(`${OWNER}/avatar-1.png`);
    for (const error of [{ status: 404 }, { statusCode: "404" }, { status: 400, statusCode: 404 }]) {
      m.download.mockResolvedValue({ data: null, error: { message: "Object not found", ...error } });
      expect(await readMemberAvatar(member, CODE, "1")).toMatchObject({ code: "seat_empty" });
    }
    expect(console.error).not.toHaveBeenCalled();
  });

  it("serves nothing bigger than the bucket takes", async () => {
    path(`${OWNER}/avatar-1.webp`);
    const big = Buffer.concat([Buffer.from(webp, "hex"), Buffer.alloc(524_288)]);
    m.download.mockResolvedValue({ data: new Blob([big]), error: null });
    expect(await readMemberAvatar(member, CODE, "1")).toMatchObject({ code: "seat_empty" });
  });

  it("keeps a failed read apart from no picture", async () => {
    path(`${OWNER}/avatar-1.png`);
    m.download.mockResolvedValue({ data: null, error: { message: "down" } });
    expect(await readMemberAvatar(member, CODE, "1")).toMatchObject({ code: "failed" });
  });
});

describe("readPlayerCard", () => {
  let entry: PlayerEntry;
  const finish = (season: number, extra: Row = {}) => ({
    player_id: entry.playerId, scoring: "pts_ppr", season, position: entry.position, finish: 3, total_points: 200, ...extra,
  });
  const game = (season: number, extra: Row = {}) => ({
    id: `${season}-1`, player_id: entry.playerId, season, season_type: "regular", gp: 1, rec: 5,
    pts_ppr: 10, pts_half_ppr: 8, pts_std: 5, ...extra,
  });

  function withPlayer(position: "WR" | "TE", extra: Partial<PlayerEntry> = {}, room: Row = {}) {
    setUp(room);
    forgetPool(ROOM_ID);
    const found = buildSyntheticPool().find((e): e is PlayerEntry => e.kind === "player" && e.position === position)!;
    entry = {
      ...found, playerId: "dddddddd-0000-4000-8000-000000000001", isRookie: false,
      stats: { season: 2026, positionFinish: 1, pointsPerGame: 1, totalPoints: 1, beatRate: 0.62, gradedWeeks: 41, missingReason: null },
      ...extra,
    };
    db.tables.mock_draft_room_pools = [
      { room_id: ROOM_ID, pool: [entry], projection_source: "room-source", adp_as_of: null, captured_at: "x" },
    ];
    db.tables.players = [{ id: entry.playerId, slug: "a-player", years_experience: 1 }];
    db.tables.player_positional_finishes = [];
    db.tables.player_stats = [];
  }

  it("gives three seasons at most, from the pool's season back to his first", async () => {
    withPlayer("WR");
    db.tables.player_positional_finishes = [finish(2026), finish(2023)];
    db.tables.player_stats = [game(2026, { gp: 16 }), game(2024, { gp: 0 }), game(2026, { id: "p", season_type: "post" })];
    expect(await readPlayerCard(member, CODE, entry.playerId)).toEqual({
      ok: true,
      data: {
        slug: "a-player", seasonNumber: 2, projectedWeeks: 41,
        pastSeasons: [
          { season: 2026, games: 16, points: 200, pointsPerGame: 12.5, finish: 3 },
          { season: 2025, games: 0, points: null, pointsPerGame: null, finish: null },
        ],
      },
    });
  });

  it("counts the weeks frozen with the beat rate, not the grades as they are now", async () => {
    withPlayer("WR");
    db.tables.player_projection_accuracy = [{ player_id: entry.playerId, weeks_played: 42 }];
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({ data: { projectedWeeks: 41 } });
    // Another room froze another count. The kept card must not carry the first one over.
    db.tables.mock_draft_room_pools[0].pool = [{ ...entry, stats: { ...entry.stats!, gradedWeeks: 42 } }];
    forgetPool(ROOM_ID);
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({ data: { projectedWeeks: 42 } });
  });

  it("has no week count when the pool froze none", async () => {
    withPlayer("WR", { stats: null });
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({ data: { projectedWeeks: null } });
  });

  it("is empty for a rookie who has not played, and shows the games of one who has", async () => {
    withPlayer("WR", { isRookie: true });
    db.tables.players[0].years_experience = 0;
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({ data: { seasonNumber: 1, pastSeasons: [] } });
    bustMemo("mock-draft-player-card");
    db.tables.player_stats = [game(2026)];
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({ data: { pastSeasons: [{ games: 1 }] } });
  });

  it("counts a played game with no points as zero", async () => {
    withPlayer("WR");
    db.tables.player_stats = [game(2026, { pts_ppr: null }), game(2026, { id: "2", pts_ppr: 4 })];
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({
      data: { pastSeasons: [{ season: 2026, games: 2, points: 4, pointsPerGame: 2, finish: null }, { season: 2025 }] },
    });
  });

  it("ranks tight ends again when the format pays them more per catch", async () => {
    m.bonus = 0.5;
    withPlayer("TE");
    const other = { player_id: "other", position: "TE", finish: 1, total_points: 210 };
    db.tables.player_positional_finishes = [finish(2026, { finish: 2, total_points: 200 }), finish(2026, other)];
    db.tables.player_stats = [game(2026, { rec: 40 }), game(2026, { id: "o", player_id: "other", rec: 4 })];
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({
      data: { pastSeasons: [{ season: 2026, points: 220, finish: 1 }, { season: 2025 }] },
    });
  });

  it("keeps no failed read", async () => {
    withPlayer("WR");
    db.broken.add("player_stats");
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({ code: "failed" });
    db.broken.clear();
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({ ok: true });
  });

  it("refuses junk, a player outside the pool, and a room with no pool", async () => {
    withPlayer("WR");
    for (const bad of ["1", undefined, "r:2027", `${entry.playerId}x`]) {
      expect(await readPlayerCard(member, CODE, bad)).toMatchObject({ code: "invalid_input" });
    }
    expect(m.claim).not.toHaveBeenCalled();
    expect(await readPlayerCard(member, CODE, OWNER)).toMatchObject({ code: "entry_not_in_room" });
    withPlayer("WR", {}, { status: "complete" });
    expect(await readPlayerCard(member, CODE, entry.playerId)).toMatchObject({ code: "room_complete" });
  });
});

describe("readBoardChoices", () => {
  beforeEach(() => {
    m.adpDate.mockReset().mockResolvedValue({ date: "2026-12-02", changed: true });
  });
  const adpDates = { "dynasty-ppr-sflex": { date: "2026-12-02", changed: true } };

  it("sends each offered format's ADP date, apart from no date and a failed read", async () => {
    m.access.mockResolvedValue("no");
    expect(await readBoardChoices(member)).toMatchObject({ data: { adpDates } });
    m.adpDate.mockResolvedValue(null);
    expect(await readBoardChoices(member)).toMatchObject({ data: { adpDates: {} } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.adpDate.mockRejectedValue(new Error("down"));
    const failed = await readBoardChoices(member);
    expect(failed.ok && failed.data.adpDates).toEqual({ "dynasty-ppr-sflex": null });
  });

  const offered = {
    boardId: "b2", label: "Michael's Rankings", publisherName: "Michael", publisherBadge: null, formatName: "1QB",
    changedAt: "2026-12-01T00:00:00Z",
  };
  const board = {
    id: "b1", name: "Mine", scope: "overall", includesDefenders: false, updatedAt: "2026-12-02T00:00:00Z",
    format: { slug: "dynasty-ppr-sflex", displayName: "Superflex" }, playerCount: 200,
  };

  it("lists both kinds, with size, format and a note about positions only", async () => {
    m.mine.mockResolvedValue([board]);
    m.offered.mockResolvedValue([offered, { ...offered, boardId: "deleted" }]);
    db.tables.user_ranking_boards = [
      {
        id: "b2", user_id: OWNER, scope: "RB", includes_defenders: false,
        format_configs: { slug: "dynasty-ppr-std", display_name: "1QB" }, user_ranking_board_players: [{ count: 60 }],
      },
    ];
    const result = await readBoardChoices(member);
    expect(result).toEqual({
      ok: true,
      data: {
        boardOffer: "member",
        boardsProblem: null,
        adpDates,
        myBoards: [
          {
            boardId: "b1", name: "Mine", formatSlug: "dynasty-ppr-sflex", formatName: "Superflex", scope: "overall", includesDefenders: false,
            playerCount: 200, updatedAt: "2026-12-02T00:00:00Z", mismatch: null,
          },
        ],
        staffBoards: [
          {
            boardId: "b2", name: "Michael's Rankings", formatSlug: "dynasty-ppr-std", formatName: "1QB", scope: "RB", includesDefenders: false,
            playerCount: 60, updatedAt: "2026-12-01T00:00:00Z", mismatch: "Ranks only running backs",
            publisher: { name: "Michael", badge: null },
          },
        ],
      },
    });
    expect(m.mine).toHaveBeenCalledWith(MEMBER, m.client);
    expect(JSON.stringify(result)).not.toContain(OWNER);
  });

  it("says what to offer a member without access, and reads no boards", async () => {
    m.access.mockResolvedValue("no");
    const offer = async () => {
      const result = await readBoardChoices(member);
      expect(result).toMatchObject({ ok: true, data: { myBoards: null, staffBoards: null, boardsProblem: null } });
      return result.ok && result.data.boardOffer;
    };
    expect(await offer()).toBe("buy");
    expect(m.adWindow).toHaveBeenCalledWith(expect.any(Date), "mock-draft-boards");
    for (const [reader, state] of [["member", "membership"], ["pending", "membership"], [null, "none"]]) {
      m.reader.mockResolvedValue(reader);
      expect(await offer()).toBe(state);
    }
    m.reader.mockResolvedValue("sell");
    m.adWindow.mockResolvedValue(null);
    expect(await offer()).toBe("none");
    expect(m.mine).not.toHaveBeenCalled();
    expect(m.offered).not.toHaveBeenCalled();
  });

  it("lets a role that may publish boards in", async () => {
    m.access.mockResolvedValue("no");
    m.permission.mockImplementation(async (_id, key) => key === "mock_draft.publish_board");
    expect(await readBoardChoices(member)).toMatchObject({ data: { boardOffer: "member", myBoards: [] } });
  });

  it("never sells a membership on a failed check, or shows a failed read as no boards", async () => {
    m.access.mockResolvedValue("unknown");
    expect(await readBoardChoices(member)).toEqual({
      ok: true,
      data: {
        boardOffer: "unknown", myBoards: null, staffBoards: null,
        boardsProblem: "Your boards could not be read. Try again later.",
        adpDates,
      },
    });
    expect(m.reader).not.toHaveBeenCalled();
    m.access.mockResolvedValue("yes");
    m.offered.mockRejectedValue(new Error("down"));
    expect(await readBoardChoices(member)).toMatchObject({ code: "failed" });
  });

  it("claims its own limit, apart from choosing a board", async () => {
    await readBoardChoices(member);
    expect(m.claim.mock.calls[0][0]).toMatchObject({ bucket: "mock-draft-boards", max: 20, windowSeconds: 60 });
  });

  it("refuses a spent limit", async () => {
    m.claim.mockResolvedValue(false);
    expect(await readBoardChoices(member)).toMatchObject({ code: "rate_limited" });
  });
});

it("a seat taken by a person is found by its number", async () => {
  db.tables.mock_draft_seats[4] = personIn(5, WATCHER, "Wes", { badge_style: "tag_violet", badge_label: "Staff" });
  expect(await readMemberCard(member, CODE, "5")).toMatchObject({
    data: { name: "Wes", seat: 5, badge: { style: "tag_violet", label: "Staff" } },
  });
});
