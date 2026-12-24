import { beforeEach, describe, expect, it, vi } from "vitest";
import { findSleeperAccountsAction, resetSleeperAccountAction } from "./sleeper-actions";

const MEMBER = "33333333-3333-4333-8333-333333333333";

const h = vi.hoisted(() => ({
  admin: true,
  reset: vi.fn(),
  find: vi.fn(),
  load: vi.fn(),
}));
vi.mock("@/lib/admin-auth", () => ({
  requireAdmin: async () => {
    if (!h.admin) throw new Error("redirected");
    return { userId: "admin-1" };
  },
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/sleeper-league-settings-write", () => ({ resetSleeperAccount: h.reset }));
vi.mock("@/lib/sleeper-handle/admin-accounts", () => ({
  findSleeperAccounts: h.find,
  loadSleeperAccountEntries: h.load,
}));

const ENTRY = { userId: MEMBER };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.admin = true;
  h.reset.mockReset().mockResolvedValue("reset");
  h.find.mockReset().mockResolvedValue({ entries: [ENTRY], more: true });
  h.load.mockReset().mockResolvedValue([ENTRY]);
});

describe("resetSleeperAccountAction", () => {
  it.each([true, false])("records the admin who did it (clear %s)", async (clear) => {
    expect(await resetSleeperAccountAction({ userId: MEMBER, clear })).toEqual({ ok: true, entry: ENTRY });
    expect(h.reset).toHaveBeenCalledWith({ userId: MEMBER, adminId: "admin-1", clear });
  });

  it("does nothing for anybody who is not an admin", async () => {
    h.admin = false;
    await expect(resetSleeperAccountAction({ userId: MEMBER, clear: true })).rejects.toThrow();
    await expect(findSleeperAccountsAction("beacon")).rejects.toThrow();
    expect(h.reset).not.toHaveBeenCalled();
    expect(h.find).not.toHaveBeenCalled();
  });

  it.each([null, {}, { userId: "x", clear: true }, { userId: MEMBER }, { userId: MEMBER, clear: "yes" }])(
    "refuses a malformed request (%j)",
    async (raw) => {
      expect((await resetSleeperAccountAction(raw)).ok).toBe(false);
      expect(h.reset).not.toHaveBeenCalled();
    },
  );

  it("tells a failed reset from nothing to reset", async () => {
    h.reset.mockResolvedValue("failed");
    expect(await resetSleeperAccountAction({ userId: MEMBER, clear: false })).toMatchObject({
      error: expect.stringContaining("did not save"),
    });
    h.reset.mockResolvedValue("nothing");
    expect(await resetSleeperAccountAction({ userId: MEMBER, clear: false })).toMatchObject({
      error: expect.stringContaining("nothing to reset"),
    });
  });

  it("still says the reset is done when the state cannot be read after", async () => {
    h.load.mockRejectedValue(new Error("down"));
    expect(await resetSleeperAccountAction({ userId: MEMBER, clear: true })).toEqual({ ok: true, entry: null });
  });
});

describe("findSleeperAccountsAction", () => {
  it("finds by the text given, and says when the read failed", async () => {
    expect(await findSleeperAccountsAction(" beacon ")).toEqual({ ok: true, entries: [ENTRY], more: true });
    expect(h.find).toHaveBeenCalledWith({}, "beacon");
    expect((await findSleeperAccountsAction("b")).ok).toBe(false);
    h.find.mockRejectedValue(new Error("down"));
    expect((await findSleeperAccountsAction("beacon")).ok).toBe(false);
  });
});
