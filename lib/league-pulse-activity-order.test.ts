/**
 * The order inside the shared derived pass: results wait for the Power Pulse run
 * that refreshes the scores, and moves do not wait for it.
 */
import { describe, it, expect, vi } from "vitest";

const order: string[] = [];
let finishPowerPulse: () => void = () => {};

vi.mock("@/lib/league-power-pulse", async (load) => ({
  ...(await load<typeof import("@/lib/league-power-pulse")>()),
  refreshPowerPulse: vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finishPowerPulse = () => {
          order.push("scores refreshed");
          resolve();
        };
      }),
  ),
}));
vi.mock("@/lib/league-power-rankings", async (load) => ({
  ...(await load<typeof import("@/lib/league-power-rankings")>()),
  calculateLeaguePowerRankings: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/league-activity/project", () => ({
  projectTransactionActivity: vi.fn(async () => {
    order.push("moves");
    return 0;
  }),
  projectResultActivity: vi.fn(async () => {
    order.push("results");
    return 0;
  }),
}));

import { pulseLeagueDerived } from "@/lib/league-pulse";

const client = {
  from(table: string) {
    const data = table === "leagues" ? { id: "lg", season: 2026, metadata: {} } : null;
    const builder: unknown = new Proxy(
      {},
      {
        get: (_target, name: string) =>
          name === "then"
            ? (resolve: (value: unknown) => unknown) => resolve({ data, count: 0, error: null })
            : () => builder,
      },
    );
    return builder;
  },
};

describe("the shared derived pass", () => {
  it("records moves at once and results only after the scores are refreshed", async () => {
    const done = pulseLeagueDerived(client as never, "lg", { includePositionalWar: false });
    await vi.waitFor(() => expect(order).toContain("moves"));
    expect(order).not.toContain("results");
    finishPowerPulse();
    await done;
    expect(order).toEqual(["moves", "scores refreshed", "results"]);
  });
});
