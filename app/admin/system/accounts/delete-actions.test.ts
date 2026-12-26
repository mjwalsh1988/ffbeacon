import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  isAdmin: true,
  slot: true,
  claim: vi.fn(),
  remove: vi.fn(async () => ({ ok: true, failedStep: null })),
}));
vi.mock("@/lib/admin-auth", () => ({
  requireAdmin: async () => {
    if (!h.isAdmin) throw new Error("NEXT_REDIRECT");
    return { userId: "admin" };
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => "client" }));
vi.mock("@/lib/account-deletion/delete-account", () => ({ deleteAccount: h.remove }));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: async (args: unknown) => {
    h.claim(args);
    return h.slot;
  },
}));

import { deleteAccountAction } from "./delete-actions";

const USER = "33333333-3333-4333-8333-333333333333";

beforeEach(() => {
  h.isAdmin = true;
  h.slot = true;
  h.claim.mockClear();
  h.remove.mockClear();
});

describe("deleteAccountAction", () => {
  it("is refused to anyone who is not an admin, before anything else", async () => {
    h.isAdmin = false;
    await expect(deleteAccountAction({ userId: USER, confirmation: "a@b.c" })).rejects.toThrow();
    expect(h.claim).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });

  it.each([
    null,
    { userId: "nope", confirmation: "a@b.c" },
    { userId: USER },
    { userId: USER, confirmation: "  " },
    { userId: USER, confirmation: "a".repeat(400) },
    { userId: USER, confirmation: "a@b.c", checkedDonations: true },
    { userId: USER, confirmation: "a@b.c", checkedDonations: ["nope"] },
    { userId: USER, confirmation: "a@b.c", checkedDonations: Array(101).fill(USER) },
  ])("refuses a bad request before it uses a rate limit slot (%#)", async (raw) => {
    expect((await deleteAccountAction(raw)).ok).toBe(false);
    expect(h.claim).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("does nothing without a rate limit slot", async () => {
    h.slot = false;
    expect((await deleteAccountAction({ userId: USER, confirmation: "a@b.c" })).ok).toBe(false);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("passes the typed text on for the server to compare", async () => {
    expect(await deleteAccountAction({ userId: USER, confirmation: "a@b.c" })).toEqual({ ok: true, failedStep: null });
    expect(h.remove).toHaveBeenCalledWith("client", {
      userId: USER,
      confirmation: "a@b.c",
      adminId: "admin",
      checkedDonations: [],
    });
    await deleteAccountAction({ userId: USER, confirmation: "a@b.c", checkedDonations: [USER] });
    expect(h.remove).toHaveBeenLastCalledWith("client", expect.objectContaining({ checkedDonations: [USER] }));
  });
});
