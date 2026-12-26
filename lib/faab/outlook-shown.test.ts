/** The player outlook prints the shown share of weeks, not the model's. */
import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createCachedReadClient: () => client() }));
vi.mock("@/lib/sleeper", () => ({ getNflState: async () => ({ season: "2026" }) }));
vi.mock("@/lib/live-week", () => ({ resolveLiveWeek: async () => 10 }));
vi.mock("@/lib/power-pulse/settings", async () => {
  const { DEFAULT_POWER_PULSE_SETTINGS } = await import("@/lib/power-pulse/default-settings");
  return { loadPowerPulseSettings: async () => DEFAULT_POWER_PULSE_SETTINGS };
});
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
vi.mock("@/lib/projections/read", () => ({
  loadAdjustedProjections: async () => ({ byPlayer: new Map() }),
}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadAccuracy: async () =>
    new Map([
      [
        "p",
        {
          playerId: "p",
          shrunkMultiplier: 1,
          beatRate: null,
          availabilityRate: 0.5,
          ratioStdev: null,
          weeksPlayed: 10,
        },
      ],
    ]),
  loadDefenseSplits: async () => new Map(),
  loadProjections: async () => [],
}));
vi.mock("@/lib/projections/shown-availability", () => ({
  loadShownAvailability: async () => new Map([["p", { rate: 0.71, weeksRuledOut: 3 }]]),
}));
vi.mock("@/lib/injury-reserve-load", () => ({ loadHiddenReserveIds: async () => new Set() }));
vi.mock("./league-load", () => ({
  loadGameLogs: async () => [],
  loadPositionalFinishes: async () => [],
}));

import { DEFAULT_FAAB_SETTINGS } from "./default-settings";
import { loadPlayerOutlook } from "./outlook";

/** Answers the player row, and nothing for every other read. */
function client() {
  return {
    from: (table: string) => {
      const data =
        table === "players"
          ? { id: "p", full_name: "Sam Test", position: "WR", team: "DET", external_ids: {}, metadata: {} }
          : null;
      const chain: Record<string, unknown> = {
        maybeSingle: async () => ({ data, error: null }),
        then: (done: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(done),
      };
      for (const key of ["select", "eq", "in", "is", "gte", "lte", "order", "range", "limit"]) {
        chain[key] = () => chain;
      }
      return chain;
    },
  } as never;
}

describe("loadPlayerOutlook misses time line", () => {
  it("prints the shown share of weeks, not the model's", async () => {
    const outlook = await loadPlayerOutlook(client(), {
      playerId: "p",
      formatSlug: "redraft-ppr-std",
      settings: DEFAULT_FAAB_SETTINGS,
    });
    expect(JSON.stringify(outlook?.signals)).toContain(
      "Played only 71% of the weeks he was projected or ruled out for.",
    );
  });
});
