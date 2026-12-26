import { describe, it, expect, vi, beforeEach } from "vitest";

const { signedInMock, createAdminClientMock } = vi.hoisted(() => ({
  signedInMock: vi.fn(),
  createAdminClientMock: vi.fn(() => ({})),
}));

// Hoisted mocks so tests can control return values and assert call counts.
const {
  getSleeperUserMock,
  getSleeperLeaguesMock,
  claimLookupMock,
  claimIpBudgetMock,
  loadSettingsMock,
} = vi.hoisted(() => ({
  getSleeperUserMock: vi.fn(),
  getSleeperLeaguesMock: vi.fn(),
  claimLookupMock: vi.fn(),
  claimIpBudgetMock: vi.fn(),
  loadSettingsMock: vi.fn(),
}));
const { loadSavedMock, ensureIdMock } = vi.hoisted(() => ({
  loadSavedMock: vi.fn(),
  ensureIdMock: vi.fn(),
}));

// An active reader: suspension has its own tests (suspended-routes.test.ts).
const { candidatesMock } = vi.hoisted(() => ({ candidatesMock: vi.fn() }));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: "active", userId: "u1" }),
  suspendedRefusal: async () => null,
  suspendedJson: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: createAdminClientMock,
  createClient: async () => ({}),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: loadSavedMock,
  ensureSleeperUserId: ensureIdMock,
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: signedInMock }));
vi.mock("@/lib/on-the-clock/settings", () => ({ readOnTheClockSettings: async (client: unknown) => ({ ok: true, settings: await loadSettingsMock(client) }) }));
vi.mock("@/lib/on-the-clock/cache", () => ({
  claimLookup: claimLookupMock,
  claimIpBudget: claimIpBudgetMock,
}));
// Format detection is exercised in its own unit test; here we stub it so the route
// test stays focused on the guard/validation/shaping behavior and does not touch the
// (empty) admin client. detectLeagueFormat returns a canned detected format.
vi.mock("@/lib/on-the-clock/format-detect", () => ({
  ffbeaconFormatCandidatesOrNull: candidatesMock,
  detectLeagueFormat: () => ({
    slug: "dynasty-ppr-sflex",
    label: "Dynasty Superflex",
    derivedLabel: "Dynasty PPR Superflex",
    isClosest: false,
  }),
}));
vi.mock("@/lib/sleeper", () => ({
  lookupSleeperUser: getSleeperUserMock,
  getSleeperLeaguesOrNull: getSleeperLeaguesMock,
  currentNflSeason: () => "2026",
}));

import { GET } from "./route";

const ENABLED = { feature: { enabled: true }, limits: { maxActiveLeagues: 10 } };

function req(qs: string, headers: Record<string, string> = { "x-requested-with": "ff-beacon" }) {
  return new Request(`http://test/api/on-the-clock/leagues${qs}`, { headers });
}

beforeEach(() => {
  vi.clearAllMocks();
  loadSettingsMock.mockResolvedValue(ENABLED);
  claimLookupMock.mockResolvedValue(true);
  claimIpBudgetMock.mockResolvedValue(true);
  signedInMock.mockResolvedValue(true);
  candidatesMock.mockResolvedValue([]);
});

describe("GET /api/on-the-clock/leagues", () => {
  it("rejects a missing header guard with 403 and never calls Sleeper", async () => {
    const res = await GET(req("?username=Mike&season=2026", {}));
    expect(res.status).toBe(403);
    expect(getSleeperUserMock).not.toHaveBeenCalled();
    expect(claimLookupMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid username with 400 before any Sleeper/guard call", async () => {
    const res = await GET(req("?username=bad%20name&season=2026"));
    expect(res.status).toBe(400);
    expect(claimLookupMock).not.toHaveBeenCalled();
    expect(getSleeperUserMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid season with 400", async () => {
    const res = await GET(req("?username=Mike&season=20"));
    expect(res.status).toBe(400);
    expect(getSleeperUserMock).not.toHaveBeenCalled();
  });

  it("returns 503 when the feature is disabled", async () => {
    loadSettingsMock.mockResolvedValue({ feature: { enabled: false }, limits: { maxActiveLeagues: 10 } });
    const res = await GET(req("?username=Mike&season=2026"));
    expect(res.status).toBe(503);
    expect(claimLookupMock).not.toHaveBeenCalled();
  });

  it("returns 429 when the durable lookup guard denies", async () => {
    claimLookupMock.mockResolvedValue(false);
    const res = await GET(req("?username=Mike&season=2026"));
    expect(res.status).toBe(429);
    expect(getSleeperUserMock).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown Sleeper user", async () => {
    getSleeperUserMock.mockResolvedValue({ status: "not_found" });
    const res = await GET(req("?username=Mike&season=2026"));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "We could not find a Sleeper user with that name." });
    expect(getSleeperLeaguesMock).not.toHaveBeenCalled();
  });

  it("returns every league with a draft_id staged drafting > pre_draft > completed, with shaped cards", async () => {
    getSleeperUserMock.mockResolvedValue({ status: "found", user: { user_id: "u1", username: "mike" } });
    getSleeperLeaguesMock.mockResolvedValue([
      { league_id: "L_pre", name: "Pre", season: "2026", total_rosters: 12, status: "pre_draft", draft_id: "D_pre", avatar: null },
      { league_id: "L_drft", name: "Drafting", season: "2026", total_rosters: 10, status: "drafting", draft_id: "D_drft", avatar: "a1" },
      { league_id: "L_done", name: "Done", season: "2026", total_rosters: 12, status: "complete", draft_id: "D_done" },
      { league_id: "L_season", name: "InSeason", season: "2026", total_rosters: 12, status: "in_season", draft_id: "D_s" },
      { league_id: "L_nodraft", name: "NoDraft", season: "2026", total_rosters: 12, status: "drafting", draft_id: null },
    ]);

    const res = await GET(req("?username=Mike&season=2026"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.truncated).toBe(false);
    // Completed / in-season drafts ARE included, after active + pre-draft.
    expect(body.leagues.map((l: { leagueId: string }) => l.leagueId)).toEqual([
      "L_drft",
      "L_pre",
      "L_done",
      "L_season",
    ]);
    expect(body.leagues[0]).toMatchObject({
      leagueId: "L_drft",
      draftId: "D_drft",
      season: "2026",
      name: "Drafting",
      totalRosters: 10,
      draftStatus: "drafting",
      stage: "drafting",
      // Format is auto-detected per league (stubbed here) and returned on the card.
      formatSlug: "dynasty-ppr-sflex",
      formatLabel: "Dynasty Superflex",
    });
    expect(body.leagues[2]).toMatchObject({ leagueId: "L_done", stage: "completed" });
    expect(body.leagues[3]).toMatchObject({ leagueId: "L_season", stage: "completed" });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("flags truncated when a stage exceeds the cap, without starving other stages", async () => {
    loadSettingsMock.mockResolvedValue({ feature: { enabled: true }, limits: { maxActiveLeagues: 1 } });
    getSleeperUserMock.mockResolvedValue({ status: "found", user: { user_id: "u1", username: "mike" } });
    getSleeperLeaguesMock.mockResolvedValue([
      { league_id: "L1", name: "A", season: "2026", total_rosters: 12, status: "drafting", draft_id: "D1" },
      { league_id: "L2", name: "B", season: "2026", total_rosters: 12, status: "drafting", draft_id: "D2" },
      { league_id: "L3", name: "C", season: "2026", total_rosters: 12, status: "in_season", draft_id: "D3" },
    ]);
    const res = await GET(req("?username=Mike&season=2026"));
    const body = await res.json();
    // One drafting league (capped) + the completed league (its own stage cap).
    expect(body.leagues.map((l: { leagueId: string }) => l.leagueId)).toEqual(["L1", "L3"]);
    expect(body.truncated).toBe(true);
  });
});

describe("GET /api/on-the-clock/leagues sign in", () => {
  beforeEach(() => {
    signedInMock.mockResolvedValue(false);
  });

  it("answers 401 signed out and does nothing after it", async () => {
    const res = await GET(req("?username=Mike&season=2026"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in to use On The Clock." });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(createAdminClientMock).not.toHaveBeenCalled();
    expect(loadSettingsMock).not.toHaveBeenCalled();
    expect(claimIpBudgetMock).not.toHaveBeenCalled();
    expect(claimLookupMock).not.toHaveBeenCalled();
    expect(getSleeperUserMock).not.toHaveBeenCalled();
    expect(getSleeperLeaguesMock).not.toHaveBeenCalled();
  });

  it("still answers the validation error for a bad username signed out", async () => {
    const res = await GET(req("?username=bad%20name&season=2026"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Enter a valid Sleeper username." });
    expect(signedInMock).not.toHaveBeenCalled();
  });

  it("still answers the validation error for a bad season signed out", async () => {
    const res = await GET(req("?username=Mike&season=20"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid season." });
    expect(signedInMock).not.toHaveBeenCalled();
  });

  it("serves a signed-in reader", async () => {
    signedInMock.mockResolvedValue(true);
    getSleeperUserMock.mockResolvedValue({ status: "found", user: { user_id: "u1", username: "mike" } });
    getSleeperLeaguesMock.mockResolvedValue([]);
    const res = await GET(req("?username=Mike&season=2026"));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
});

describe("GET /api/on-the-clock/leagues failed leagues request", () => {
  beforeEach(() => {
    getSleeperUserMock.mockResolvedValue({ status: "found", user: { user_id: "u1", username: "mike" } });
  });

  it("answers 500 when the formats cannot be read, never a league with no format", async () => {
    getSleeperLeaguesMock.mockResolvedValue([]);
    candidatesMock.mockResolvedValue(null);
    const res = await GET(req("?username=Mike&season=2026"));
    expect(res.status).toBe(500);
    expect((await res.json()).leagues).toBeUndefined();
  });

  it("answers 502 and asks Sleeper again next time", async () => {
    getSleeperLeaguesMock.mockResolvedValueOnce(null).mockResolvedValueOnce([]);
    const failed = await GET(req("?username=Mike&season=2026"));
    expect(failed.status).toBe(502);
    expect(await failed.json()).toEqual({
      error: "We could not reach Sleeper to load your leagues. Wait a moment and try again.",
    });
    expect(failed.headers.get("Cache-Control")).toBe("private, no-store");
    expect(claimIpBudgetMock).toHaveBeenCalledTimes(1);
    expect(claimLookupMock).toHaveBeenCalledTimes(1);

    const next = await GET(req("?username=Mike&season=2026"));
    expect(next.status).toBe(200);
    expect((await next.json()).leagues).toEqual([]);
    expect(getSleeperLeaguesMock).toHaveBeenCalledTimes(2);
  });
});

describe("GET /api/on-the-clock/leagues failed username lookup", () => {
  const unreachable = {
    error: "We could not reach Sleeper to load your leagues. Wait a moment and try again.",
  };

  it("answers 502, asks for no leagues and looks up again next time", async () => {
    getSleeperUserMock.mockResolvedValue({ status: "failed" });
    const res = await GET(req("?username=Mike&season=2026"));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual(unreachable);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(getSleeperLeaguesMock).not.toHaveBeenCalled();
    await GET(req("?username=Mike&season=2026"));
    expect(getSleeperUserMock).toHaveBeenCalledTimes(2);
  });

  it("answers 502 in saved mode when the id lookup gets no answer", async () => {
    loadSavedMock.mockResolvedValue({ username: "Mike", sleeperUserId: null });
    ensureIdMock.mockImplementation(async (_client, handle, options) => {
      options.onLookupFailed();
      return handle;
    });
    const res = await GET(req("?saved=1&season=2026"));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual(unreachable);
    expect(getSleeperLeaguesMock).not.toHaveBeenCalled();
  });

  it("keeps the 404 in saved mode for an unknown saved name", async () => {
    loadSavedMock.mockResolvedValue({ username: "Mike", sleeperUserId: null });
    ensureIdMock.mockImplementation(async (_client, handle) => handle);
    const res = await GET(req("?saved=1&season=2026"));
    expect(res.status).toBe(404);
    expect(getSleeperLeaguesMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/on-the-clock/leagues saved mode order", () => {
  it("refuses an invalid season before reading the saved handle", async () => {
    const res = await GET(req("?saved=1&season=20"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid season." });
    expect(signedInMock).not.toHaveBeenCalled();
    expect(loadSavedMock).not.toHaveBeenCalled();
  });

  it("answers the general 401 signed out, with no handle read", async () => {
    signedInMock.mockResolvedValue(false);
    const res = await GET(req("?saved=1&season=2026"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in to use On The Clock." });
    expect(loadSavedMock).not.toHaveBeenCalled();
    expect(createAdminClientMock).not.toHaveBeenCalled();
  });

  it("keeps the saved handle message for a member with none saved", async () => {
    loadSavedMock.mockResolvedValue(null);
    const res = await GET(req("?saved=1&season=2026"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in and save your Sleeper username first." });
    expect(claimIpBudgetMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/on-the-clock/leagues, a saved account that could not be read", () => {
  it("answers 503 and does not ask the reader to sign in or save one", async () => {
    loadSavedMock.mockImplementation(async (_client: unknown, options?: { onReadFailed: () => void }) => {
      options?.onReadFailed();
      return null;
    });
    const res = await GET(req("?saved=1&season=2026"));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      error: "We could not read your saved Sleeper account right now. Try again in a moment.",
    });
    expect(getSleeperLeaguesMock).not.toHaveBeenCalled();
  });
});
