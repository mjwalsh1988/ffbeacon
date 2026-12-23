/**
 * A traded pick is placed from its original owner, and a failed price read is
 * never read as "this source prices no picks".
 */

import { describe, expect, it, vi } from "vitest";
import { analyzeTrade, type TradeAnalyzerInputs } from "./trade-analyzer";

const PRICES = { early: 6000, mid: 5000, late: 4000 };

function stub(failSource?: string) {
  return {
    from: () => {
      let source = "";
      const chain: Record<string, unknown> = {
        then: (resolve: (v: unknown) => unknown) =>
          Promise.resolve(
            resolve(
              source === failSource
                ? { data: null, error: { message: "boom" } }
                : {
                    data: Object.entries(PRICES).map(([pick_position, value]) => ({
                      season: 2027,
                      round: 1,
                      pick_position,
                      value,
                      captured_at: "2026-09-24T09:30:00.000Z",
                    })),
                    error: null,
                  },
            ),
          ),
      };
      for (const op of ["select", "in", "gte", "order", "limit", "range"]) chain[op] = () => chain;
      chain.eq = (column: string, value: string) => {
        if (column === "source") source = value;
        return chain;
      };
      return chain;
    },
  } as unknown as Parameters<typeof analyzeTrade>[0];
}

const inputs = (extra: Partial<TradeAnalyzerInputs> = {}): TradeAnalyzerInputs => ({
  leagueRowId: "L",
  adds: null,
  // Stored picks carry no pick_position. Roster 5 is the original owner.
  draftPicks: [{ season: 2027, round: 1, owner_id: 7, roster_id: 5 }],
  rosterIdentities: {},
  context: {
    formatConfigId: "f",
    formatSlug: "dynasty-ppr-sflex",
    formatDisplay: "Dynasty PPR Superflex",
    sourceSlug: "ktc",
    sourceDisplay: "KTC",
    pickSourceSlug: "ffbeacon",
    pickSourceDisplay: "FF Beacon",
  },
  ...extra,
});

const pickOf = async (extra: Partial<TradeAnalyzerInputs> = {}) =>
  (await analyzeTrade(stub(), inputs(extra)))!.sides[0].picks[0];

describe("analyzeTrade, where a traded pick lands", () => {
  it("places it from the original owner and marks the estimate", async () => {
    const resolve = vi.fn(() => ({ position: "early" as const, estimated: true }));
    const pick = await pickOf({ pickPositions: { ready: true, resolve } });
    expect(resolve).toHaveBeenCalledWith(5, 2027);
    expect(pick).toMatchObject({ pickPosition: "early", positionEstimated: true, value: 6000 });
  });

  it("uses an exact slot over any estimate", async () => {
    const pick = await pickOf({
      slotIndex: {
        labelFor: () => "1.11",
        slotFor: () => 11,
        rosterToSlotBySeason: new Map([
          [2027, new Map(Array.from({ length: 12 }, (_, i) => [i + 1, i + 1]))],
        ]),
      },
      pickPositions: { ready: true, resolve: () => ({ position: "early", estimated: true }) },
    });
    expect(pick).toMatchObject({
      pickLabel: "1.11",
      pickPosition: "late",
      positionEstimated: false,
      value: 4000,
    });
  });

  it("calls mid an estimate when nothing can place it", async () => {
    expect(await pickOf()).toMatchObject({ pickPosition: "mid", positionEstimated: true });
  });
});

describe("analyzeTrade, a failed price read", () => {
  it("throws rather than borrowing every pick from the backup", async () => {
    await expect(analyzeTrade(stub("ktc"), inputs())).rejects.toThrow("boom");
  });
});

describe("analyzeTrade, a failed player read", () => {
  it("throws rather than showing a player as unmatched", async () => {
    const chain: unknown = new Proxy(
      {},
      {
        get: (_t, key) =>
          key === "then"
            ? (resolve: (v: unknown) => void) => resolve({ data: null, error: { message: "boom" } })
            : () => chain,
      },
    );
    await expect(
      analyzeTrade(
        { from: () => chain } as unknown as Parameters<typeof analyzeTrade>[0],
        inputs({ adds: { "11": 7 }, draftPicks: [] }),
      ),
    ).rejects.toThrow("boom");
  });
});
