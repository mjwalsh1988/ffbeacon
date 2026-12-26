import { describe, it, expect, vi, beforeEach } from "vitest";

const m = vi.hoisted(() => ({
  signedIn: vi.fn(),
  claim: vi.fn(),
  parse: vi.fn(),
  analyze: vi.fn(),
  loadSettings: vi.fn(),
  createAdmin: vi.fn(),
  signalSettings: vi.fn(),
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
vi.mock("@/lib/signal-check/settings", () => ({ loadSignalCheckSettings: m.signalSettings }));
vi.mock("@/lib/on-the-clock/settings", () => ({ loadOnTheClockSettings: m.loadSettings, readOnTheClockSettings: async (client: unknown) => ({ ok: true, settings: await m.loadSettings(client) }) }));
vi.mock("@/lib/on-the-clock/format-detect", () => ({
  detectLeagueFormat: vi.fn(),
  ffbeaconFormatCandidatesOrNull: vi.fn(async () => null),
}));

import { runPipeline } from "@/lib/signal-check/pipeline";
import { analyzeDraftTrade, loadDraftTradeLimit } from "./actions";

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
  m.signalSettings.mockResolvedValue({ maxAssetsPerSide: 12 });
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
        retry: true,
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

  const picks = (count: number) =>
    Array.from({ length: count }, () => ({
      kind: "pick",
      season: 2027,
      round: 1,
      pickPosition: "mid",
    }));

  /** What the real pipeline says about a side this long, under this limit. */
  function pipelineRefusesLength(count: number, maxAssetsPerSide: number): boolean {
    try {
      runPipeline({
        input: { formatSlug: "ppr", sides: { a: picks(count), b: picks(1) } },
        settings: { maxAssetsPerSide },
      } as unknown as Parameters<typeof runPipeline>[0]);
    } catch (err) {
      return (err as { code?: string }).code === "too_many_assets";
    }
    return false;
  }

  it.each([8, 12])("draws the line where the pipeline does, at the admin's %i", async (max) => {
    m.signalSettings.mockResolvedValue({ maxAssetsPerSide: max });
    expect(await loadDraftTradeLimit()).toBe(max);

    expect(pipelineRefusesLength(max, max)).toBe(false);
    const fits = await analyzeDraftTrade({ draftId: "123", sides: { a: picks(max), b: picks(1) } });
    expect(fits.ok).toBe(true);

    vi.mocked(m.claim).mockClear();
    m.analyze.mockClear();
    expect(pipelineRefusesLength(max + 1, max)).toBe(true);
    const over = await analyzeDraftTrade({
      draftId: "123",
      sides: { a: picks(max + 1), b: picks(1) },
    });
    expect(over).toEqual({
      ok: false,
      error: `Signal Check grades up to ${max} assets on each side. Remove some and run it again.`,
    });
    expect(m.claim).not.toHaveBeenCalled();
    expect(m.analyze).not.toHaveBeenCalled();
  });

  it("gives no limit to a signed-out caller", async () => {
    m.signedIn.mockResolvedValue(false);
    expect(await loadDraftTradeLimit()).toBeNull();
    expect(m.signalSettings).not.toHaveBeenCalled();
  });

  it.each([
    ["Something went wrong analyzing that trade. Please try again.", true],
    ["Signal Check is currently unavailable.", false],
    ["Unreadable.", false],
  ])("says whether running it again can help: %s", async (error, retry) => {
    m.analyze.mockResolvedValue({ ok: false, error });
    expect(await analyzeDraftTrade(TRADE)).toEqual({ ok: false, error, retry });
  });

  it("refuses an entry it cannot read in place of dropping it", async () => {
    const res = await analyzeDraftTrade({
      draftId: "123",
      sides: { a: [...picks(1), { kind: "player", playerId: "x" }], b: [] },
    });
    expect(res).toEqual({ ok: false, error: "Unreadable." });
    expect(m.analyze).not.toHaveBeenCalled();
  });
});
