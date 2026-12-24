import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  row: { fingerprint: "f1", generatedAt: "2026-12-01T00:00:00Z" } as { fingerprint: string; generatedAt: string } | null,
  stored: null as null | { fingerprint: string; advice: unknown },
  /** The table whose read fails. */
  down: null as string | null,
  selects: [] as string[],
  writes: [] as { table: string; row: Record<string, unknown> }[],
  slot: true,
  build: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("./rate-limit", () => ({ claimBlueprintBuildSlot: async () => h.slot }));
vi.mock("./data", () => ({ buildPersonalView: h.build }));
vi.mock("./choices-store", () => ({ isDynastyLeague: () => true }));

import { EMPTY_CHOICES } from "./choices";
import { loadPersonalPlan, personalFingerprint } from "./personal";
import type { BlueprintView } from "./types";

const admin = {
  from: (table: string) => {
    const q = {
      select: (columns: string) => {
        h.selects.push(`${table}: ${columns}`);
        return q;
      },
      eq: () => q,
      maybeSingle: async () => {
        if (h.down === table) return { data: null, error: { message: "down" } };
        if (table !== "league_blueprint_cache") return { data: h.stored, error: null };
        return { data: h.row && { fingerprint: h.row.fingerprint, generated_at: h.row.generatedAt }, error: null };
      },
      upsert: async (row: Record<string, unknown>) => {
        h.writes.push({ table, row });
        return { error: null };
      },
    };
    return q;
  },
};

const view = (over: object) =>
  ({
    standing: { overall: 7 },
    grades: ["shared"],
    calls: { a: "sell" },
    activity: "shared",
    buys: [],
    priorities: ["shared"],
    strategy: [{ shape: "pivot", card: { key: "deal-1" } }],
    partners: [],
    players: { a: { value: 10 } },
    ...over,
  }) as unknown as BlueprintView;

const shared = view({});
const choices = { ...EMPTY_CHOICES, neverTradePlayerIds: ["a"] };
const load = (over: object = {}) =>
  loadPersonalPlan({
    admin: admin as never,
    league: { id: "L" } as never,
    rosterId: 1,
    season: "2026",
    context: { sourceSlug: "ffbeacon" } as never,
    shared,
    current: true,
    userId: "u1",
    choices,
    passedKeys: [],
    ...over,
  });

beforeEach(() => {
  Object.assign(h, { row: { fingerprint: "f1", generatedAt: "g1" }, stored: null, down: null, selects: [], writes: [], slot: true });
  h.build.mockReset();
  h.build.mockResolvedValue(
    view({ standing: { overall: 1 }, grades: ["other"], calls: { a: "hold" }, priorities: ["mine"], players: { a: { value: 99 }, b: { value: 5 } } }),
  );
});

describe("loadPersonalPlan", () => {
  it("is the shared plan, at no cost, with no choices", async () => {
    expect(await load({ choices: EMPTY_CHOICES })).toEqual({ kind: "standard" });
    expect(await load({ choices: EMPTY_CHOICES, passedKeys: ["some other deal"] })).toEqual({ kind: "standard" });
    expect(h.build).not.toHaveBeenCalled();
    expect(h.writes).toEqual([]);
  });

  it("rebuilds for a pass on a deal the plan shows, wherever the pass was made", async () => {
    expect((await load({ choices: EMPTY_CHOICES, passedKeys: ["deal-1"] })).kind).toBe("personal");
    expect(h.build.mock.calls[0][1]).toMatchObject({ passedKeys: ["deal-1"] });
  });

  it("lays only the advice over the shared plan", async () => {
    const plan = await load();
    if (plan.kind !== "personal") throw new Error(plan.kind);
    expect(plan.view).toMatchObject({
      standing: { overall: 7 },
      grades: ["shared"],
      calls: { a: "hold" },
      priorities: ["mine"],
      players: { a: { value: 10 }, b: { value: 5 } },
    });
  });

  it("writes to the personal table only, under the member's id, with no grade in it", async () => {
    await load();
    expect(h.writes.map((w) => w.table)).toEqual(["game_plan_personal_results"]);
    expect(h.writes[0].row).toMatchObject({ user_id: "u1", league_id: "L", roster_id: 1, source: "ffbeacon" });
    expect(Object.keys(h.writes[0].row.advice as object)).not.toContain("standing");
    expect(Object.keys(h.writes[0].row.advice as object)).not.toContain("grades");
  });

  it("keeps the note that the deals do not follow a saved direction", async () => {
    h.build.mockResolvedValue(view({ directionNotInDeals: true }));
    expect(await load()).toMatchObject({ kind: "personal", view: { directionNotInDeals: true } });
    expect(h.writes[0].row.advice).toMatchObject({ directionNotInDeals: true });
  });

  it("reuses a stored result until the shared row moves", async () => {
    h.stored = { fingerprint: personalFingerprint(h.row!, choices, []), advice: { calls: { a: "stored" }, players: {} } };
    expect(await load()).toMatchObject({ kind: "personal", view: { calls: { a: "stored" } } });
    expect(h.build).not.toHaveBeenCalled();
    h.row = { fingerprint: "f2", generatedAt: "g1" };
    await load();
    expect(h.build).toHaveBeenCalledTimes(1);
  });

  it("asks which shared row it stands on without reading that row's view again", async () => {
    await load();
    expect(h.selects).toContain("league_blueprint_cache: fingerprint, generated_at");
  });

  it.each(["game_plan_personal_results", "league_blueprint_cache"])("builds and stores nothing over a failed read of %s", async (table) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.down = table;
    expect(await load()).toEqual({ kind: "unavailable", reason: "failed" });
    expect(h.build).not.toHaveBeenCalled();
    expect(h.writes).toEqual([]);
  });

  it("says so when the build is refused, fails, or has nothing current to stand on", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.slot = false;
    expect(await load()).toEqual({ kind: "unavailable", reason: "rate-limited" });
    h.slot = true;
    expect(await load({ current: false })).toEqual({ kind: "unavailable", reason: "failed" });
    h.build.mockRejectedValue(new Error("down"));
    expect(await load()).toEqual({ kind: "unavailable", reason: "failed" });
    expect(h.writes).toEqual([]);
  });
});

describe("personalFingerprint", () => {
  const row = { fingerprint: "f", generatedAt: "g" };
  const at = (r = row, c = choices, p: string[] = []) => personalFingerprint(r, c, p);

  it("moves with the shared row, the choices and the passes, and not with order", () => {
    const all = [at(), at({ ...row, fingerprint: "x" }), at({ ...row, generatedAt: "x" }), at(row, { ...choices, direction: "compete" }), at(row, choices, ["k"])];
    expect(new Set(all).size).toBe(all.length);
    expect(at(row, choices, ["a", "b"])).toBe(at(row, choices, ["b", "a"]));
  });
});
