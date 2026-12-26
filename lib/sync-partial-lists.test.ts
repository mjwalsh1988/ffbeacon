/**
 * Losing part of a value source is a failed step, never a full success. Both
 * syncs run here against a small fake database; the lists that did arrive are
 * still written.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ktc = vi.hoisted(() => vi.fn());
vi.mock("./ktc-fetch", () => ({ fetchKtcPlayers: ktc }));
// The premium maths needs a full list; it is not what is tested here.
vi.mock("./ktc-tep", () => ({ applyKtcTep: (rows: unknown) => rows, tepTierFromTePremiumBonus: () => 1 }));

import { runKtcSync } from "./sync-ktc";
import { runFantasyCalcSync } from "./sync-fantasycalc";

const SLUGS = [
  "dynasty-ppr-std",
  "dynasty-ppr-sflex",
  "dynasty-ppr-tep-sflex",
  "redraft-ppr-std",
  "redraft-ppr-sflex",
  "redraft-std-std",
  "redraft-half-std",
];

/** Writes are collected; every read of players answers one known player. */
function client(written: unknown[]) {
  const player = {
    id: "p1",
    slug: "a-back-1",
    external_ids: { sleeper: "1" },
    first_name: "A",
    last_name: "Back",
    position: "RB",
    team: "BUF",
    source_synced_at: {},
    metadata: {},
  };
  return {
    from: (table: string) => {
      const data =
        table === "format_configs"
          ? SLUGS.map((slug) => ({ id: slug, slug, te_premium_bonus: slug.includes("tep") ? 0.5 : 0 }))
          : [player];
      const q: Record<string, unknown> = {
        upsert: (rows: unknown[]) => (written.push(...rows), Promise.resolve({ error: null })),
        then: (resolve: (v: unknown) => unknown) => resolve({ data, error: null }),
      };
      for (const op of ["select", "order", "range", "in", "eq", "update"]) q[op] = () => q;
      return q;
    },
  } as never;
}

const ktcPlayer = (value: number) => ({
  playerID: 1,
  playerName: "A Back",
  position: "RB",
  team: "BUF",
  oneQBValues: { value },
  superflexValues: { value: value + 1 },
});

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("KeepTradeCut", () => {
  it("names each format lost with a product, and keeps the rest", async () => {
    ktc.mockImplementation(async (route: string) => {
      if (route === "fantasy") throw new Error("HTTP 500");
      return { players: [ktcPlayer(100)], source: "player-pool" };
    });
    const written: unknown[] = [];
    const result = await runKtcSync(client(written));
    expect(result.failedSteps).toEqual([
      "redraft-ppr-std: no KeepTradeCut list after two tries (HTTP 500)",
      "redraft-ppr-sflex: no KeepTradeCut list after two tries (HTTP 500)",
    ]);
    expect(written.length).toBeGreaterThan(0);
    // One retry for the failed product, none for the one that answered.
    expect(ktc.mock.calls.map((c) => c[0])).toEqual(["dynasty", "fantasy", "fantasy"]);
  });

  it("names the derived format its base took down", async () => {
    ktc.mockReset();
    ktc.mockImplementation(async (route: string) => {
      if (route === "dynasty") throw new Error("HTTP 500");
      return { players: [ktcPlayer(200)], source: "player-pool" };
    });
    const result = await runKtcSync(client([]));
    expect(result.failedSteps).toContain(
      "dynasty-ppr-tep-sflex: not derived because dynasty-ppr-sflex did not arrive",
    );
  });
});

describe("FantasyCalc", () => {
  it("stops retrying after two slow first tries, even when the retries answer", async () => {
    let asked = 0;
    vi.stubGlobal("fetch", async () => {
      asked += 1;
      // Every first try of the first two lists fails, and so does every later list.
      return asked === 2 || asked === 4
        ? new Response("[]", { status: 200 })
        : new Response("no", { status: 500 });
    });
    await expect(runFantasyCalcSync(client([]))).rejects.toThrow("wrote 0 rows");
    // Two lists twice, four once.
    expect(asked).toBe(8);
  });

  it("stops retrying after two lost formats, and names them when nothing arrived", async () => {
    let asked = 0;
    vi.stubGlobal("fetch", async () => {
      asked += 1;
      return new Response("no", { status: 500 });
    });
    await expect(runFantasyCalcSync(client([]))).rejects.toThrow(
      /wrote 0 rows\. redraft-std-std: the FantasyCalc request failed twice;.*dynasty-ppr-sflex: the FantasyCalc request failed once and was not retried/,
    );
    // Two formats twice, four once: 240 seconds at the fetch timeout.
    expect(asked).toBe(8);
  });

  it("separates a failed request from an empty list", async () => {
    let asked = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      asked += 1;
      const q = new URL(url).searchParams;
      if (q.get("ppr") === "0") return new Response("no", { status: 500 });
      if (q.get("ppr") === "0.5") return Response.json([]);
      const value = Number(q.get("numQbs")) * 100 + (q.get("isDynasty") === "true" ? 1 : 0);
      return Response.json([{ player: { id: 1, name: "A Back", position: "RB", sleeperId: "1" }, value }]);
    });
    const result = await runFantasyCalcSync(client([]));
    expect(result.failedSteps).toEqual([
      "redraft-std-std: the FantasyCalc request failed twice",
      "redraft-half-std: FantasyCalc answered with an empty list",
    ]);
    expect(result.totalRows).toBe(4);
    expect(asked).toBe(7);
  });
});
