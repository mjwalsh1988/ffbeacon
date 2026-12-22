import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  signedIn: vi.fn(),
  loadSettings: vi.fn(),
  claimIp: vi.fn(),
  claimLookup: vi.fn(),
  getTransactions: vi.fn(),
  shape: vi.fn(),
  createAdmin: vi.fn(),
}));

vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: m.signedIn }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: m.createAdmin }));
vi.mock("@/lib/sleeper", () => ({ getAllSleeperTransactions: m.getTransactions }));
vi.mock("@/lib/on-the-clock/settings", () => ({ loadOnTheClockSettings: m.loadSettings }));
vi.mock("@/lib/on-the-clock/cache", () => ({
  claimIpBudget: m.claimIp,
  claimLookup: m.claimLookup,
}));
vi.mock("@/lib/on-the-clock/transactions-shape", () => ({ shapeLeagueTrades: m.shape }));

import { GET } from "./route";

const GOOD = "?league_id=123456789012345678";
const REFUSAL = { error: "Sign in to use On The Clock." };

function req(qs: string, headers: Record<string, string> = { "x-requested-with": "ff-beacon" }) {
  return new Request(`http://test/api/on-the-clock/transactions${qs}`, { headers });
}

beforeEach(() => {
  vi.clearAllMocks();
  m.signedIn.mockResolvedValue(true);
  m.createAdmin.mockReturnValue({});
  m.loadSettings.mockResolvedValue({ feature: { enabled: true } });
  m.claimIp.mockResolvedValue(true);
  m.claimLookup.mockResolvedValue(true);
  m.getTransactions.mockResolvedValue([]);
  m.shape.mockReturnValue([]);
});

describe("GET /api/on-the-clock/transactions", () => {
  it("rejects a missing header guard with 403 before reading the session", async () => {
    const res = await GET(req(GOOD, {}));
    expect(res.status).toBe(403);
    expect(m.signedIn).not.toHaveBeenCalled();
  });

  it("answers an invalid league id with 400 without reading the session", async () => {
    const res = await GET(req("?league_id=nope"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid league id." });
    expect(m.signedIn).not.toHaveBeenCalled();
  });

  it("refuses a signed-out caller with no claim, Sleeper or database call", async () => {
    m.signedIn.mockResolvedValue(false);
    const res = await GET(req(GOOD));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual(REFUSAL);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(res.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(m.createAdmin).not.toHaveBeenCalled();
    expect(m.loadSettings).not.toHaveBeenCalled();
    expect(m.claimIp).not.toHaveBeenCalled();
    expect(m.claimLookup).not.toHaveBeenCalled();
    expect(m.getTransactions).not.toHaveBeenCalled();
  });

  it("answers 503 with no claim when the feature is off", async () => {
    m.loadSettings.mockResolvedValue({ feature: { enabled: false } });
    const res = await GET(req(GOOD));
    expect(res.status).toBe(503);
    expect(m.claimIp).not.toHaveBeenCalled();
    expect(m.getTransactions).not.toHaveBeenCalled();
  });

  it("serves a signed-in caller in the order session, claim, work", async () => {
    const res = await GET(req(GOOD));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, transactions: [], truncated: false });
    expect(m.signedIn.mock.invocationCallOrder[0]).toBeLessThan(
      m.claimIp.mock.invocationCallOrder[0]!,
    );
    expect(m.claimLookup.mock.invocationCallOrder[0]).toBeLessThan(
      m.getTransactions.mock.invocationCallOrder[0]!,
    );
  });
});
