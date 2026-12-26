import { describe, it, expect, vi, beforeEach } from "vitest";

const { signedInMock, loadSettingsMock, claimMock, payloadMock, createAdminMock } = vi.hoisted(
  () => ({
    signedInMock: vi.fn(),
    loadSettingsMock: vi.fn(),
    claimMock: vi.fn(),
    payloadMock: vi.fn(),
    createAdminMock: vi.fn(),
  }),
);

// An active reader: suspension has its own tests (suspended-routes.test.ts).
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: "active", userId: "u1" }),
  suspendedRefusal: async () => null,
  suspendedJson: async () => null,
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: signedInMock }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: createAdminMock }));
vi.mock("@/lib/on-the-clock/settings", () => ({ readOnTheClockSettings: async (client: unknown) => ({ ok: true, settings: await loadSettingsMock(client) }) }));
vi.mock("@/lib/on-the-clock/cache", () => ({
  claimPulseBudget: claimMock,
  PULSE_BUDGET_WINDOW_SECONDS: 60,
}));
vi.mock("@/lib/on-the-clock/pulse-service", () => ({
  getPulsePayload: payloadMock,
  MAX_MARGINAL_CANDIDATES_CEILING: 100,
}));

import { POST } from "./route";

const ENABLED = {
  feature: { enabled: true },
  marginal: { maxCandidates: 40, insuranceWeight: 1, dropoffWeight: 1, minStarterRisk: 0 },
};
const REFUSAL = { error: "Sign in to use On The Clock." };

function req(body: unknown, headers: Record<string, string> = { "x-requested-with": "ff-beacon" }) {
  return new Request("http://test/api/on-the-clock/pulse", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  signedInMock.mockResolvedValue(true);
  createAdminMock.mockReturnValue({});
  loadSettingsMock.mockResolvedValue(ENABLED);
  claimMock.mockResolvedValue(true);
  payloadMock.mockResolvedValue({ teams: [] });
});

describe("POST /api/on-the-clock/pulse", () => {
  it("rejects a missing header guard with 403 before reading the session", async () => {
    const res = await POST(req({ draftId: "123" }, {}));
    expect(res.status).toBe(403);
    expect(signedInMock).not.toHaveBeenCalled();
  });

  it("answers invalid input with 400 without reading the session", async () => {
    const res = await POST(req({ draftId: "nope" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid draft." });
    expect(signedInMock).not.toHaveBeenCalled();
  });

  it("refuses a signed-out caller with no claim, settings read or work", async () => {
    signedInMock.mockResolvedValue(false);
    const res = await POST(req({ draftId: "123" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(REFUSAL);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(createAdminMock).not.toHaveBeenCalled();
    expect(loadSettingsMock).not.toHaveBeenCalled();
    expect(claimMock).not.toHaveBeenCalled();
    expect(payloadMock).not.toHaveBeenCalled();
  });

  it("answers 503 with no claim when the feature is off", async () => {
    loadSettingsMock.mockResolvedValue({ ...ENABLED, feature: { enabled: false } });
    const res = await POST(req({ draftId: "123" }));
    expect(res.status).toBe(503);
    expect(claimMock).not.toHaveBeenCalled();
    expect(payloadMock).not.toHaveBeenCalled();
  });

  it("serves a signed-in caller in the order session, claim, work", async () => {
    const res = await POST(req({ draftId: "123" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, pulse: { teams: [] } });
    expect(signedInMock.mock.invocationCallOrder[0]).toBeLessThan(
      claimMock.mock.invocationCallOrder[0]!,
    );
    expect(claimMock.mock.invocationCallOrder[0]).toBeLessThan(
      payloadMock.mock.invocationCallOrder[0]!,
    );
  });
});
