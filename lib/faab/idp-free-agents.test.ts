import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  week: 16 as number | null,
  loadIdpFreeAgents: vi.fn(),
  loadHiddenReserveIds: vi.fn(),
}));

vi.mock("@/lib/live-week", () => ({ resolveLiveWeek: vi.fn(async () => mocks.week) }));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async () => ({ beaconProjections: {} }),
}));
vi.mock("@/lib/power-pulse/default-settings", () => ({ idpEnabledFrom: () => true }));
vi.mock("@/lib/power-pulse/idp-reads", () => ({
  idpReadsFor: () => ({ loadsDefenders: true, slotMap: { LB: ["LB"] } }),
}));
vi.mock("@/lib/power-pulse/lineup", () => ({ startingSlots: () => ["LB"] }));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/idp/free-agents", () => ({
  loadIdpFreeAgents: mocks.loadIdpFreeAgents,
  startableIdpPositions: () => new Set(["LB"]),
}));
vi.mock("@/lib/injury-reserve-load", () => ({ loadHiddenReserveIds: mocks.loadHiddenReserveIds }));

import { loadFaabDefenders } from "./idp-free-agents";
import { resolveLiveWeek } from "@/lib/live-week";

const reserve = (id: string, position: string) => ({
  id,
  full_name: `Test ${id}`,
  position,
  eligible_positions: [position],
  external_ids: { sleeper: `s-${id}` },
  injury_status: "IR",
});

const tables: Record<string, unknown> = {
  leagues: { season: "2026", roster_positions: ["LB"], scoring_settings: {}, metadata: {} },
  rosters: [{ player_ids: ["s-owned"] }],
  players: [reserve("hurt", "LB"), reserve("owned", "LB"), reserve("lineman", "DL")],
};

const admin = {
  from(table: string) {
    const result = { data: tables[table], error: null };
    const chain: Record<string, unknown> = {
      maybeSingle: async () => result,
      then: (resolve: (v: unknown) => unknown) => resolve(result),
    };
    for (const method of ["select", "eq", "in", "not", "order", "range"]) {
      chain[method] = () => chain;
    }
    return chain;
  },
} as never;

beforeEach(() => {
  mocks.week = 16;
  mocks.loadIdpFreeAgents.mockReset().mockResolvedValue([]);
  mocks.loadHiddenReserveIds.mockReset().mockResolvedValue(new Set(["hurt"]));
});

describe("loadFaabDefenders", () => {
  it("builds the list for the calendar week and names unrostered reserve defenders", async () => {
    const result = await loadFaabDefenders(admin, "l");
    expect(vi.mocked(resolveLiveWeek).mock.calls[0].slice(1, 2)).toEqual([2026]);
    expect(mocks.loadIdpFreeAgents.mock.calls[0][1].week).toBe(16);
    // Rostered and unstartable players are never judged.
    const judged = mocks.loadHiddenReserveIds.mock.calls[0][0];
    expect(judged.players).toEqual([{ playerId: "hurt", injuryStatus: "IR", defender: true }]);
    expect(judged.week).toBe(16);
    expect(result.onReserve).toEqual([{ name: "Test hurt", sleeper_id: "s-hurt", status: "IR" }]);
  });

  it("names nobody once the regular season is over", async () => {
    mocks.week = 19;
    expect((await loadFaabDefenders(admin, "l")).onReserve).toEqual([]);
    expect(mocks.loadHiddenReserveIds).not.toHaveBeenCalled();
  });

  it("fails rather than guessing a week", async () => {
    mocks.week = null;
    await expect(loadFaabDefenders(admin, "l")).rejects.toThrow("NFL week unknown");
  });

  it("fails rather than answering when the reserve read fails", async () => {
    mocks.loadHiddenReserveIds.mockRejectedValue(new Error("read failed"));
    await expect(loadFaabDefenders(admin, "l")).rejects.toThrow("read failed");
  });
});
