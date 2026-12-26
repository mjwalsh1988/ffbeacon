import { describe, it, expect, vi, beforeEach } from "vitest";

const { signedInMock, loadSettingsMock, loadBriefsMock, createAdminMock } = vi.hoisted(() => ({
  signedInMock: vi.fn(),
  loadSettingsMock: vi.fn(),
  loadBriefsMock: vi.fn(),
  createAdminMock: vi.fn(),
}));

// An active reader: suspension has its own tests (suspended-routes.test.ts).
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: "active", userId: "u1" }),
  suspendedRefusal: async () => null,
  suspendedJson: async () => null,
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: signedInMock }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: createAdminMock }));
vi.mock("@/lib/on-the-clock/settings", () => ({ readOnTheClockSettings: async (client: unknown) => ({ ok: true, settings: await loadSettingsMock(client) }) }));
vi.mock("@/lib/on-the-clock/player-brief", () => ({
  loadPlayerBriefs: loadBriefsMock,
  MAX_BRIEF_PLAYERS: 4,
}));

import { GET } from "./route";

const ID = "11111111-1111-4111-8111-111111111111";
const GOOD = `?format=ppr&ids=${ID}`;
const REFUSAL = { error: "Sign in to use On The Clock." };

function req(qs: string, headers: Record<string, string> = { "x-requested-with": "ff-beacon" }) {
  return new Request(`http://test/api/on-the-clock/player-brief${qs}`, { headers });
}

beforeEach(() => {
  vi.clearAllMocks();
  signedInMock.mockResolvedValue(true);
  createAdminMock.mockReturnValue({});
  loadSettingsMock.mockResolvedValue({ feature: { enabled: true } });
  loadBriefsMock.mockResolvedValue({ players: [] });
});

describe("GET /api/on-the-clock/player-brief", () => {
  it("rejects a missing header guard with 403 before reading the session", async () => {
    const res = await GET(req(GOOD, {}));
    expect(res.status).toBe(403);
    expect(signedInMock).not.toHaveBeenCalled();
  });

  it("answers invalid input with 400 without reading the session", async () => {
    const res = await GET(req("?format=ppr&ids=nope"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "No valid players requested." });
    expect(signedInMock).not.toHaveBeenCalled();
  });

  it("refuses a signed-out caller and does nothing else", async () => {
    signedInMock.mockResolvedValue(false);
    const res = await GET(req(GOOD));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(REFUSAL);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(createAdminMock).not.toHaveBeenCalled();
    expect(loadSettingsMock).not.toHaveBeenCalled();
    expect(loadBriefsMock).not.toHaveBeenCalled();
  });

  it("answers 503 to a signed-in caller when the feature is off", async () => {
    loadSettingsMock.mockResolvedValue({ feature: { enabled: false } });
    const res = await GET(req(GOOD));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "On The Clock is not available yet." });
    expect(loadBriefsMock).not.toHaveBeenCalled();
  });

  it("serves a signed-in caller, checking the session before any work", async () => {
    const res = await GET(req(GOOD));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, players: [] });
    expect(signedInMock.mock.invocationCallOrder[0]).toBeLessThan(
      loadSettingsMock.mock.invocationCallOrder[0]!,
    );
    expect(loadSettingsMock.mock.invocationCallOrder[0]).toBeLessThan(
      loadBriefsMock.mock.invocationCallOrder[0]!,
    );
  });
});
