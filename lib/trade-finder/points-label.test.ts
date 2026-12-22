import { describe, expect, it } from "vitest";
import { lineupChangeLabel, projPointsLabel } from "./points-label";

describe("projPointsLabel", () => {
  it("says a missing projection and a zero one in different words", () => {
    expect(projPointsLabel(null)).toBe("no projection");
    expect(projPointsLabel(0)).toBe("not expected to play");
  });

  it("never prints 0.0 for a tiny figure", () => {
    expect(projPointsLabel(0.03)).toBe("under 0.1 pts/wk");
    expect(projPointsLabel(-0.02)).toBe("under 0.1 pts/wk");
  });

  it("prints one decimal otherwise", () => {
    expect(projPointsLabel(14.2)).toBe("14.2 pts/wk");
  });
});

describe("lineupChangeLabel", () => {
  it("uses words for a missing figure and for no change", () => {
    expect(lineupChangeLabel(null)).toBe("No projection");
    expect(lineupChangeLabel(0)).toBe("No change");
    expect(lineupChangeLabel(0.04)).toBe("No change");
    expect(lineupChangeLabel(-0.04)).toBe("No change");
  });

  it("signs a real change", () => {
    expect(lineupChangeLabel(1.5)).toBe("+1.5");
    expect(lineupChangeLabel(-1.5)).toBe("-1.5");
  });
});
