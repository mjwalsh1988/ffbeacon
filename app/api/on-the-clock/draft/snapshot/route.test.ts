import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  signedInMock,
  createAdminClientMock,
  fromMock,
  maybeSingleMock,
  loadSettingsMock,
  claimLookupMock,
  claimIpBudgetMock,
  getOrCreateMock,
} = vi.hoisted(() => {
  const maybeSingleMock = vi.fn();
  const builder = {
    select: () => builder,
    eq: () => builder,
    maybeSingle: maybeSingleMock,
  };
  const fromMock = vi.fn(() => builder);
  return {
    signedInMock: vi.fn(),
    createAdminClientMock: vi.fn(() => ({ from: fromMock })),
    fromMock,
    maybeSingleMock,
    loadSettingsMock: vi.fn(),
    claimLookupMock: vi.fn(),
    claimIpBudgetMock: vi.fn(),
    getOrCreateMock: vi.fn(),
  };
});

// An active reader: suspension has its own tests (suspended-routes.test.ts).
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: "active", userId: "u1" }),
  suspendedRefusal: async () => null,
  suspendedJson: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: createAdminClientMock }));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: signedInMock }));
vi.mock("@/lib/on-the-clock/settings", () => ({ readOnTheClockSettings: async (client: unknown) => ({ ok: true, settings: await loadSettingsMock(client) }) }));
vi.mock("@/lib/on-the-clock/cache", () => ({
  claimLookup: claimLookupMock,
  claimIpBudget: claimIpBudgetMock,
}));
// Both modules import "server-only", which throws in a node test.
vi.mock("@/lib/on-the-clock/draft-snapshot", () => ({ getOrCreateDraftSnapshot: getOrCreateMock }));
vi.mock("@/lib/on-the-clock/injury-since-draft", () => ({
  changedInjuryIds: vi.fn(),
  loadInjuryBySleeperId: vi.fn(),
}));

import { GET } from "./route";

function req(qs: string, headers: Record<string, string> = { "x-requested-with": "ff-beacon" }) {
  return new Request(`http://test/api/on-the-clock/draft/snapshot${qs}`, { headers });
}

function expectNoWork() {
  expect(createAdminClientMock).not.toHaveBeenCalled();
  expect(loadSettingsMock).not.toHaveBeenCalled();
  expect(fromMock).not.toHaveBeenCalled();
  expect(claimIpBudgetMock).not.toHaveBeenCalled();
  expect(claimLookupMock).not.toHaveBeenCalled();
  expect(getOrCreateMock).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.clearAllMocks();
  signedInMock.mockResolvedValue(true);
  loadSettingsMock.mockResolvedValue({ feature: { enabled: true } });
  maybeSingleMock.mockResolvedValue({ data: null, error: null });
  claimIpBudgetMock.mockResolvedValue(true);
  claimLookupMock.mockResolvedValue(true);
  getOrCreateMock.mockResolvedValue({
    status: "ready",
    snapshot: { sleeperDraftId: "123", injuryAtSnapshot: null },
    created: true,
  });
});

describe("GET /api/on-the-clock/draft/snapshot", () => {
  it("rejects a missing header guard with 403", async () => {
    const res = await GET(req("?draft_id=123", {}));
    expect(res.status).toBe(403);
    expectNoWork();
  });

  it("rejects an invalid draft id with 400", async () => {
    const res = await GET(req("?draft_id=nope"));
    expect(res.status).toBe(400);
    expectNoWork();
  });

  it("answers 401 signed out and does nothing after it", async () => {
    signedInMock.mockResolvedValue(false);
    const res = await GET(req("?draft_id=123"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in to use On The Clock." });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expectNoWork();
  });

  it("still answers the validation error for a bad draft id signed out", async () => {
    signedInMock.mockResolvedValue(false);
    const res = await GET(req("?draft_id=nope"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid draft id." });
    expect(signedInMock).not.toHaveBeenCalled();
  });

  it("returns 503 when the feature is disabled", async () => {
    loadSettingsMock.mockResolvedValue({ feature: { enabled: false } });
    const res = await GET(req("?draft_id=123"));
    expect(res.status).toBe(503);
    expect(fromMock).not.toHaveBeenCalled();
    expect(getOrCreateMock).not.toHaveBeenCalled();
  });

  it("claims, then creates and returns the snapshot for a signed-in reader", async () => {
    const res = await GET(req("?draft_id=123&format=dynasty-ppr-sflex&league_name=Room"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      snapshot: { sleeperDraftId: "123", injuryChangedSleeperIds: null },
      created: true,
    });
    expect(claimIpBudgetMock).toHaveBeenCalledOnce();
    expect(claimLookupMock).toHaveBeenCalledWith(expect.anything(), {
      ip: expect.any(String),
      username: "snap:123",
      windowSeconds: 10,
    });
    expect(getOrCreateMock).toHaveBeenCalledWith(expect.anything(), {
      draftId: "123",
      formatSlug: "dynasty-ppr-sflex",
      leagueName: "Room",
      settings: { feature: { enabled: true } },
    });
  });
});
