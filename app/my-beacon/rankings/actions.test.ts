/**
 * The board limit on every My Rankings action, and the one-transaction import
 * (audit 347).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mergeMembershipSettings } from "@/lib/membership/default-settings";

const BOARD = "00000000-0000-4000-8000-0000000000b1";
const PLAYER = "00000000-0000-4000-8000-000000000001";

let boardCount: number | null = 0;
let limitOn = false;
let isMember = false;
let replaceError: { message: string; code: string } | null = null;
let createError: { message: string } | null = null;
let owner = "me";
let suspended: string | null = null;
const write = vi.fn();
const rpc = vi.fn(async (fn: string, _args?: unknown) =>
  fn === "create_ranking_board"
    ? { data: createError ? null : "new", error: createError }
    : { data: null, error: replaceError },
);

const client = {
  auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
  rpc,
  from: (table: string) => {
    const writes = (op: string) => (value?: unknown) => {
      write(table, op, value);
      const done = Promise.resolve({ error: null });
      return Object.assign(done, { eq: () => Object.assign(done, { in: () => done }) });
    };
    return {
      select: (_: string, opts?: { head?: boolean }) => ({
        eq: () =>
          opts?.head
            ? Promise.resolve({ count: boardCount, error: boardCount === null ? { message: "no" } : null })
            : {
                maybeSingle: async () => ({
                  data: { user_id: owner, tiers_enabled: false, tier_breaks: [] },
                }),
              },
      }),
      update: writes("update"),
      delete: writes("delete"),
      upsert: writes("upsert"),
    };
  },
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => client, createAdminClient: () => client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => suspended }));
vi.mock("@/lib/ranking-boards/provenance", () => ({
  resolveBoardProvenance: async () => ({ format: { id: "format" }, sourceSlug: null }),
}));
vi.mock("@/lib/membership/settings", () => ({
  loadMembershipSettingsStrict: async () =>
    mergeMembershipSettings({
      programStartsOn: "2020-01-01",
      features: { "ranking-boards": { premium: limitOn } },
    }),
}));
vi.mock("@/lib/membership/access", () => ({
  getMembershipAccess: async () => ({ signedIn: true, userId: "me", isAdmin: false, isMember }),
}));
vi.mock("@/lib/membership/ad-state", () => ({
  loadAdReader: async () => "sell",
  loadAdWindow: async () => ({ state: "on", startDate: "" }),
}));

import { createBoard, deleteBoard, replaceBoardFromImport, saveBoardMeta, saveBoardPlayers } from "./actions";

const importOne = () =>
  replaceBoardFromImport(BOARD, [{ playerId: PLAYER, tier: null }], {
    formatSlug: "f",
    sourceSlug: null,
  });

beforeEach(() => {
  boardCount = 0;
  limitOn = false;
  isMember = false;
  replaceError = null;
  createError = null;
  owner = "me";
  suspended = null;
  write.mockClear();
  rpc.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("createBoard", () => {
  it("makes a board below the limit, with the limit the account has", async () => {
    limitOn = true;
    boardCount = 1;
    expect(await createBoard("Mine", "overall")).toEqual({ ok: true, boardId: "new" });
    expect(rpc).toHaveBeenCalledWith(
      "create_ranking_board",
      expect.objectContaining({ p_user_id: "me", p_limit: 2, p_name: "Mine" }),
    );
    isMember = true;
    boardCount = 24;
    expect(await createBoard("Mine", "overall")).toMatchObject({ ok: true });
    expect(rpc).toHaveBeenLastCalledWith("create_ranking_board", expect.objectContaining({ p_limit: 25 }));
  });

  it("refuses at the limit without asking the database to make one", async () => {
    limitOn = true;
    boardCount = 2;
    expect(await createBoard("Mine", "overall")).toEqual({
      ok: false,
      error: "You have 2 boards, and a free account can have 2. Delete 1 board on My Rankings to make room for another.",
      plusOffer: true,
    });
    limitOn = false;
    expect(await createBoard("Mine", "overall")).toMatchObject({ ok: true });
    rpc.mockClear();
    boardCount = 25;
    expect(await createBoard("Mine", "overall")).toEqual({
      ok: false,
      error: "You have 25 boards, and an account can have 25. Delete 1 board on My Rankings to make room for another.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("turns the database's own limit into the same sentence", async () => {
    limitOn = true;
    boardCount = 1;
    createError = { message: "board_limit: this account can have 2 ranking boards" };
    expect(await createBoard("Mine", "overall")).toEqual({
      ok: false,
      error: "You have 2 boards, and a free account can have 2. Delete 1 board on My Rankings to make room for another.",
      plusOffer: true,
    });
  });
});

describe("a board that exists", () => {
  const edits: [string, () => Promise<unknown>][] = [
    ["reorder", () => saveBoardPlayers(BOARD, [], [PLAYER], [])],
    ["rename", () => saveBoardMeta(BOARD, { name: "New name" })],
    ["import into", importOne],
  ];

  it.each(edits)("can be changed at the limit: %s", async (_name, act) => {
    limitOn = true;
    boardCount = 2;
    expect(await act()).toMatchObject({ ok: true });
  });

  it.each(edits)("cannot be changed over the limit: %s", async (_name, act) => {
    limitOn = true;
    boardCount = 4;
    expect(await act()).toEqual({
      ok: false,
      error:
        "You have 4 boards, and a free account can have 2. Your boards are locked until you delete 2 boards on My Rankings. You can still open and read every board.",
      plusOffer: true,
    });
    expect(write).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each(edits)("is left alone when the count cannot be read: %s", async (_name, act) => {
    limitOn = true;
    boardCount = null;
    expect(await act()).toEqual({
      ok: false,
      error: "We could not check your board limit right now, so nothing was changed. Try again in a moment.",
    });
    expect(write).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([true, false])("can leave or rejoin the community rankings over the limit: opt out %s", async (optOut) => {
    limitOn = true;
    boardCount = 4;
    expect(await saveBoardMeta(BOARD, { communityOptOut: optOut })).toEqual({ ok: true });
    expect(write).toHaveBeenCalledWith("user_ranking_boards", "update", {
      community_opt_out: optOut,
      updated_at: expect.any(String),
    });
  });

  it("does not let another field through beside the community switch", async () => {
    limitOn = true;
    boardCount = 4;
    expect(await saveBoardMeta(BOARD, { communityOptOut: true, name: "x" })).toMatchObject({ ok: false });
    expect(write).not.toHaveBeenCalled();
  });

  it("can opt out when the count cannot be read", async () => {
    limitOn = true;
    boardCount = null;
    expect(await saveBoardMeta(BOARD, { communityOptOut: true })).toEqual({ ok: true });
  });

  it("still keeps the community switch to the owner of an account in good standing", async () => {
    limitOn = true;
    owner = "someone else";
    expect(await saveBoardMeta(BOARD, { communityOptOut: true })).toMatchObject({ ok: false });
    owner = "me";
    suspended = "Suspended.";
    expect(await saveBoardMeta(BOARD, { communityOptOut: true })).toEqual({ ok: false, error: "Suspended." });
    expect(write).not.toHaveBeenCalled();
  });

  it("can always be deleted", async () => {
    limitOn = true;
    boardCount = 4;
    expect(await deleteBoard(BOARD)).toEqual({ ok: true });
    expect(write).toHaveBeenCalledWith("user_ranking_boards", "delete", undefined);
  });
});

describe("replaceBoardFromImport", () => {
  it("replaces the list in one call", async () => {
    expect(await importOne()).toMatchObject({ ok: true, order: [PLAYER] });
    expect(rpc).toHaveBeenCalledWith("replace_ranking_board", {
      p_board_id: BOARD,
      p_player_ids: [PLAYER],
      p_tier_breaks: [],
      p_format_config_id: "format",
      p_seed_source_slug: null,
    });
  });

  it("says the old list is unchanged when it fails", async () => {
    replaceError = { message: "no", code: "23503" };
    expect(await importOne()).toEqual({
      ok: false,
      error: "Could not replace the board. Your old list is unchanged. Please try again.",
    });
  });

  it("does not claim the list is unchanged when no reply came back", async () => {
    replaceError = { message: "fetch failed", code: "" };
    expect(await importOne()).toEqual({
      ok: false,
      unconfirmed: true,
      error: "We could not confirm the import. Reload this page to see your board.",
    });
  });
});
