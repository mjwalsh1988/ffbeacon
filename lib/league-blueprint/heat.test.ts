import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GRADE_TICKS, HEAT_HEX, activityTicks, heatLevel, heatStops, meterGeometry, meterSvg } from "./heat";

describe("heat scale", () => {
  it("steps at 3, 5, 7 and 9", () => {
    expect([1, 2.9, 3, 4.9, 5, 6.9, 7, 8.9, 9, 10].map((g) => heatLevel(g))).toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    expect(heatLevel(76, 100)).toBe(4);
  });

  it("uses the same colors in a picture as the night page", () => {
    const css = readFileSync("app/globals.css", "utf8");
    for (const [level, hex] of Object.entries(HEAT_HEX)) {
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(" ");
      // Once for the night edition and once for the band.
      expect(css.split(`--c-heat-${level}: ${rgb};`)).toHaveLength(3);
    }
  });

  it("places the stops in order along the arc", () => {
    const offsets = heatStops().map((s) => s.offset);
    expect([...offsets].sort((a, b) => a - b)).toEqual(offsets);
    expect(offsets[2]).toBeGreaterThan(0.5);
  });
});

describe("meter geometry", () => {
  it("fills to the figure, and draws no fill at zero", () => {
    const m = meterGeometry(0.5, GRADE_TICKS);
    expect(m.fill.endsWith("200 50")).toBe(true);
    expect(m.needle).toContain("200,24");
    expect(meterGeometry(0, GRADE_TICKS).fill).toBe("");
    expect(meterGeometry(4, GRADE_TICKS).fill).toBe(meterGeometry(1, GRADE_TICKS).fill);
  });

  it("cuts sections at the inner ticks and labels every tick", () => {
    const m = meterGeometry(0.6, GRADE_TICKS);
    expect(m.gaps).toHaveLength(4);
    expect(m.labels.map((l) => l.text)).toEqual(["0", "3", "5", "7", "9", "10"]);
    expect(meterGeometry(0.6, activityTicks([34, 66])).labels.map((l) => l.text)).toEqual(["0", "34", "66", "100"]);
  });

  it("keeps every mark inside the box", () => {
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const m = meterGeometry(f, GRADE_TICKS);
      for (const [x, y] of m.needle.split(" ").map((p) => p.split(",").map(Number))) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(m.width);
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(m.height);
      }
    }
  });

  it("draws a picture version with one needle", () => {
    const svg = meterSvg(meterGeometry(0.6, GRADE_TICKS), { width: 300, ground: "#000", ink: "#fff" });
    expect(svg.match(/<polygon/g)).toHaveLength(1);
    expect(svg.match(/<line /g)).toHaveLength(4);
  });
});
