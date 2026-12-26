import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";
import { bustMemo } from "@/lib/memo-ttl";
import { NO_PICKS_FUNCTION, withPicksFunction } from "./beacon/latest-picks.test-support";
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

/** The run with the pick function missing, so picks come from the stored rows. */
const calculate = (db: ReturnType<typeof fakeDb>) =>
  runCalculateBeaconValues(withPicksFunction(db.client, NO_PICKS_FUNCTION));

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
    await calculate(db);
    expect(
      valueWrites(db).map((w) => [w.length, [...new Set(w.map((r) => r.format_config_id))]]),
    ).toEqual([
      [698, ["f1"]],
      [698, ["f2"]],
    ]);
  });

  it("fails a run that worked out nothing, and writes nothing", async () => {
    const db = seed(["dynasty-ppr-std"], false);
    await expect(calculate(db)).rejects.toThrow("nothing was written");
    expect(valueWrites(db)).toEqual([]);
    expect(db.tables.beacon_value_runs[0]).toMatchObject({ status: "error" });
  });

  const stored = {
    format_config_id: "f3",
    source: "ffbeacon",
    captured_at: "2026-12-25T09:30:00Z",
  };

  it("names each empty board that had values and the missing picks as failed steps", async () => {
    const db = seed(["dynasty-ppr-std", "redraft-ppr-std"]);
    db.tables.player_value_history = [stored];
    const result = await calculate(db);
    expect(result.failedSteps).toEqual([
      "values redraft-ppr-std: no rows were worked out, so the old values stay",
      "values picks: no dynasty pick rows were written, so the old pick values stay",
    ]);
  });

  it("raises no alert for an empty board that never had values", async () => {
    const db = seed(["dynasty-ppr-std", "redraft-ppr-std"]);
    db.tables.player_value_history = [{ ...stored, source: "ktc" }];
    const result = await calculate(db);
    expect(result.perFormat).toContainEqual({ slug: "redraft-ppr-std", rows: 0, skipped: 0 });
    expect(result.failedSteps.some((s) => s.includes("redraft"))).toBe(false);
  });

  it("reports an empty board when it cannot tell whether it had values", async () => {
    const db = seed(["dynasty-ppr-std", "redraft-ppr-std"]);
    db.failNext("player_value_history", "select");
    const result = await calculate(db);
    expect(result.failedSteps.some((s) => s.includes("redraft"))).toBe(true);
  });

  it("writes one row a pick, keeps an unlisted one at its last price and names it", async () => {
    const db = seed(["dynasty-ppr-std"]);
    const pick = (season: number, value: number, captured_at: string) => ({
      season,
      round: 1,
      pick_position: "early",
      format_config_id: "f1",
      value,
      metadata: {},
      captured_at,
    });
    const result = await runCalculateBeaconValues(
      withPicksFunction(db.client, {
        data: [pick(2026, 6100, "2026-09-07T07:00:00Z"), pick(2027, 5000, "2026-12-26T07:00:00Z")],
        error: null,
      }),
    );
    const written = db.log.find((e) => e.table === "draft_pick_values" && e.op === "upsert")
      ?.value as unknown as Array<{ season: number; value: number }>;
    expect(written.map((p) => [p.season, p.value])).toEqual([
      [2026, 6100],
      [2027, 5000],
    ]);
    expect(result.picksNotListed).toEqual(["2026 (1 price, last listed Sep 7, 2026)"]);
    expect(db.tables.beacon_value_runs[0].notes).toContain(
      "Picks the price source no longer lists, kept at their last price: 2026 (1 price, last listed Sep 7, 2026).",
    );
    // The history itself is not read when the function answers.
    expect(db.log.some((e) => e.table === "draft_pick_values" && e.op === "select")).toBe(false);
  });
});
