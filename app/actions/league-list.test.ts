/** The Refresh my leagues action: who may run it, whose list it clears. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  events: [] as string[],
  user: { id: "u1" } as { id: string } | null,
  refusal: null as string | null,
  slot: true,
  unread: false,
  saved: null as { username: string; sleeperUserId: string | null } | null,
  filledId: null as string | null,
  lookupFails: false,
  leagues: [] as unknown[] | null,
  clearThrows: false,
  handed: undefined as unknown,
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => {
        h.events.push("session");
        return { data: { user: h.user } };
      },
    },
  }),
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => {
    h.events.push("suspended");
    return h.refusal;
  },
}));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: async () => {
    h.events.push("claim");
    return h.slot;
  },
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: async (_client: unknown, options: { onReadFailed: () => void }) => {
    h.events.push("handle");
    if (h.unread) options.onReadFailed();
    return h.unread ? null : h.saved;
  },
  ensureSleeperUserId: async (_client: unknown, handle: object, options: { onLookupFailed: () => void }) => {
    h.events.push("fill-id");
    if (h.lookupFails) options.onLookupFailed();
    return { ...handle, sleeperUserId: h.filledId };
  },
}));
vi.mock("@/lib/sleeper", () => ({
  currentNflSeason: () => "2026",
  getSleeperLeaguesOrNull: async (id: string, season: string) => {
    h.events.push(`sleeper:${id}:${season}`);
    return h.leagues;
  },
}));
vi.mock("@/lib/sleeper-leagues/cached-league-list", () => ({
  clearMemberLeagueList: (id: string, fresh: unknown) => {
    h.handed = fresh;
    h.events.push(`clear:${id}`);
    if (h.clearThrows) throw new Error("no store");
  },
}));

import { refreshMyLeagueList } from "./league-list";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.events = [];
  h.user = { id: "u1" };
  h.refusal = null;
  h.slot = true;
  h.unread = false;
  h.saved = { username: "beacon", sleeperUserId: "777" };
  h.filledId = null;
  h.lookupFails = false;
  h.leagues = [];
  h.clearThrows = false;
});

const refused = (text: string) => ({ ok: false, error: expect.stringContaining(text) });

describe("refreshMyLeagueList", () => {
  it("clears the saved account's list, after every check", async () => {
    expect(await refreshMyLeagueList()).toEqual({ ok: true });
    expect(h.events).toEqual(["session", "suspended", "claim", "handle", "sleeper:777:2026", "clear:777"]);
  });

  it("hands Sleeper's answer to the clear, so the page does not ask again", async () => {
    h.leagues = [{ league_id: "1" }];
    await refreshMyLeagueList();
    expect(h.handed).toEqual({ season: "2026", answer: [{ league_id: "1" }] });
  });

  it("looks up the id of an account saved without one", async () => {
    h.saved = { username: "beacon", sleeperUserId: null };
    h.filledId = "888";
    expect(await refreshMyLeagueList()).toEqual({ ok: true });
    expect(h.events.slice(3)).toEqual(["handle", "fill-id", "sleeper:888:2026", "clear:888"]);
    h.filledId = null;
    expect(await refreshMyLeagueList()).toEqual(refused('could not load Sleeper user "beacon"'));
    h.lookupFails = true;
    expect(await refreshMyLeagueList()).toEqual(refused("Sleeper did not answer"));
  });

  it("stops a signed-out reader first", async () => {
    h.user = null;
    expect(await refreshMyLeagueList()).toEqual(refused("Sign in"));
    expect(h.events).toEqual(["session"]);
  });

  it("stops a suspended account before the rate limit", async () => {
    h.refusal = "refused";
    expect(await refreshMyLeagueList()).toEqual({ ok: false, error: "refused" });
    expect(h.events).toEqual(["session", "suspended"]);
  });

  it("does no work once the limit is spent", async () => {
    h.slot = false;
    expect(await refreshMyLeagueList()).toEqual(refused("Wait a minute"));
    expect(h.events).toEqual(["session", "suspended", "claim"]);
  });

  it("asks for a username when none is saved, and for a retry when it could not be read", async () => {
    h.saved = null;
    expect(await refreshMyLeagueList()).toEqual(refused("Save your Sleeper username"));
    h.unread = true;
    expect(await refreshMyLeagueList()).toEqual(refused("could not read your saved Sleeper account"));
    expect(h.events.some((e) => e.startsWith("clear") || e.startsWith("sleeper"))).toBe(false);
  });

  it("keeps the list when Sleeper does not answer", async () => {
    h.leagues = null;
    expect(await refreshMyLeagueList()).toEqual(refused("Sleeper did not answer"));
    expect(h.events).not.toContain("clear:777");
  });

  it("reports a clear that failed", async () => {
    h.clearThrows = true;
    expect(await refreshMyLeagueList()).toEqual(refused("could not refresh"));
  });
});
