import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  signedIn: vi.fn(),
  claim: vi.fn(),
  parse: vi.fn(),
  analyze: vi.fn(),
  loadSettings: vi.fn(),
  createAdmin: vi.fn(),
}));

vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => null,
}));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: m.signedIn }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: m.createAdmin }));
vi.mock("@/lib/signal-check/run-manual", () => ({
  claimSignalCheckRunSlot: m.claim,
  parseManualTradeInput: m.parse,
  analyzeManualTrade: m.analyze,
  SLOW_DOWN_MESSAGE: "Slow down.",
  UNREADABLE_TRADE_MESSAGE: "Unreadable.",
}));
vi.mock("@/lib/on-the-clock/settings", () => ({ loadOnTheClockSettings: m.loadSettings }));
vi.mock("@/lib/on-the-clock/format-detect", () => ({
  detectLeagueFormat: vi.fn(),
  ffbeaconFormatCandidatesOrNull: vi.fn(async () => null),
}));

import { analyzeDraftTrade } from "./actions";

const TRADE = {
  draftId: "123",
  sides: { a: [{ kind: "player", playerId: "11111111-1111-4111-8111-111111111111" }], b: [] },
};

/** A cached draft with no roster positions, so the admin fallback format is used. */
function adminWithCachedDraft() {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: { league_metadata: {} } }),
  };
  return { from: () => query };
}

beforeEach(() => {
  vi.clearAllMocks();
  m.signedIn.mockResolvedValue(true);
  m.claim.mockResolvedValue(true);
  m.createAdmin.mockImplementation(adminWithCachedDraft);
  m.loadSettings.mockResolvedValue({
    feature: { enabled: true },
    sourceFormat: { defaultFormatFallback: "ppr" },
  });
  m.parse.mockReturnValue({ parsed: true });
  m.analyze.mockResolvedValue({ ok: true, view: {}, shareId: null, shareUrl: null });
});

describe("analyzeDraftTrade", () => {
  it("answers invalid input without reading the session", async () => {
    const res = await analyzeDraftTrade({ draftId: "nope" });
    expect(res).toEqual({ ok: false, error: "That draft could not be found." });
    expect(m.signedIn).not.toHaveBeenCalled();
    expect(m.claim).not.toHaveBeenCalled();
  });

  it("refuses a signed-out caller with no claim, database call or work", async () => {
    m.signedIn.mockResolvedValue(false);
    const res = await analyzeDraftTrade(TRADE);
    expect(res).toEqual({
      ok: false,
      error: "Sign in to use On The Clock.",
      code: "signed-out",
    });
    expect(m.claim).not.toHaveBeenCalled();
    expect(m.createAdmin).not.toHaveBeenCalled();
    expect(m.loadSettings).not.toHaveBeenCalled();
    expect(m.analyze).not.toHaveBeenCalled();
  });

  it("answers a signed-in caller with the feature off as before", async () => {
    m.loadSettings.mockResolvedValue({ feature: { enabled: false } });
    const res = await analyzeDraftTrade(TRADE);
    expect(res).toEqual({ ok: false, error: "On The Clock is not available yet." });
    expect(m.analyze).not.toHaveBeenCalled();
  });

  it("says the format could not be loaded when a read fails", async () => {
    for (const answer of [
      { data: null, error: { message: "down" } },
      // The draft row reads, the format list does not.
      { data: { league_metadata: { roster_positions: ["QB"] } }, error: null },
    ]) {
      m.createAdmin.mockImplementation(() => {
        const query = { select: () => query, eq: () => query, maybeSingle: async () => answer };
        return { from: () => query };
      });
      const res = await analyzeDraftTrade(TRADE);
      expect(res).toEqual({
        ok: false,
        error: "We could not load this league's format. Try again in a moment.",
      });
    }
    expect(m.analyze).not.toHaveBeenCalled();
  });

  it("analyzes for a signed-in caller in the order session, claim, work", async () => {
    const res = await analyzeDraftTrade(TRADE);
    expect(res.ok).toBe(true);
    const order = [m.signedIn, m.claim, m.analyze].map((fn) => fn.mock.invocationCallOrder[0]!);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});
