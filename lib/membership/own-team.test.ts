import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./test-db";
import { loadOwnTeam, loadOwnTeamForUser, ownRosterId, ownsRoster } from "./own-team";

const h = vi.hoisted(() => ({
  db: null as unknown as ReturnType<typeof import("./test-db").fakeDb>,
  saved: null as { sleeperUserId: string | null } | null,
  asked: [] as unknown[],
  /** The saved account, or Sleeper's answer about it, could not be read. */
  readFails: false,
}));
type Options = { onReadFailed: () => void } | undefined;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => h.db.client,
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveSleeperViewer: async (_client: unknown, username: unknown, options: Options) => {
    h.asked.push(username);
    if (h.readFails) options?.onReadFailed();
    return h.saved;
  },
  loadSleeperHandleForUser: async (_admin: unknown, userId: string, options: Options) => {
    if (h.readFails) options?.onReadFailed();
    return userId === "u" ? h.saved : null;
  },
}));

const roster = (id: number, owner: string | null, co: unknown = null, league = "L") => ({
  id: `${league}-${id}`,
  league_id: league,
  sleeper_roster_id: id,
  owner_user_id: owner,
  co_owners: co,
});

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.saved = { sleeperUserId: "me" };
  h.asked = [];
  h.readFails = false;
  h.db = fakeDb({
    rosters: [roster(1, "friend"), roster(2, "me"), roster(3, "x", ["me"]), roster(4, null, "me"), roster(1, "me", null, "M")],
  });
});

describe("the account's own team", () => {
  it("is the roster it owns, then one it co-owns, and no other", async () => {
    const team = await loadOwnTeam("L");
    expect(team).toEqual({ status: "known", rosterIds: [2, 3] });
    expect(ownRosterId(team)).toBe(2);
    expect([1, 2, 3, 4].map((id) => ownsRoster(team, id))).toEqual([false, true, true, false]);
  });

  it("asks for the saved account and never names one", async () => {
    await loadOwnTeam("L");
    expect(h.asked).toEqual([undefined]);
  });

  it("knows when the account runs no team here", async () => {
    h.saved = { sleeperUserId: "stranger" };
    const team = await loadOwnTeam("L");
    expect(team).toEqual({ status: "known", rosterIds: [] });
    expect(ownRosterId(team)).toBeNull();
    expect(ownsRoster(team, 1)).toBe(false);
  });

  it.each([null, { sleeperUserId: null }])("does not guess with no saved Sleeper id (%j)", async (saved) => {
    h.saved = saved;
    const team = await loadOwnTeam("L");
    expect(team).toEqual({ status: "unknown", reason: "no-account" });
    expect(ownsRoster(team, 2)).toBe(false);
  });

  it.each([null, { sleeperUserId: null }])("tells a failed read from no saved account (%j)", async (saved) => {
    Object.assign(h, { saved, readFails: true });
    expect(await loadOwnTeam("L")).toEqual({ status: "unknown", reason: "failed" });
  });

  it("denies on a failed read", async () => {
    h.db.failNext("rosters", "select");
    const team = await loadOwnTeam("L");
    expect(team).toEqual({ status: "unknown", reason: "failed" });
    expect(ownsRoster(team, 2)).toBe(false);
    expect(ownRosterId(team)).toBeNull();
  });
});

describe("one account's own team, by id", () => {
  it("follows the Sleeper account saved on it now", async () => {
    expect(await loadOwnTeamForUser("u", "L")).toEqual({ status: "known", rosterIds: [2, 3] });
    h.saved = { sleeperUserId: "friend" };
    expect(await loadOwnTeamForUser("u", "L")).toEqual({ status: "known", rosterIds: [1] });
    expect(h.asked).toEqual([]);
  });

  it("denies when nothing is saved, or the read failed", async () => {
    expect(await loadOwnTeamForUser("other", "L")).toEqual({ status: "unknown", reason: "no-account" });
    h.db.failNext("rosters", "select");
    expect(await loadOwnTeamForUser("u", "L")).toEqual({ status: "unknown", reason: "failed" });
    Object.assign(h, { saved: null, readFails: true });
    expect(await loadOwnTeamForUser("u", "L")).toEqual({ status: "unknown", reason: "failed" });
  });
});
