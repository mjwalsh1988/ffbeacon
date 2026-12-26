import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";
import { bustMemo } from "@/lib/memo-ttl";
import { runCalculateBeaconValues } from "./calculate-beacon-values";

/**
 * Each format is written in one statement, so a run that stops partway leaves
 * every board whole or untouched, and a board with no rows is a failure.
 */

const players = vi.hoisted(() => ({
  ids: Array.from({ length: 698 }, (_, i) => `WR-${i}`),
}));

vi.mock("./beacon/signals/source-value", () => ({
  gatherSourceValues: async () => ({
    byFormat: new Map([
      ["f1", new Map([["ktc", players.ids.map((playerId, i) => ({ playerId, value: 9000 - i * 10 }))]])],
    ]),
    positionByPlayer: new Map(players.ids.map((id) => [id, "WR"])),
    freshness: [],
  }),
}));
vi.mock("./beacon/derive", () => ({ gatherTeBoost: async () => new Map() }));
vi.mock("./beacon/stat-profiles", () => ({
  materializeStatProfiles: async () => ({ profiles: 0 }),
}));
vi.mock("./beacon/signals/manual", async (original) => ({
  ...(await original<typeof import("./beacon/signals/manual")>()),
  loadManualSignals: async () => [],
}));

beforeEach(() => bustMemo("settings:beacon"));

const seed = (slugs: string[], enabled = true) =>
  fakeDb({
    source_registry: [
      { slug: "ffbeacon", supported_format_slugs: slugs, is_active: true, data_type: [] },
    ],
    format_configs: [
      { id: "f1", slug: "dynasty-ppr-std", league_type: "dynasty", te_premium_bonus: 0 },
      { id: "f2", slug: "dynasty-ppr-tep", league_type: "dynasty", te_premium_bonus: 0.5 },
      { id: "f3", slug: "redraft-ppr-std", league_type: "redraft", te_premium_bonus: 0 },
    ],
    beacon_signal_weights: [
      { signal_type: "source_value", source_slug: "ktc", weight: 1, is_enabled: enabled },
    ],
    beacon_value_bands: [{ position: "WR", format_config_id: null, floor: 1, ceiling: 10000 }],
  });

const valueWrites = (db: ReturnType<typeof fakeDb>) =>
  db.log
    .filter((e) => e.table === "player_value_history" && e.op === "upsert")
    .map((e) => e.value as unknown as Array<{ format_config_id: string }>);

describe("runCalculateBeaconValues writing its values", () => {
  it("writes each board whole, in a write of its own", async () => {
    const db = seed(["dynasty-ppr-std", "dynasty-ppr-tep"]);
    await runCalculateBeaconValues(db.client);
    expect(
      valueWrites(db).map((w) => [w.length, [...new Set(w.map((r) => r.format_config_id))]]),
    ).toEqual([
      [698, ["f1"]],
      [698, ["f2"]],
    ]);
  });

  it("fails a run that worked out nothing, and writes nothing", async () => {
    const db = seed(["dynasty-ppr-std"], false);
    await expect(runCalculateBeaconValues(db.client)).rejects.toThrow("nothing was written");
    expect(valueWrites(db)).toEqual([]);
    expect(db.tables.beacon_value_runs[0]).toMatchObject({ status: "error" });
  });

  it("names each empty board and the missing picks as failed steps", async () => {
    const db = seed(["dynasty-ppr-std", "redraft-ppr-std"]);
    const result = await runCalculateBeaconValues(db.client);
    expect(result.failedSteps).toEqual([
      "values redraft-ppr-std: no rows were worked out, so the old values stay",
      "values picks: no dynasty pick rows were written, so the old pick values stay",
    ]);
  });
});
