import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";
import { bustMemo } from "@/lib/memo-ttl";
import {
  loadLongShotSettings,
  readLongShotSettingsForEdit,
  saveLongShotSettings,
} from "@/lib/long-shot/settings";
import { DEFAULT_LONG_SHOT_SETTINGS } from "@/lib/long-shot/default-settings";
import { readPowerPulseSettingsForEdit } from "@/lib/power-pulse/settings";
import { readSettingsRow, SETTINGS_CHANGED, writeSettingsRow } from "./admin-settings-row";

vi.mock("server-only", () => ({}));

const TABLE = "long_shot_settings";

beforeEach(() => {
  bustMemo("settings:long_shot");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("admin settings row", () => {
  it("tells a missing row from a failed read", async () => {
    const db = fakeDb();
    expect(await readSettingsRow(db.client, TABLE)).toEqual({
      ok: true,
      stored: null,
      updatedAt: null,
    });
    db.failNext(TABLE, "select");
    expect(await readSettingsRow(db.client, TABLE)).toEqual({ ok: false });
  });

  it("gives the form nothing to save after a failed read, while the public loader falls back", async () => {
    const db = fakeDb();
    db.failNext(TABLE, "select");
    expect(await readLongShotSettingsForEdit(db.client)).toEqual({ ok: false });
    db.failNext(TABLE, "select");
    expect(await loadLongShotSettings(db.client)).toEqual(DEFAULT_LONG_SHOT_SETTINGS);
  });

  it("saves twice from one form and refuses a second, older form", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-26T12:00:00Z"));
    const db = fakeDb();
    const first = await saveLongShotSettings(db.client, DEFAULT_LONG_SHOT_SETTINGS, "a", null);
    if (!first.ok) throw new Error(first.error);
    vi.setSystemTime(new Date("2026-12-26T12:01:00Z"));
    const second = await writeSettingsRow(db.client, TABLE, { n: 2 }, "a", first.updatedAt);
    expect(second.ok).toBe(true);
    const stale = await writeSettingsRow(db.client, TABLE, { n: 3 }, "b", first.updatedAt);
    expect(stale).toEqual({ ok: false, error: SETTINGS_CHANGED, changed: true });
    expect(db.tables[TABLE]).toHaveLength(1);
    expect(db.tables[TABLE][0].settings).toEqual({ n: 2 });
    vi.useRealTimers();
  });

  it.each([
    [{ idp: { enabled: true }, opponent: { positionReliability: { DL: 0.33 } } }, false],
    [{ weights: 5 }, true],
    [{ opponent: { positionReliability: "x" } }, true],
    ["nonsense", true],
  ])("says whether the Power Pulse row %j is invalid", async (settings, invalid) => {
    const db = fakeDb({
      league_power_pulse_settings: [{ id: "global", settings, updated_at: "2026-12-26T12:00:00Z" }],
    });
    expect(await readPowerPulseSettingsForEdit(db.client)).toMatchObject({ ok: true, invalid });
  });

  it("refuses a version that is not a time", async () => {
    const db = fakeDb();
    const result = await writeSettingsRow(db.client, TABLE, {}, "a", "soon");
    expect(result.ok).toBe(false);
    expect(db.log).toEqual([]);
  });

  it("reports a failed write as a failure, not as a change", async () => {
    const db = fakeDb();
    db.failNext(TABLE, "insert");
    expect(await writeSettingsRow(db.client, TABLE, {}, "a", null)).toEqual({
      ok: false,
      error: "boom",
      changed: false,
    });
  });
});
