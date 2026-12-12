import { describe, it, expect } from "vitest";
import { POSITION_SERIES, markerPath, type SeriesStyle } from "./chart-kit";
import { PULSE_POSITIONS } from "@/lib/power-pulse/types";

const MARKERS: SeriesStyle["marker"][] = ["circle", "square", "diamond", "triangle", "cross", "star"];

describe("markerPath", () => {
  it("returns a non-empty path for every marker shape", () => {
    for (const marker of MARKERS) {
      const d = markerPath(marker, 10, 10, 4);
      expect(d.length).toBeGreaterThan(0);
      expect(d.startsWith("M")).toBe(true);
    }
  });

  it("returns a distinct path string for every shape", () => {
    const paths = MARKERS.map((marker) => markerPath(marker, 10, 10, 4));
    expect(new Set(paths).size).toBe(MARKERS.length);
  });
});

describe("POSITION_SERIES", () => {
  it("carries an entry for every pulse position", () => {
    for (const position of PULSE_POSITIONS) {
      expect(POSITION_SERIES[position]).toBeDefined();
    }
  });

  it("pins QB to ink and RB to violet", () => {
    expect(POSITION_SERIES.QB.color).toBe("rgb(var(--c-ink))");
    expect(POSITION_SERIES.RB.color).toBe("rgb(var(--c-violet-ink))");
  });

  it("gives every position a pairwise-distinct color", () => {
    const colors = PULSE_POSITIONS.map((p) => POSITION_SERIES[p].color);
    expect(new Set(colors).size).toBe(PULSE_POSITIONS.length);
  });

  it("gives every position a pairwise-distinct dash pattern", () => {
    const dashes = PULSE_POSITIONS.map((p) => POSITION_SERIES[p].dash ?? "solid");
    expect(new Set(dashes).size).toBe(PULSE_POSITIONS.length);
  });

  it("gives every position a pairwise-distinct marker shape", () => {
    const markers = PULSE_POSITIONS.map((p) => POSITION_SERIES[p].marker);
    expect(new Set(markers).size).toBe(PULSE_POSITIONS.length);
  });

  it("writes every color as a theme token variable, and every image color as hex", () => {
    for (const position of PULSE_POSITIONS) {
      expect(POSITION_SERIES[position].color).toMatch(/^rgb\(var\(--c-[a-z-]+\)( \/ [0-9.]+)?\)$/);
      expect(POSITION_SERIES[position].imageColor).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });
});

describe("POSITION_SERIES across all nine positions (IDP-103)", () => {
  const NINE = PULSE_POSITIONS;
  const style = (p: string) => POSITION_SERIES[p as keyof typeof POSITION_SERIES];

  it("carries a style for every offensive and defensive position", () => {
    for (const p of NINE) expect(style(p)).toBeDefined();
  });

  it("keeps color, dash and marker pairwise distinct over the nine", () => {
    expect(new Set(NINE.map((p) => style(p).color)).size).toBe(NINE.length);
    expect(new Set(NINE.map((p) => style(p).dash ?? "solid")).size).toBe(NINE.length);
    expect(new Set(NINE.map((p) => style(p).marker)).size).toBe(NINE.length);
  });

  it("draws a distinct path for the three new marker shapes", () => {
    const shapes: SeriesStyle["marker"][] = ["pentagon", "triangle-down", "hourglass", ...MARKERS];
    const paths = shapes.map((m) => markerPath(m, 10, 10, 4));
    expect(new Set(paths).size).toBe(shapes.length);
  });

});

describe("PLAYER_SERIES after the widening (IDP-120, hazard E)", () => {
  it("still opens with the six offensive styles and holds eight entries", async () => {
    const { PLAYER_SERIES } = await import("./chart-kit");
    expect(PULSE_POSITIONS).toHaveLength(9);
    expect(PLAYER_SERIES).toHaveLength(8);
    expect(PLAYER_SERIES.slice(0, 6)).toEqual(
      (["QB", "RB", "WR", "TE", "K", "DEF"] as const).map((p) => POSITION_SERIES[p]),
    );
  });
});
