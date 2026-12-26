import { describe, it, expect, vi, beforeEach } from "vitest";

const { signedInMock, createAdminClientMock } = vi.hoisted(() => ({
  signedInMock: vi.fn(),
  createAdminClientMock: vi.fn(() => ({})),
}));

const { loadSettingsMock, loadBoardMock, resolveAdpMock } = vi.hoisted(() => ({
  loadSettingsMock: vi.fn(),
  loadBoardMock: vi.fn(),
  resolveAdpMock: vi.fn(),
}));

// An active reader: suspension has its own tests (suspended-routes.test.ts).
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: "active", userId: "u1" }),
  suspendedRefusal: async () => null,
  suspendedJson: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: createAdminClientMock }));
const { claimBoardMock } = vi.hoisted(() => ({ claimBoardMock: vi.fn() }));
// The real board-cache runs, with a data cache that keeps what did not throw.
const { kept } = vi.hoisted(() => ({ kept: new Map<string, unknown>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  unstable_cache: (load: () => Promise<unknown>, keys: string[]) => async () => {
    const key = keys.join("|");
    if (!kept.has(key)) kept.set(key, await load());
    return kept.get(key);
  },
}));
vi.mock("@/lib/on-the-clock/cache", () => ({
  claimBoardBudget: claimBoardMock,
  BOARD_BUDGET_WINDOW_SECONDS: 60,
}));
vi.mock("@/lib/on-the-clock/ip-key", () => ({ onTheClockIpKey: () => "net" }));
vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: signedInMock }));
vi.mock("@/lib/on-the-clock/settings", () => ({ readOnTheClockSettings: async (client: unknown) => ({ ok: true, settings: await loadSettingsMock(client) }) }));
vi.mock("@/lib/on-the-clock/board-loader", () => ({ loadRankedBoard: loadBoardMock }));
// history-lookup imports "server-only", so it must be mocked in the node test env.
vi.mock("@/lib/on-the-clock/history-lookup", () => ({ resolveAdpSnapshot: resolveAdpMock }));
vi.mock("@/lib/sleeper", () => ({ currentNflSeason: () => "2026" }));

import { GET } from "./route";

function req(qs: string, headers: Record<string, string> = { "x-requested-with": "ff-beacon" }) {
  return new Request(`http://test/api/on-the-clock/board${qs}`, { headers });
}

beforeEach(() => {
  vi.clearAllMocks();
  signedInMock.mockResolvedValue(true);
  loadSettingsMock.mockResolvedValue({ feature: { enabled: true } });
  kept.clear();
  claimBoardMock.mockResolvedValue(true);
  loadBoardMock.mockResolvedValue({ status: "ok", players: [], sourceSlug: "ffbeacon", sourceActive: true });
  resolveAdpMock.mockResolvedValue({
    adpBySleeperId: {},
    adpKey: "dynasty_2qb",
    snapshotDate: "2026-07-04",
    source: "current_fallback",
  });
});

describe("GET /api/on-the-clock/board", () => {
  it("rejects a missing header guard with 403", async () => {
    const res = await GET(req("?format=dynasty-ppr-sflex", {}));
    expect(res.status).toBe(403);
    expect(loadBoardMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid format slug with 400", async () => {
    const res = await GET(req("?format=Not_A_Slug"));
    expect(res.status).toBe(400);
    expect(loadBoardMock).not.toHaveBeenCalled();
  });

  it("returns 503 when the feature is disabled", async () => {
    loadSettingsMock.mockResolvedValue({ feature: { enabled: false } });
    const res = await GET(req("?format=dynasty-ppr-sflex"));
    expect(res.status).toBe(503);
    expect(loadBoardMock).not.toHaveBeenCalled();
  });

  it("loads the board for the requested format (source forced to FF Beacon by the loader)", async () => {
    const res = await GET(req("?format=dynasty-ppr-sflex"));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.board.sourceSlug).toBe("ffbeacon");
    // The route never passes a source; the loader forces FF Beacon.
    expect(loadBoardMock).toHaveBeenCalledWith(expect.anything(), {
      formatSlug: "dynasty-ppr-sflex",
      rookieSeason: "2026",
    });
  });
});

describe("GET /api/on-the-clock/board sign in", () => {
  beforeEach(() => {
    signedInMock.mockResolvedValue(false);
  });

  it("answers 401 signed out and does nothing after it", async () => {
    const res = await GET(req("?format=dynasty-ppr-sflex"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Sign in to use On The Clock." });
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(createAdminClientMock).not.toHaveBeenCalled();
    expect(loadSettingsMock).not.toHaveBeenCalled();
    expect(loadBoardMock).not.toHaveBeenCalled();
    expect(resolveAdpMock).not.toHaveBeenCalled();
  });

  it("still answers the validation error for a bad format signed out", async () => {
    const res = await GET(req("?format=Not_A_Slug"));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid format." });
    expect(signedInMock).not.toHaveBeenCalled();
  });

  it("serves a signed-in reader", async () => {
    signedInMock.mockResolvedValue(true);
    const res = await GET(req("?format=dynasty-ppr-sflex"));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
});

describe("GET /api/on-the-clock/board shared copy, budget and failures", () => {
  const URL_ = "?format=dynasty-ppr-sflex";
  const board = (over: object = {}) => ({
    status: "ok",
    formatSlug: "dynasty-ppr-sflex",
    players: [{ playerId: "p1", sleeperId: "1" }],
    ...over,
  });

  it("builds a complete board once for two requests", async () => {
    loadBoardMock.mockResolvedValue(board());
    await GET(req(URL_));
    const res = await GET(req(URL_));
    expect((await res.json()).board.players).toHaveLength(1);
    expect(loadBoardMock).toHaveBeenCalledTimes(1);
  });

  it("never serves a copy older than the five minute bucket", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-26T10:55:00.000Z"));
      loadBoardMock.mockResolvedValue(board());
      await GET(req(URL_));
      vi.setSystemTime(new Date("2026-12-26T20:00:00.000Z"));
      await GET(req(URL_));
      expect(loadBoardMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("never keeps an empty, degraded or unpriced board", async () => {
    for (const over of [{ players: [] }, { degraded: true }, { status: "no-rankings" }]) {
      loadBoardMock.mockResolvedValue(board(over));
      expect((await GET(req(URL_))).status).toBe(200);
    }
    loadBoardMock.mockResolvedValue(board());
    resolveAdpMock.mockRejectedValue(new Error("down"));
    expect((await GET(req(URL_))).status).toBe(200);
    expect(kept.size).toBe(0);
  });

  it("answers 500 for a failed load and 404 for a format that does not exist", async () => {
    loadBoardMock.mockResolvedValue(board({ status: "error", players: [] }));
    expect((await GET(req(URL_))).status).toBe(500);
    loadBoardMock.mockResolvedValue(
      board({ status: "error", players: [], errorReason: "unknown-format" }),
    );
    expect((await GET(req(URL_))).status).toBe(404);
    expect(kept.size).toBe(0);
  });

  it("refuses past the budget, and when the budget cannot be read", async () => {
    claimBoardMock.mockResolvedValue(false);
    expect((await GET(req(URL_))).status).toBe(429);
    claimBoardMock.mockRejectedValue(new Error("down"));
    expect((await GET(req(URL_))).status).toBe(500);
    expect(loadBoardMock).not.toHaveBeenCalled();
  });
});
