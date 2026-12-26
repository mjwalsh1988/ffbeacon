/** A failed rebuild throws, so the nightly job records it (audit 306). */

import { describe, expect, it } from "vitest";
import { refreshRosterRates } from "./roster-rates";

type Fail = { season?: boolean; count?: boolean; rpc?: number };

function admin(fail: Fail = {}, count = 3) {
  const rebuilt: number[] = [];
  const client = {
    from: () => ({
      select: (_: string, options?: { head?: boolean }) =>
        options?.head
          ? {
              eq: async () =>
                fail.count
                  ? { count: null, error: { message: "count down" } }
                  : { count, error: null },
            }
          : {
              order: () => ({
                limit: async () =>
                  fail.season
                    ? { data: null, error: { message: "season down" } }
                    : { data: [{ season: 2026 }], error: null },
              }),
            },
    }),
    rpc: async (_: string, args: { p_season: number }) => {
      rebuilt.push(args.p_season);
      return args.p_season === fail.rpc
        ? { data: null, error: { message: "rpc down" } }
        : { data: 10, error: null };
    },
  };
  return { client: client as never, rebuilt };
}

describe("refreshRosterRates", () => {
  it("returns one result per season rebuilt", async () => {
    await expect(refreshRosterRates(admin().client)).resolves.toEqual([
      { season: 2026, written: 10, error: null },
      { season: 2025, written: 10, error: null },
    ]);
  });

  it.each([
    ["the season read", { season: true }, "season down"],
    ["the league count", { count: true }, "count down"],
  ])("throws when %s fails", async (_, fail, message) => {
    const { client, rebuilt } = admin(fail);
    await expect(refreshRosterRates(client)).rejects.toThrow(message);
    expect(rebuilt).toEqual([]);
  });

  it("tries every season, then throws when one failed", async () => {
    const { client, rebuilt } = admin({ rpc: 2026 });
    await expect(refreshRosterRates(client)).rejects.toThrow("2026: rpc down");
    expect(rebuilt).toEqual([2026, 2025]);
  });
});
