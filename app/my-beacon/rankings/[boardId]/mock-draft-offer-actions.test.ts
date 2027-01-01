/** Each check comes before the next, and a refusal writes nothing. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const BOARD = "11111111-1111-4111-8111-111111111111";

const h = vi.hoisted(() => ({
  steps: [] as string[],
  user: { id: "me" } as { id: string } | null,
  blocked: null as string | null,
  permitted: true,
  permissionDown: false,
  result: "ok" as string,
  writes: [] as unknown[][],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        h.steps.push("session");
        return { data: { user: h.user } };
      },
    },
  }),
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => {
    h.steps.push("suspension");
    return h.blocked;
  },
}));
vi.mock("@/lib/mock-draft/public-boards", () => ({
  offerablePublishers: async (ids: string[]) => {
    h.steps.push("permission");
    if (h.permissionDown) throw new Error("down");
    return new Set(h.permitted ? ids : []);
  },
  publish: async (...args: unknown[]) => {
    h.writes.push(["publish", ...args]);
    return h.result;
  },
  unpublish: async (...args: unknown[]) => {
    h.writes.push(["unpublish", ...args]);
    return h.result;
  },
}));

import { offerBoard, withdrawBoard } from "./mock-draft-offer-actions";

beforeEach(() => {
  h.steps = [];
  h.writes = [];
  h.user = { id: "me" };
  h.blocked = null;
  h.permitted = true;
  h.permissionDown = false;
  h.result = "ok";
});

describe("offerBoard", () => {
  it("checks the session, suspension and permission, then writes the cleaned name", async () => {
    expect(await offerBoard(BOARD, "  Mike's\tRankings  ")).toEqual({
      ok: true,
      label: "Mike's Rankings",
    });
    expect(h.steps).toEqual(["session", "suspension", "permission"]);
    expect(h.writes).toEqual([["publish", BOARD, "me", "Mike's Rankings"]]);
  });

  it("refuses a bad id or name before reading the session", async () => {
    for (const [id, label] of [
      ["not-a-uuid", "Name"],
      [BOARD, "   "],
      [BOARD, "x".repeat(61)],
      [BOARD, 5 as unknown as string],
    ]) {
      expect((await offerBoard(id, label)).ok).toBe(false);
    }
    expect(h.steps).toEqual([]);
    expect(h.writes).toEqual([]);
    expect((await offerBoard(BOARD, "x".repeat(60))).ok).toBe(true);
  });

  it("stops at the session", async () => {
    h.user = null;
    expect(await offerBoard(BOARD, "Name")).toEqual({
      ok: false,
      error: "You need to be signed in.",
    });
    expect(h.steps).toEqual(["session"]);
    expect(h.writes).toEqual([]);
  });

  it("stops at a suspension", async () => {
    h.blocked = "Suspended.";
    expect(await offerBoard(BOARD, "Name")).toEqual({ ok: false, error: "Suspended." });
    expect(h.writes).toEqual([]);
  });

  it("says so in plain words without the permission", async () => {
    h.permitted = false;
    expect(await offerBoard(BOARD, "Name")).toEqual({
      ok: false,
      error: "You can no longer offer boards in mock drafts.",
      removed: true,
    });
    expect(h.writes).toEqual([]);
  });

  it("writes nothing when the permission cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.permissionDown = true;
    expect(await offerBoard(BOARD, "Name")).toEqual({
      ok: false,
      error: "Could not check your permission. Please try again.",
    });
    expect(h.writes).toEqual([]);
  });

  it("says a board that is not the member's cannot be found", async () => {
    h.result = "not_owner";
    expect(await offerBoard(BOARD, "Name")).toEqual({
      ok: false,
      error: "Could not find that board.",
    });
  });

  it("reports a failed write", async () => {
    h.result = "failed";
    expect((await offerBoard(BOARD, "Name")).ok).toBe(false);
  });
});

describe("withdrawBoard", () => {
  it("removes the member's offer with no permission needed", async () => {
    h.permitted = false;
    expect(await withdrawBoard(BOARD)).toEqual({ ok: true, label: null });
    expect(h.steps).toEqual(["session", "suspension"]);
    expect(h.writes).toEqual([["unpublish", BOARD, "me"]]);
  });

  it("refuses a bad id, a signed-out caller and a suspension", async () => {
    expect((await withdrawBoard("x")).ok).toBe(false);
    h.user = null;
    expect((await withdrawBoard(BOARD)).ok).toBe(false);
    h.user = { id: "me" };
    h.blocked = "Suspended.";
    expect((await withdrawBoard(BOARD)).ok).toBe(false);
    expect(h.writes).toEqual([]);
  });
});
