import { beforeEach, describe, expect, it, vi } from "vitest";
import { turnOffShareLink } from "./share-link-actions";

const h = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  answer: { data: [{ id: "a1" }], error: null } as {
    data: { id: string }[] | null;
    error: { message: string } | null;
  },
  writes: [] as unknown[],
  claim: true,
  claims: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: async () => {
    h.claims += 1;
    return h.claim;
  },
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }),
  createAdminClient: () => ({
    from: (table: string) => ({
      update: (values: unknown) => ({
        eq: (a: string, av: unknown) => ({
          eq: (b: string, bv: unknown) => ({
            select: async () => {
              h.writes.push({ table, values, where: { [a]: av, [b]: bv } });
              return h.answer;
            },
          }),
        }),
      }),
    }),
  }),
}));

describe("turnOffShareLink", () => {
  beforeEach(() => {
    h.user = { id: "u1" };
    h.answer = { data: [{ id: "a1" }], error: null };
    h.writes = [];
    h.claim = true;
    h.claims = 0;
  });

  it("makes only the caller's own row private", async () => {
    expect(await turnOffShareLink("share-1")).toEqual({ ok: true });
    expect(h.writes).toEqual([
      {
        table: "signal_check_analyses",
        values: { is_public: false },
        where: { public_share_id: "share-1", user_id: "u1" },
      },
    ]);
  });

  it("writes nothing for a guest or a bad id", async () => {
    expect(await turnOffShareLink("x".repeat(65))).toMatchObject({ ok: false });
    expect(await turnOffShareLink(7)).toMatchObject({ ok: false });
    h.user = null;
    expect(await turnOffShareLink("share-1")).toEqual({ ok: false, error: "Sign in to turn off this link." });
    expect(h.writes).toEqual([]);
    expect(h.claims).toBe(0);
  });

  it("writes nothing when no rate limit slot is given", async () => {
    h.claim = false;
    expect(await turnOffShareLink("share-1")).toEqual({
      ok: false,
      error: "We could not turn off this link right now. Wait a minute, then try again.",
    });
    expect(h.writes).toEqual([]);
  });

  it("says so when no row of the caller's matched", async () => {
    h.answer = { data: [], error: null };
    expect(await turnOffShareLink("share-1")).toEqual({
      ok: false,
      error: "We could not find a link of yours to turn off.",
    });
  });

  it("does not report success when the write fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    h.answer = { data: null, error: { message: "down" } };
    expect(await turnOffShareLink("share-1")).toEqual({
      ok: false,
      error: "We could not turn off this link. Please try again.",
    });
    log.mockRestore();
  });
});
