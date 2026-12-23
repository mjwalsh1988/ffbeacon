import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  prices: {} as Record<string, number>,
  sources: [] as { slug: string; display_name: string }[],
}));

vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({ createCachedReadClient: () => ({}) }));
vi.mock("@/lib/source", () => ({ getAvailableSources: async () => db.sources }));
vi.mock("@/lib/draft-pick-snapshot", () => ({
  loadLatestPickSnapshot: async (_db: unknown, _format: string, source: string) => ({
    rows:
      source in db.prices
        ? [{ season: 2027, round: 1, pick_position: "mid", value: db.prices[source] }]
        : [],
  }),
}));

import { loadPickPricing, pickPrice, placePick, pricesAnyPick } from "./pick-pricing";

beforeEach(() => {
  db.prices = { ffbeacon: 4000, ktc: 5000 };
  db.sources = [{ slug: "ffbeacon", display_name: "FF Beacon" }];
});

const FFB = { slug: "ffbeacon", display: "FF Beacon" };
const priced = async (source: string, season = 2027) =>
  pickPrice(await loadPickPricing("f1", source), season, 1, "mid");

describe("loadPickPricing", () => {
  it.each([
    ["ffbeacon", 4000],
    ["ktc", 5000],
  ])("prices picks on %s when it publishes them", async (source, value) => {
    expect(await priced(source)).toEqual({ value, substitute: null });
  });

  it("uses FF Beacon, and says so, for a source with no pick prices", async () => {
    expect(await priced("other")).toEqual({ value: 4000, substitute: FFB });
    expect(pricesAnyPick(await loadPickPricing("f1", "other"))).toBe(false);
  });

  it("falls back pick by pick: only the ones the source lacks", async () => {
    const pricing = {
      own: { "2027|1|mid": 5000 },
      backup: { "2026|1|mid": 3000, "2027|1|mid": 4000 },
      backupSource: FFB,
    };
    expect(pickPrice(pricing, 2027, 1, "mid")).toEqual({ value: 5000, substitute: null });
    expect(pickPrice(pricing, 2026, 1, "early")).toEqual({ value: 3000, substitute: FFB });
    expect(pickPrice(pricing, 2028, 1, "mid")).toBeNull();
    expect(pricesAnyPick(pricing)).toBe(true);
  });

  it("prices nothing when neither has picks, borrowing from no third source", async () => {
    delete db.prices.ffbeacon;
    expect(await priced("other")).toBeNull();
    expect(await priced("ffbeacon")).toBeNull();
  });

  it("does not use FF Beacon while it is switched off", async () => {
    db.sources = [];
    expect(await priced("other")).toBeNull();
  });
});

describe("placePick", () => {
  it("keeps a stored slot", () => {
    expect(placePick("late", { position: "early", estimated: true })).toEqual({
      pickPosition: "late",
      positionEstimated: false,
    });
  });

  it("places an unknown slot from the standings, and mid when nothing can", () => {
    expect(placePick(null, { position: "early", estimated: true })).toEqual({
      pickPosition: "early",
      positionEstimated: true,
    });
    expect(placePick(null, null)).toEqual({ pickPosition: "mid", positionEstimated: true });
  });
});

describe("pickPrice", () => {
  const pricing = {
    own: { "2027|1|mid": 4000, "2027|1|early": 5000, "2027|2|mid": 0 },
    backup: {},
    backupSource: null,
  };

  it("reads the slot, then the round's mid", () => {
    expect(pickPrice(pricing, 2027, 1, "early")?.value).toBe(5000);
    expect(pickPrice(pricing, 2027, 1, "late")?.value).toBe(4000);
  });

  it("is null, never 0, for a pick the board does not cover", () => {
    expect(pickPrice(pricing, 2027, 5, "mid")).toBeNull();
    expect(pickPrice(pricing, 2027, 2, "mid")).toBeNull();
  });
});
