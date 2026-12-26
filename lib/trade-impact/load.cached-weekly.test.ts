import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { cachedWeeklySource, readCachedWeekly } = await import("./load");

type Row = {
  roster_id: string;
  weekly: unknown;
  model_version: string | null;
  rosters: { sleeper_roster_id: number };
};

function clientWith(rows: Row[]) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    then: (onFulfilled: (v: { data: Row[]; error: null }) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(onFulfilled),
  };
  return { from: () => builder } as unknown as Parameters<typeof readCachedWeekly>[0];
}

const weekly = [{ week: 5, mean: 110, sigma: 20 }];

describe("cachedWeeklySource", () => {
  it("reads the source segment wherever it sits", () => {
    expect(cachedWeeklySource("pulse-7:abc123:ffbeacon")).toBe("ffbeacon");
    expect(cachedWeeklySource("pulse-7:sleeper")).toBe("sleeper");
  });

  it("reads rows that carry a league fingerprint and a projection stamp", () => {
    expect(cachedWeeklySource("pp-12:sleeper:9rxynt@mxynk4a4")).toBe("sleeper");
    expect(cachedWeeklySource("pp-12+1kzzpvz:sleeper:msqeos@mxynk4a4")).toBe("sleeper");
    expect(cachedWeeklySource("pp-12:ffbeacon@mxynk4a4")).toBe("ffbeacon");
  });

  it("returns null for a row written before the source was folded in", () => {
    expect(cachedWeeklySource("pulse-7")).toBeNull();
    expect(cachedWeeklySource("pulse-7:")).toBeNull();
    expect(cachedWeeklySource(null)).toBeNull();
  });
});

describe("readCachedWeekly", () => {
  const rows: Row[] = [
    { roster_id: "a", weekly, model_version: "v1:sleeper", rosters: { sleeper_roster_id: 1 } },
    { roster_id: "b", weekly, model_version: "v1:ffbeacon", rosters: { sleeper_roster_id: 2 } },
    { roster_id: "c", weekly, model_version: "v1", rosters: { sleeper_roster_id: 3 } },
  ];

  it("keeps only rows built on the expected projection source", async () => {
    const out = await readCachedWeekly(clientWith(rows), "league", 2026, "sleeper");
    expect([...out.weekly.keys()]).toEqual([1]);
    expect(out.mismatchedSource).toBe(2);
  });

  it("keeps every row when no source is asked for", async () => {
    const out = await readCachedWeekly(clientWith(rows), "league", 2026);
    expect([...out.weekly.keys()].sort()).toEqual([1, 2, 3]);
    expect(out.mismatchedSource).toBe(0);
    expect(out.weekly.get(1)?.get(5)).toEqual({ mean: 110, sigma: 20 });
  });
});

describe("readCachedWeekly freshness", () => {
  const current = {
    version: "pp-12:sleeper:abc",
    currentWeek: 8,
    rostersChangedAt: null as string | null,
    kickoffs: null as number[] | null,
  };
  const row = (id: number, patch: Record<string, unknown> = {}) => ({
    roster_id: String(id),
    weekly,
    model_version: current.version,
    generated_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    through_week: 7,
    rosters: { sleeper_roster_id: id },
    ...patch,
  });
  const read = (rows: Row[], patch: Partial<typeof current> = {}) =>
    readCachedWeekly(clientWith(rows), "league", 2026, "sleeper", { ...current, ...patch });

  it("uses a current row", async () => {
    const out = await read([row(1)]);
    expect([...out.weekly.keys()]).toEqual([1]);
    expect(out.outOfDate).toBe(0);
  });

  it("leaves out an old row, an old version and a row behind the week", async () => {
    const old = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString();
    const out = await read([
      row(1, { generated_at: old }),
      row(2, { model_version: "pp-11:sleeper:abc" }),
      row(3, { through_week: 5 }),
    ]);
    expect(out.weekly.size).toBe(0);
    expect(out.outOfDate).toBe(3);
    expect(out.mismatchedSource).toBe(0);
  });

  it("leaves out an hour-old row scored while a game was going", async () => {
    const kickoffs = [Date.now() - 2 * 60 * 60 * 1000];
    expect((await read([row(1)], { kickoffs })).outOfDate).toBe(1);
    expect((await read([row(1)], { kickoffs: [] })).outOfDate).toBe(0);
  });

  it("leaves out a row built before the rosters changed", async () => {
    const out = await read([row(1)], { rostersChangedAt: new Date().toISOString() });
    expect(out.outOfDate).toBe(1);
  });
});
