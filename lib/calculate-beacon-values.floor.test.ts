import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";
import { bustMemo } from "@/lib/memo-ttl";
import { NO_PICKS_FUNCTION, withPicksFunction } from "./beacon/latest-picks.test-support";
import { runCalculateBeaconValues } from "./calculate-beacon-values";

/** A recompute with a flattened position writes no value and no pick. */

const players = vi.hoisted(() => ({
  ids: (position: string) => Array.from({ length: 30 }, (_, i) => `${position}-${i}`),
}));

vi.mock("./beacon/signals/source-value", () => ({
  gatherSourceValues: async () => {
    const all = [...players.ids("WR"), ...players.ids("RB")];
    return {
      byFormat: new Map([
        ["f1", new Map([["ktc", all.map((playerId, i) => ({ playerId, value: 9000 - i * 50 }))]])],
      ]),
      positionByPlayer: new Map(all.map((id) => [id, id.slice(0, 2)])),
      freshness: [],
    };
  },
}));
vi.mock("./beacon/derive", () => ({ gatherTeBoost: async () => new Map() }));
vi.mock("./beacon/stat-profiles", () => ({
  materializeStatProfiles: async () => ({ profiles: 0 }),
}));
vi.mock("./beacon/signals/manual", async (original) => ({
  ...(await original<typeof import("./beacon/signals/manual")>()),
  loadManualSignals: async () => [],
}));

const band = (position: string, floor: number, ceiling: number) => ({
  position,
  format_config_id: null,
  floor,
  ceiling,
});

function seed(wr: ReturnType<typeof band>) {
  return fakeDb({
    source_registry: [
      {
        slug: "ffbeacon",
        supported_format_slugs: ["dynasty-ppr-std"],
        is_active: true,
        data_type: [],
      },
    ],
    format_configs: [
      { id: "f1", slug: "dynasty-ppr-std", league_type: "dynasty", te_premium_bonus: 0 },
    ],
    beacon_signal_weights: [
      { signal_type: "source_value", source_slug: "ktc", weight: 1, is_enabled: true },
    ],
    beacon_value_bands: [wr, band("RB", 1, 10000)],
    draft_pick_values: [
      {
        id: "p1",
        source: "ktc",
        format_config_id: "f1",
        season: 2027,
        round: 1,
        pick_position: "early",
        value: 5000,
        captured_at: "2026-12-25T00:00:00Z",
      },
    ],
  });
}

const writes = (db: ReturnType<typeof fakeDb>, table: string) =>
  db.log.filter((entry) => entry.table === table && entry.op === "upsert");

beforeEach(() => bustMemo("settings:beacon"));

/** The run with the pick function missing, so picks come from the stored rows. */
const calculate = (db: ReturnType<typeof fakeDb>) =>
  runCalculateBeaconValues(withPicksFunction(db.client, NO_PICKS_FUNCTION));

describe("runCalculateBeaconValues with a flattened position", () => {
  it("writes values and picks on a healthy run", async () => {
    const db = seed(band("WR", 1, 10000));
    await calculate(db);
    expect(writes(db, "player_value_history")).not.toHaveLength(0);
    expect(writes(db, "draft_pick_values")).not.toHaveLength(0);
  });

  it("ignores a floor set on a copied board, which the engine never applies", async () => {
    const db = seed(band("WR", 1, 10000));
    db.tables.source_registry[0].supported_format_slugs = ["dynasty-ppr-std", "dynasty-ppr-tep"];
    db.tables.format_configs.push({
      id: "f2",
      slug: "dynasty-ppr-tep",
      league_type: "dynasty",
      te_premium_bonus: 0.5,
    });
    db.tables.beacon_value_bands.push({ ...band("WR", 9500, 10000), format_config_id: "f2" });
    await calculate(db);
    expect(writes(db, "player_value_history")).not.toHaveLength(0);
  });

  it("writes neither and marks the run as an error", async () => {
    const db = seed(band("WR", 0, 0));
    await expect(calculate(db)).rejects.toThrow(
      "dynasty-ppr-std WR (30 of 30)",
    );
    expect(writes(db, "player_value_history")).toEqual([]);
    expect(writes(db, "draft_pick_values")).toEqual([]);
    expect(db.tables.beacon_value_runs[0]).toMatchObject({
      status: "error",
      error: expect.stringContaining("were not saved"),
    });
  });
});
