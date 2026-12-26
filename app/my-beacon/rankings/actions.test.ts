/**
 * Board creation at the account limit (audit 352) and the one-transaction
 * import (audit 347).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const BOARD = "00000000-0000-4000-8000-0000000000b1";
const PLAYER = "00000000-0000-4000-8000-000000000001";

let boardCount = 0;
let replaceError: { message: string; code: string } | null = null;
const insert = vi.fn();
const rpc = vi.fn(async () => ({ error: replaceError }));

const client = {
  auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
  rpc,
  from: () => ({
    select: (_: string, opts?: { head?: boolean }) => ({
      eq: () =>
        opts?.head
          ? Promise.resolve({ count: boardCount, error: null })
          : {
              maybeSingle: async () => ({
                data: { user_id: "me", tiers_enabled: false, tier_breaks: [] },
              }),
            },
    }),
    insert,
  }),
};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => client }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/ranking-boards/provenance", () => ({
  resolveBoardProvenance: async () => ({ format: { id: "format" }, sourceSlug: null }),
}));

import { createBoard, replaceBoardFromImport } from "./actions";

const importOne = () =>
  replaceBoardFromImport(BOARD, [{ playerId: PLAYER, tier: null }], {
    formatSlug: "f",
    sourceSlug: null,
  });

beforeEach(() => {
  boardCount = 0;
  replaceError = null;
  insert.mockReset();
  vi.spyOn(console, "error").mockImplementation(() => {});
  rpc.mockClear();
});

describe("createBoard", () => {
  it("refuses a fifty first board without inserting", async () => {
    boardCount = 50;
    expect(await createBoard("Mine", "overall")).toEqual({
      ok: false,
      error: "You can keep 50 boards. Delete one on My Rankings to make room.",
    });
    expect(insert).not.toHaveBeenCalled();
  });

  it("turns the database's own limit into the same sentence", async () => {
    insert.mockReturnValue({
      select: () => ({
        single: async () => ({ data: null, error: { message: "board_limit: at most 50" } }),
      }),
    });
    expect(await createBoard("Mine", "overall")).toEqual({
      ok: false,
      error: "You can keep 50 boards. Delete one on My Rankings to make room.",
    });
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
