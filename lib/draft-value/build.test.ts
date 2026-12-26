/**
 * A broken format is tagged `failed`; one with nothing to build from is not.
 * The cron alerts on the tag, so a wrong tag is a nightly false alarm or a
 * silent failure.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./settings", () => ({
  loadDraftValueSettings: async () => ({ formats: { include: [], exclude: [] }, modelVersion: "t" }),
}));
vi.mock("@/lib/sleeper", () => ({ getNflState: async () => null }));
vi.mock("@/lib/league-matchups", () => ({ resolveCurrentWeek: () => 1 }));
vi.mock("@/lib/projections/source", () => ({ resolveProjectionSourceForWindow: async () => "sleeper" }));
vi.mock("@/lib/projections/read", () => ({
  loadAdjustedProjections: async () => ({ byPlayer: new Map() }),
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: async () => ({ beaconProjections: {} }),
}));
vi.mock("./engine", () => ({ scoreFormat: () => [] }));
vi.mock("@/lib/projections/shown-availability", () => ({
  loadShownAvailability: async () => shown.answer,
}));
const shown = vi.hoisted(() => ({ answer: new Map<string, unknown>() }));

import { runBuildDraftValue } from "./build";

type Answer = { data: unknown; error: { message: string } | null };
const ok = (data: unknown): Answer => ({ data, error: null });

const db = vi.hoisted(() => ({
  seasonRead: null as unknown,
  marketError: false,
  dateError: false,
}));

/** Enough market coverage for the one format's ADP key. */
const marketRows = Array.from({ length: 60 }, (_, i) => ({
  player_id: `p${i}`,
  adp: new Proxy({}, { get: () => i + 1 }),
}));

function client() {
  return {
    from(table: string) {
      let columns = "";
      const answer = (): Answer => {
        if (table === "format_configs") {
          return ok([
            {
              id: "f1",
              slug: "redraft-ppr",
              display_name: "Redraft PPR",
              league_type: "redraft",
              scoring_type: "ppr",
              te_premium_bonus: 0,
              is_superflex: false,
            },
          ]);
        }
        if (table === "player_market_snapshots") {
          if (columns === "snapshot_date") {
            return db.dateError
              ? { data: null, error: { message: "down" } }
              : ok({ snapshot_date: "2026-12-26" });
          }
          return db.marketError ? { data: null, error: { message: "down" } } : ok(marketRows);
        }
        if (table === "rankings" && columns === "season") return db.seasonRead as Answer;
        return ok([]);
      };
      const query: Record<string, unknown> = {
        select: (arg: string) => {
          columns = arg;
          return query;
        },
        maybeSingle: async () => answer(),
        then: (done: (v: Answer) => unknown, fail: (e: unknown) => unknown) =>
          Promise.resolve(answer()).then(done, fail),
      };
      for (const key of ["eq", "is", "not", "order", "limit", "range", "lt", "in", "delete"]) {
        query[key] = () => query;
      }
      return query;
    },
  } as never;
}

beforeEach(() => {
  db.marketError = false;
  db.dateError = false;
  db.seasonRead = ok(null);
  shown.answer = new Map();
});

describe("runBuildDraftValue skips", () => {
  it("does not tag a format with no FF Beacon rankings", async () => {
    const result = await runBuildDraftValue(client(), { season: 2026 });
    expect(result.formatsSkipped).toEqual([{ slug: "redraft-ppr", reason: "no FF Beacon rankings" }]);
  });

  it("tags a format whose ranking season could not be read", async () => {
    db.seasonRead = { data: null, error: { message: "timeout" } };
    const result = await runBuildDraftValue(client(), { season: 2026 });
    expect(result.formatsSkipped).toEqual([
      { slug: "redraft-ppr", reason: "rankings season read failed: timeout", failed: true },
    ]);
  });

  it("fails the run when the market snapshot date cannot be read", async () => {
    db.dateError = true;
    await expect(runBuildDraftValue(client(), { season: 2026 })).rejects.toThrow(
      "market snapshot date read failed",
    );
  });

  it("fails the format when the shown availability cannot be read", async () => {
    shown.answer = new Map([["p1", { rate: null, unread: true }]]);
    const result = await runBuildDraftValue(client(), { season: 2026 });
    expect(result.formatsSkipped).toEqual([
      { slug: "redraft-ppr", reason: "shown availability read failed", failed: true },
    ]);
  });

  it("fails the run when a market page cannot be read", async () => {
    db.marketError = true;
    await expect(runBuildDraftValue(client(), { season: 2026 })).rejects.toThrow(
      "market snapshot read failed: down",
    );
  });
});
