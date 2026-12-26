import { afterEach, describe, expect, it, vi } from "vitest";
import { runBuildBeaconProjections } from "@/lib/build-beacon-projections";
import { runCalculateDefenseSplits } from "@/lib/calculate-defense-splits";
import { fakeDb } from "@/lib/membership/test-db";
import { DEFAULT_POWER_PULSE_SETTINGS } from "./default-settings";
import { loadPowerPulseSettingsForJob } from "./job-settings";

const TABLE = "league_power_pulse_settings";

describe("loadPowerPulseSettingsForJob (audit 310)", () => {
  afterEach(() => vi.useRealTimers());

  it("uses the defaults only when nothing has been saved", async () => {
    expect(await loadPowerPulseSettingsForJob(fakeDb().client)).toEqual(DEFAULT_POWER_PULSE_SETTINGS);
  });

  it("uses the saved values", async () => {
    const db = fakeDb({ [TABLE]: [{ id: "global", settings: { reliability: { priorGames: 41 } } }] });
    expect((await loadPowerPulseSettingsForJob(db.client)).reliability.priorGames).toBe(41);
  });

  it("tries a dropped connection again", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = fakeDb({ [TABLE]: [{ id: "global", settings: { reliability: { priorGames: 41 } } }] });
    db.failNext(TABLE, "select", { message: "fetch failed" });
    const pending = loadPowerPulseSettingsForJob(db.client);
    await vi.runAllTimersAsync();
    expect((await pending).reliability.priorGames).toBe(41);
  });

  it("gives up after three tries", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const db = fakeDb();
    for (let i = 0; i < 5; i += 1) db.failNext(TABLE, "select", { message: "fetch failed" });
    const refused = expect(loadPowerPulseSettingsForJob(db.client)).rejects.toThrow("could not be read");
    await vi.runAllTimersAsync();
    await refused;
    expect(db.log).toHaveLength(3);
  });

  it.each([
    ["the projection build", runBuildBeaconProjections],
    ["the defense splits", runCalculateDefenseSplits],
  ])("stops %s before it writes anything", async (_name, run) => {
    const db = fakeDb();
    db.failNext(TABLE, "select", { message: "permission denied" });
    await expect(run(db.client)).rejects.toThrow("could not be read");
    expect(db.log.map((e) => e.op)).toEqual(["select"]);
  });
});
