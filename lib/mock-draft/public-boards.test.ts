import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultOfferLabel, MAX_OFFER_LABEL_LENGTH } from "./offer-label";

const h = vi.hoisted(() => ({
  owner: "me" as string | null,
  ownerError: null as { message: string } | null,
  rows: [] as unknown[],
  permitted: new Set<string>(),
  owners: new Set<string>(),
  suspended: new Set<string>(),
  permissionError: null as { message: string } | null,
  calls: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/permissions/check", () => ({
  resolveMemberBadges: async () => new Map([["pub-1", { style: "mark_full", label: "Admin" }]]),
}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/account-tracking/suspension", () => ({
  isAccountSuspended: async (id: string) => h.suspended.has(id),
}));
vi.mock("@/lib/user-identity", () => ({
  resolveUserIdentities: async (_admin: unknown, ids: string[]) =>
    new Map(ids.map((id) => [id, { displayName: "Mike W.", avatarUrl: null }])),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      if (table === "user_preferences" || table === "user_roles") {
        let ids: string[] = [];
        const read = () => ({
          error: h.permissionError,
          data:
            table === "user_preferences"
              ? ids.filter((id) => h.owners.has(id)).map((id) => ({ user_id: id }))
              : ids
                  .filter((id) => h.permitted.has(id))
                  .map((id) => ({
                    user_id: id,
                    roles: {
                      role_permissions: [{ permission_key: "mock_draft.publish_board" }],
                    },
                  })),
        });
        const query = {
          select: () => query,
          in: (_column: string, values: string[]) => {
            ids = values;
            return query;
          },
          eq: () => query,
          then: (resolve: (value: unknown) => void) => resolve(read()),
        };
        return query;
      }
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (...args: unknown[]) => {
          h.calls.push([table, "eq", ...args]);
          return chain;
        },
        order: () => chain,
        maybeSingle: async () => ({
          data: h.owner === null ? null : { user_id: h.owner },
          error: h.ownerError,
        }),
        upsert: async (row: unknown) => {
          h.calls.push([table, "upsert", row]);
          return { error: null };
        },
        delete: () => {
          h.calls.push([table, "delete"]);
          return chain;
        },
        range: async (from: number, to: number) => ({
          data: h.rows.slice(from, Math.min(to + 1, from + 1000)),
          error: null,
        }),
        then: (resolve: (value: unknown) => void) => resolve({ error: null }),
      };
      return chain;
    },
  }),
}));

import { listPublishedBoards, offerablePublishers, publish, unpublish } from "./public-boards";

const row = (n: number, publisher = "pub-1", owner = publisher) => ({
  board_id: `board-${n}`,
  publisher_id: publisher,
  label: `Label ${n}`,
  user_ranking_boards: {
    user_id: owner,
    updated_at: "2026-12-01T00:00:00Z",
    format_configs: { display_name: "Dynasty PPR" },
  },
});

const writes = () => h.calls.filter((call) => call[1] === "upsert" || call[1] === "delete");

beforeEach(() => {
  h.owner = "me";
  h.ownerError = null;
  h.rows = [];
  h.permitted = new Set(["pub-1"]);
  h.owners = new Set();
  h.suspended = new Set();
  h.permissionError = null;
  h.calls = [];
});

describe("publish and unpublish", () => {
  it("writes the offer for the member's own board", async () => {
    expect(await publish("b", "me", "Name")).toBe("ok");
    expect(writes()).toEqual([
      ["mock_draft_public_boards", "upsert", { board_id: "b", publisher_id: "me", label: "Name" }],
    ]);
  });

  it("writes nothing for another member's board, a missing one or a failed read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [owner, ownerError, expected] of [
      ["someone", null, "not_owner"],
      [null, null, "not_owner"],
      ["me", { message: "down" }, "failed"],
    ] as const) {
      h.owner = owner;
      h.ownerError = ownerError;
      expect(await publish("b", "me", "Name")).toBe(expected);
      expect(await unpublish("b", "me")).toBe(expected);
    }
    expect(writes()).toEqual([]);
  });

  it("removes only the member's own offer of that board", async () => {
    expect(await unpublish("b", "me")).toBe("ok");
    expect(h.calls).toContainEqual(["mock_draft_public_boards", "eq", "board_id", "b"]);
    expect(h.calls).toContainEqual(["mock_draft_public_boards", "eq", "publisher_id", "me"]);
  });
});

describe("listPublishedBoards", () => {
  it("returns public fields only, never a user id", async () => {
    h.rows = [row(1)];
    const boards = await listPublishedBoards();
    expect(boards).toEqual([
      {
        boardId: "board-1",
        label: "Label 1",
        publisherName: "Mike W.",
        publisherBadge: { style: "mark_full", label: "Admin" },
        formatName: "Dynasty PPR",
        changedAt: "2026-12-01T00:00:00Z",
      },
    ]);
    expect(JSON.stringify(boards)).not.toContain("pub-1");
  });

  it("leaves out a publisher without the permission and a board they do not own", async () => {
    h.rows = [row(1), row(2, "pub-2"), row(3, "pub-1", "someone")];
    expect((await listPublishedBoards()).map((b) => b.boardId)).toEqual(["board-1"]);
  });

  it("hides a suspended publisher and keeps their offer", async () => {
    h.rows = [row(1)];
    h.suspended = new Set(["pub-1"]);
    expect(await listPublishedBoards()).toEqual([]);
    expect(writes()).toEqual([]);
  });

  it("removes the offers of a publisher who no longer holds the permission", async () => {
    h.rows = [row(1), row(2, "pub-2")];
    await listPublishedBoards();
    expect(writes()).toEqual([["mock_draft_public_boards", "delete"]]);
    expect(h.calls).toContainEqual(["mock_draft_public_boards", "eq", "publisher_id", "pub-2"]);
  });

  it("throws, and removes nothing, when the permission cannot be read", async () => {
    h.rows = [row(1), row(2, "pub-2")];
    h.permissionError = { message: "down" };
    await expect(listPublishedBoards()).rejects.toThrow("down");
    expect(writes()).toEqual([]);
  });

  it("counts an owner account with no role", async () => {
    h.owners = new Set(["boss"]);
    expect([...(await offerablePublishers(["boss"]))]).toEqual(["boss"]);
  });

  it("reads past the row cap", async () => {
    h.rows = Array.from({ length: 1001 }, (_, i) => row(i));
    expect(await listPublishedBoards()).toHaveLength(1001);
  });
});

describe("defaultOfferLabel", () => {
  it("fits the name into the longest label allowed", () => {
    expect(defaultOfferLabel("Mike")).toBe("Mike's Rankings");
    expect([...defaultOfferLabel("x".repeat(80))]).toHaveLength(MAX_OFFER_LABEL_LENGTH);
  });
});
