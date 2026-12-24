/** Saving, changing and clearing the reader's own Sleeper account. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearSleeperHandle, saveSleeperHandle } from "./sleeper-handle";

const h = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  slot: true,
  /** What the database function answers. */
  answer: {} as Record<string, unknown>,
  rpc: [] as { name: string; args: Record<string, unknown> }[],
  sleeper: vi.fn(),
  revalidated: [] as string[],
  tags: [] as string[],
  clearFails: false,
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => void h.revalidated.push(path),
  revalidateTag: (tag: string) => {
    if (h.clearFails) throw new Error("no store");
    h.tags.push(tag);
  },
  unstable_cache: vi.fn(),
}));
vi.mock("@/lib/rate-limit-actor", () => ({ resolveRateLimitActorKey: async () => "user:u1" }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/sleeper", () => ({ lookupSleeperUser: h.sleeper }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.user } }) } }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === "try_claim_rate_limit") return { data: h.slot, error: null };
      h.rpc.push({ name, args });
      return { data: h.answer, error: null };
    },
  }),
}));

const OPENS = "2027-01-22T15:00:00.000Z";
const USER = { user_id: "777", username: "beacon", display_name: "Beacon Mike", avatar: "a" };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.user = { id: "u1" };
  h.slot = true;
  h.rpc = [];
  h.revalidated = [];
  h.tags = [];
  h.clearFails = false;
  h.answer = { status: "saved", change: false, next_change_at: null };
  h.sleeper.mockReset().mockResolvedValue({ status: "found", user: USER });
});

describe("saveSleeperHandle", () => {
  it("saves a first account for the signed-in person, with a change still available", async () => {
    const result = await saveSleeperHandle({ username: " Beacon " });
    expect(result).toMatchObject({ ok: true, changed: false, nextChangeAt: null });
    expect(h.rpc).toEqual([
      {
        name: "save_sleeper_account",
        args: {
          p_user_id: "u1",
          p_username: "beacon",
          p_sleeper_user_id: "777",
          p_display_name: "Beacon Mike",
          p_avatar: "a",
          p_mode: "save",
          p_confirmed_id: null,
        },
      },
    ]);
    expect(h.revalidated).toContain("/my-beacon/sleeper-leagues");
  });

  it("clears the new account's league list, and saves even when that clear fails", async () => {
    expect(await saveSleeperHandle({ username: "beacon" })).toMatchObject({ ok: true });
    expect(h.tags).toEqual(["sleeper-league-list:777"]);
    h.clearFails = true;
    expect(await saveSleeperHandle({ username: "beacon" })).toMatchObject({ ok: true });
  });

  it("asks before a change, then saves the exact account agreed to", async () => {
    h.answer = { status: "confirm", next_change_at: OPENS };
    const asked = await saveSleeperHandle({ username: "beacon" });
    expect(asked).toMatchObject({
      ok: false,
      reason: "confirm",
      username: "beacon",
      sleeperUserId: "777",
      nextChangeAt: OPENS,
    });
    expect(h.revalidated).toEqual([]);
    expect(h.tags).toEqual([]);

    h.answer = { status: "saved", change: true, next_change_at: OPENS };
    const saved = await saveSleeperHandle({ username: "beacon", confirmSleeperUserId: "777" });
    expect(saved).toMatchObject({ ok: true, changed: true, nextChangeAt: OPENS });
    expect(h.rpc[1].args.p_confirmed_id).toBe("777");
  });

  it("gives the date and time a locked change opens, and says lookups still work", async () => {
    h.answer = { status: "locked", next_change_at: OPENS };
    const result = await saveSleeperHandle({ username: "beacon" });
    expect(result).toMatchObject({ ok: false, reason: "locked", nextChangeAt: OPENS });
    const { error } = result as { error: string };
    expect(error).toContain("again on Jan 22, 2027, 10:00 AM EST.");
    expect(error).toContain("look up any username");
    expect(error).toContain("contact us");
  });

  it("says an account is taken without naming who has it", async () => {
    h.answer = { status: "taken", user_id: "someone" };
    const result = await saveSleeperHandle({ username: "beacon" });
    expect(result).toEqual({
      ok: false,
      reason: "taken",
      error: expect.stringContaining("already saved on another FF Beacon account"),
    });
    expect(JSON.stringify(result)).not.toContain("someone");
  });

  it("never reports a save on an answer it does not know", async () => {
    h.answer = { status: "else" };
    expect(await saveSleeperHandle({ username: "beacon" })).toMatchObject({ ok: false, reason: "failed" });
  });

  it("writes nothing for a bad name, a signed-out reader, a spent rate limit or an unknown user", async () => {
    expect(await saveSleeperHandle({ username: "not a name!" })).toMatchObject({ reason: "invalid" });
    h.user = null;
    expect(await saveSleeperHandle({ username: "beacon" })).toMatchObject({ reason: "signed-out" });
    h.user = { id: "u1" };
    h.slot = false;
    expect(await saveSleeperHandle({ username: "beacon" })).toMatchObject({ reason: "rate-limited" });
    h.slot = true;
    h.sleeper.mockResolvedValue({ status: "not_found" });
    expect(await saveSleeperHandle({ username: "beacon" })).toMatchObject({
      reason: "not-found",
      error: expect.stringContaining('no account called "beacon"'),
    });
    expect(h.rpc).toEqual([]);
  });

  it.each([
    ["gave no answer", () => h.sleeper.mockResolvedValue({ status: "failed" })],
    ["threw", () => h.sleeper.mockRejectedValue(new Error("down"))],
  ])("never says the account does not exist when the lookup %s", async (_, arrange) => {
    arrange();
    const result = await saveSleeperHandle({ username: "beacon" });
    expect(result).toEqual({
      ok: false,
      reason: "failed",
      error: "We could not reach Sleeper, so nothing was saved. Try again in a minute.",
    });
    expect(h.rpc).toEqual([]);
  });

  it("stores Sleeper's own username when a user id was typed", async () => {
    h.sleeper.mockResolvedValue({ status: "found", user: { ...USER, username: "Beacon" } });
    const result = await saveSleeperHandle({ username: "777" });
    expect(result).toMatchObject({ ok: true, handle: { username: "beacon", sleeperUserId: "777" } });
    expect(h.rpc[0].args.p_username).toBe("beacon");
  });

  it("keeps the typed username when Sleeper sends none it can use", async () => {
    h.sleeper.mockResolvedValue({ status: "found", user: { ...USER, username: null } });
    await saveSleeperHandle({ username: "beacon" });
    expect(h.rpc[0].args.p_username).toBe("beacon");
  });
});

describe("clearSleeperHandle", () => {
  it("clears through the function that keeps the limit", async () => {
    expect(await clearSleeperHandle()).toEqual({ ok: true });
    expect(h.rpc).toEqual([{ name: "clear_sleeper_account", args: { p_user_id: "u1" } }]);
  });
});
