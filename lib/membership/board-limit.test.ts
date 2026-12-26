/** Who can have how many ranking boards, in every state of the switch and the reader. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mergeMembershipSettings } from "./default-settings";

const h = vi.hoisted(() => ({
  premium: true,
  sales: true,
  startsOn: "2020-01-01",
  failSettings: false,
  lastGood: false,
  access: {} as Record<string, unknown>,
  reader: "sell" as string | null,
  count: 0 as number | null,
  rpc: vi.fn(async (..._args: unknown[]): Promise<{ data: string | null; error: { message: string } | null }> => ({
    data: "new",
    error: null,
  })),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ rpc: (...args: unknown[]) => h.rpc(...args) }),
}));
vi.mock("./settings", () => {
  const stored = () =>
    mergeMembershipSettings({
      sales: { enabled: h.sales },
      programStartsOn: h.startsOn,
      features: { "ranking-boards": { premium: h.premium } },
    });
  return {
    loadMembershipSettingsStrict: async () => {
      if (h.failSettings) throw new Error("no");
      return stored();
    },
    lastGoodMembershipSettings: () => (h.lastGood ? stored() : null),
  };
});
vi.mock("./access", () => ({ getMembershipAccess: async () => h.access }));
vi.mock("./ad-state", () => ({
  loadAdReader: async () => h.reader,
  loadAdWindow: async () => (h.sales ? { state: "on", startDate: "" } : null),
}));

import { boardEditRefusal, checkBoardRoom, createRankingBoard, loadBoardLimit, loadBoardUsage } from "./board-limit";

const client = {
  from: () => ({
    select: () => ({
      eq: async () => ({ count: h.count, error: h.count === null ? { code: "x", message: "no" } : null }),
    }),
  }),
} as never;

beforeEach(() => {
  Object.assign(h, {
    premium: true,
    sales: true,
    startsOn: "2020-01-01",
    failSettings: false,
    lastGood: false,
    access: { signedIn: true, userId: "u", isAdmin: false, isMember: false },
    reader: "sell",
    count: 0,
  });
  h.rpc.mockReset().mockResolvedValue({ data: "new", error: null });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("loadBoardLimit", () => {
  it("is the member limit for everyone while the switch is off or the date is ahead", async () => {
    h.premium = false;
    expect(await loadBoardLimit()).toMatchObject({ plan: "everyone", limit: 25 });
    Object.assign(h, { premium: true, startsOn: "2099-01-01" });
    expect(await loadBoardLimit()).toMatchObject({ plan: "everyone", limit: 25 });
  });

  it("is 2 for a free account and 25 for a member or an admin", async () => {
    expect(await loadBoardLimit()).toMatchObject({ plan: "free", limit: 2 });
    h.access.isMember = true;
    expect(await loadBoardLimit()).toMatchObject({ plan: "member", limit: 25 });
    Object.assign(h.access, { isMember: false, isAdmin: true });
    expect(await loadBoardLimit()).toMatchObject({ plan: "member", limit: 25 });
  });

  it("goes back to 2 when a membership ends", async () => {
    h.access.activePeriod = null;
    expect(await loadBoardLimit()).toMatchObject({ plan: "free", limit: 2 });
  });

  it("is unknown, not free and not a member's, after a failed read", async () => {
    h.access.checkFailed = true;
    expect(await loadBoardLimit()).toBeNull();
    h.failSettings = true;
    expect(await loadBoardLimit()).toBeNull();
    Object.assign(h, { failSettings: false, count: null });
    h.access.checkFailed = false;
    expect(await loadBoardUsage(client, "u")).toBeNull();
    expect(await boardEditRefusal(client, "u")).toMatchObject({ ok: false });
    expect(await checkBoardRoom(client, "u")).toMatchObject({ ok: false, usage: null });
  });
});

describe("a settings read that fails", () => {
  it("works from the last row this server read", async () => {
    Object.assign(h, { failSettings: true, lastGood: true, count: 3 });
    expect(await loadBoardLimit()).toMatchObject({ plan: "free", limit: 2 });
    expect(await boardEditRefusal(client, "u")).toMatchObject({ ok: false, plusOffer: true });
    h.premium = false;
    expect(await boardEditRefusal(client, "u")).toBeNull();
  });

  it("refuses the change when this server has read none", async () => {
    Object.assign(h, { failSettings: true, premium: false });
    expect(await loadBoardLimit()).toBeNull();
    expect(await boardEditRefusal(client, "u")).toMatchObject({ ok: false });
  });
});

describe("the rules at, under and over the limit", () => {
  it.each([
    [1, true, true],
    [2, false, true],
    [3, false, false],
  ])("with %i boards: create %s, edit %s", async (count, create, edit) => {
    h.count = count;
    expect((await checkBoardRoom(client, "u")).ok).toBe(create);
    expect((await boardEditRefusal(client, "u")) === null).toBe(edit);
  });

  it("offers Beacon Plus only to someone it is sold to", async () => {
    h.count = 3;
    expect(await boardEditRefusal(client, "u")).toMatchObject({ plusOffer: true });
    for (const reader of ["pending", "member", null]) {
      h.reader = reader;
      expect(await boardEditRefusal(client, "u")).not.toHaveProperty("plusOffer");
    }
    Object.assign(h, { reader: "sell", sales: false });
    expect(await boardEditRefusal(client, "u")).not.toHaveProperty("plusOffer");
    Object.assign(h, { sales: true, count: 26 });
    h.access.isMember = true;
    expect(await boardEditRefusal(client, "u")).toEqual({
      ok: false,
      error:
        "You have 26 boards, and a Beacon Plus member can have 25. Your boards are locked until you delete 1 board on My Rankings. You can still open and read every board.",
    });
  });
});

describe("createRankingBoard", () => {
  const usage = { plan: "free" as const, limit: 2, freeLimit: 2, memberLimit: 25, count: 1 };
  const board = { name: "Mine", scope: "overall", includesDefenders: false };

  it("sends the account's limit to the database", async () => {
    expect(await createRankingBoard("u", usage, board)).toEqual({ ok: true, boardId: "new" });
    expect(h.rpc).toHaveBeenCalledWith("create_ranking_board", {
      p_user_id: "u",
      p_limit: 2,
      p_name: "Mine",
      p_scope: "overall",
      p_includes_defenders: false,
      p_format_config_id: null,
      p_seed_source_slug: null,
      p_left_off_player_ids: [],
      p_request_key: null,
    });
  });

  it("sends the request key when there is one", async () => {
    await createRankingBoard("u", usage, { ...board, requestKey: "k" });
    expect(h.rpc).toHaveBeenLastCalledWith("create_ranking_board", expect.objectContaining({ p_request_key: "k" }));
  });

  it("tells a full account from any other failure", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "board_limit: this account can have 2" } });
    expect(await createRankingBoard("u", usage, board)).toEqual({ ok: false, full: { ...usage, count: 2 } });
    h.rpc.mockResolvedValue({ data: null, error: { message: "other" } });
    expect(await createRankingBoard("u", usage, board)).toEqual({ ok: false, full: null });
  });
});
