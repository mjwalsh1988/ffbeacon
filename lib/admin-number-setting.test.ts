import { describe, expect, it } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";
import { parseNumberSetting } from "./admin-number-setting";
import { checkNumberSetting } from "./admin-number-setting-check";
import { assertNotFloored } from "./beacon/floor-guard";

describe("number settings", () => {
  it.each(["", "  "])("refuses a blank box %j", (raw) => {
    expect(parseNumberSetting("anything", raw)).toMatchObject({ ok: false });
  });

  it("takes any other number for a key with no range", () => {
    expect(parseNumberSetting("anything", "-5")).toEqual({ ok: true, value: -5 });
    expect(parseNumberSetting("anything", "abc")).toMatchObject({ ok: false });
  });

  it("holds a known key to its range", () => {
    expect(parseNumberSetting("factor_max", "0")).toEqual({
      ok: false,
      error: "Enter a number from 1 to 5.",
    });
    expect(parseNumberSetting("bd_run_weekday", "1.5")).toEqual({
      ok: false,
      error: "Enter a whole number from 0 to 6.",
    });
    expect(parseNumberSetting("pick_value_multiplier", "0.85")).toEqual({ ok: true, value: 0.85 });
  });

  it.each([
    ["factor_max", "0.9"],
    ["factor_min", "1.1"],
    ["ai_max_calls", "1001"],
    ["signal_check_autocomplete_min", "2"],
  ])("refuses %s of %s", (key, raw) => {
    expect(parseNumberSetting(key, raw)).toMatchObject({ ok: false });
  });

  it("refuses a minimum above its maximum, from either side", async () => {
    const db = fakeDb({
      beacon_settings: [
        // Out of range already, as a row written by hand could be.
        { key: "factor_min", value: 1.2 },
        { key: "signal_check_confidence_high_min", value: 70 },
        { key: "signal_check_confidence_low_max", value: 40 },
      ],
    });
    expect(await checkNumberSetting(db.client, "factor_max", "1.1")).toMatchObject({ ok: false });
    expect(await checkNumberSetting(db.client, "factor_max", "1.5")).toEqual({
      ok: true,
      value: 1.5,
    });
    expect(
      await checkNumberSetting(db.client, "signal_check_confidence_low_max", "80"),
    ).toMatchObject({ ok: false });
    expect(
      await checkNumberSetting(db.client, "signal_check_confidence_high_min", "30"),
    ).toMatchObject({ ok: false });
  });

  it("saves nothing when the other half cannot be read", async () => {
    const db = fakeDb();
    db.failNext("beacon_settings", "select");
    expect(await checkNumberSetting(db.client, "factor_max", "2")).toMatchObject({ ok: false });
  });
});

describe("floored board guard", () => {
  const rows = (position: string, value: number, count: number, format = "dynasty") =>
    Array.from({ length: count }, () => ({ format, position, value, floor: 1 }));

  it("stops one flattened position however small its share of the run", () => {
    expect(() => assertNotFloored([...rows("WR", 1, 30), ...rows("RB", 500, 500)])).toThrow(
      "dynasty WR (30 of 30)",
    );
  });

  it("stops one flattened board among healthy ones", () => {
    expect(() =>
      assertNotFloored([...rows("WR", 1, 30, "redraft"), ...rows("WR", 500, 500)]),
    ).toThrow("redraft WR");
  });

  it("counts a floor that is not whole as the value it is saved as", () => {
    const stored = Array.from({ length: 30 }, () => ({
      format: "dynasty",
      position: "WR",
      value: 2,
      floor: 1.5,
    }));
    expect(() => assertNotFloored(stored)).toThrow("dynasty WR");
  });

  it("lets half or fewer through, and ignores other positions and tiny groups", () => {
    expect(() => assertNotFloored([...rows("WR", 1, 50), ...rows("WR", 500, 50)])).not.toThrow();
    expect(() => assertNotFloored([...rows("K", 0, 200), ...rows("LB", 1, 200)])).not.toThrow();
    expect(() => assertNotFloored(rows("QB", 1, 19))).not.toThrow();
  });
});
