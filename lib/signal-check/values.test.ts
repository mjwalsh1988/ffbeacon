import { describe, expect, it, vi } from "vitest";

const reads = vi.hoisted(() => [] as string[]);
const rows = vi.hoisted(() => ({ value: [] as object[] }));

vi.mock("@/lib/trade-analyzer", () => ({
  loadLatestPickSnapshots: async (_db: unknown, opts: { source: string }) => {
    reads.push(opts.source);
    return rows.value;
  },
}));
vi.mock("@/lib/ranking-boards", () => ({ readSleeperId: () => null }));

import { buildValueResolver } from "./values";

function db() {
  const chain: unknown = new Proxy(
    {},
    {
      get: (_t, key) =>
        key === "then"
          ? (resolve: (v: unknown) => void) => resolve({ data: null, error: null })
          : () => chain,
    },
  );
  return { from: () => chain } as unknown as Parameters<typeof buildValueResolver>[0];
}

const build = () =>
  buildValueResolver(
    db(),
    { slug: "d", display: "D", configId: "f1", leagueType: "dynasty", allowsPicks: true },
    {
      sides: { a: [{ kind: "pick", season: 2027, round: 1 }], b: [] },
    } as unknown as Parameters<typeof buildValueResolver>[2],
  );

describe("Signal Check pick values", () => {
  it("prices a pick on FF Beacon, the figure and the source it reports", async () => {
    rows.value = [{ season: 2027, round: 1, pick_position: "mid", value: 4960 }];
    const { resolver, source } = await build();
    expect(resolver.pick(2027, 1, "mid").value).toBe(4960);
    expect(source).toMatchObject({ pickSlug: "ffbeacon", pickDisplay: "FF Beacon" });
  });

  it("throws on a failed read, never a grade without it", async () => {
    for (const table of ["players", "player_value_trends"]) {
      const broken = (name: string) => {
        const chain: unknown = new Proxy(
          {},
          {
            get: (_t, key) =>
              key === "then"
                ? (resolve: (v: unknown) => void) =>
                    resolve({ data: null, error: name === table ? { message: "boom" } : null })
                : () => chain,
          },
        );
        return chain;
      };
      await expect(
        buildValueResolver(
          { from: broken } as unknown as Parameters<typeof buildValueResolver>[0],
          { slug: "d", display: "D", configId: "f1", leagueType: "dynasty", allowsPicks: true },
          {
            sides: { a: [{ kind: "player", playerId: "p" }], b: [] },
          } as unknown as Parameters<typeof buildValueResolver>[2],
        ),
      ).rejects.toThrow("boom");
    }
  });

  it("has no market value, and asks no other source, when FF Beacon has none", async () => {
    reads.length = 0;
    rows.value = [];
    const { resolver } = await build();
    expect(resolver.pick(2027, 1, "mid").value).toBeNull();
    expect(reads).toEqual(["ffbeacon"]);
  });
});
