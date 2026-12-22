import { beforeEach, describe, expect, it, vi } from "vitest";

const loadHiddenReserveIds = vi.fn(async (params: unknown): Promise<Set<string>> => {
  void params;
  return new Set(["p1"]);
});
let currentWeek = 16;

vi.mock("@/lib/injury-reserve-load", () => ({
  loadHiddenReserveIds: (params: unknown) => loadHiddenReserveIds(params),
}));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: async () => ({ season: 2026, currentWeek, gradedSeason: 2026 }),
}));

import { loadReserveNotice } from "./free-agent-reserve-notice";

const PLAYER = {
  id: "p1",
  full_name: "Some Runner",
  first_name: "Some",
  last_name: "Runner",
  position: "RB",
  injury_status: "IR" as string | null,
};

function client(data: typeof PLAYER | null, error: { message: string } | null = null) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data, error }),
  };
  return { from: () => chain } as unknown as Parameters<typeof loadReserveNotice>[0];
}

beforeEach(() => {
  vi.clearAllMocks();
  currentWeek = 16;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("loadReserveNotice", () => {
  it("says a reserve player has no projection for the live week", async () => {
    expect(await loadReserveNotice(client(PLAYER), "99")).toBe(
      "Some Runner is on injured reserve and has no projection for week 16.",
    );
  });

  it("uses the clause for the other reserve lists", async () => {
    expect(await loadReserveNotice(client({ ...PLAYER, injury_status: "PUP" }), "99")).toContain(
      "is on the physically unable to perform list",
    );
  });

  it("says nothing for a player expected back", async () => {
    loadHiddenReserveIds.mockResolvedValueOnce(new Set());
    expect(await loadReserveNotice(client(PLAYER), "99")).toBeNull();
  });

  it("reads no projection for a player who is not on a reserve list, or unknown", async () => {
    expect(await loadReserveNotice(client({ ...PLAYER, injury_status: "Out" }), "99")).toBeNull();
    expect(await loadReserveNotice(client(null), "KC")).toBeNull();
    expect(loadHiddenReserveIds).not.toHaveBeenCalled();
  });

  it("says nothing once the regular season is over", async () => {
    currentWeek = 19;
    expect(await loadReserveNotice(client(PLAYER), "99")).toBeNull();
  });

  it("leaves the sentence out, and logs, when a read fails", async () => {
    loadHiddenReserveIds.mockRejectedValueOnce(new Error("timeout"));
    expect(await loadReserveNotice(client(PLAYER), "99")).toBeNull();
    expect(await loadReserveNotice(client(null, { message: "down" }), "99")).toBeNull();
    expect(console.warn).toHaveBeenCalledTimes(2);
  });
});
