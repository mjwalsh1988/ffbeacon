import { describe, expect, it } from "vitest";
import { positionSupply } from "./starter-need";
import { supplyLevel, supplyText, supplyWarning } from "./supply-level";
import { buildSyntheticPool } from "./test-fixtures";

const te = (good: number, owed: number) => ({ position: "TE" as const, good, owed, started: 12 });
const rb = (good: number, owed: number) => ({ position: "RB" as const, good, owed, started: 24 });
const BOTH = new Set(["TE", "RB"] as const);

describe("how thin a position is", () => {
  it("has a level for each count", () => {
    expect(supplyLevel(te(5, 4))).toBe("thin");
    expect(supplyLevel(te(6, 4))).toBe("plenty");
    expect(supplyLevel(te(1, 3))).toBe("last");
    expect(supplyLevel(te(0, 3))).toBe("none");
    expect(supplyLevel(te(0, 0))).toBe("set");
  });

  it("is never thin while more than half the league's spots have a good player left", () => {
    expect(supplyLevel(te(7, 12))).toBe("plenty");
    const pool = buildSyntheticPool();
    const need = { QB: 2, RB: 2, WR: 3, TE: 1 };
    const levels = positionSupply({ pool, board: pool, picks: [], teams: 12, need }).map((supply) => supplyLevel(supply));
    expect(levels).toEqual(["plenty", "plenty", "plenty", "plenty"]);
  });
});

describe("the spoken warning", () => {
  const said = (...args: Parameters<typeof supplyWarning>) => supplyText(supplyWarning(...args));

  it("comes when a needed position gets thinner, and not while it stays so", () => {
    expect(supplyWarning([te(6, 4)], [te(5, 4)], BOTH)).toEqual([
      { once: "supply-TE-thin", text: "Tight ends are running thin. 5 good ones left and 4 spots to fill." },
    ]);
    expect(said([te(6, 4)], [te(5, 4)], BOTH)).toBe(
      "Tight ends are running thin. 5 good ones left and 4 spots to fill. You still need one.",
    );
    expect(supplyWarning([te(5, 4)], [te(4, 4)], BOTH)).toEqual([]);
    expect(said([te(2, 1)], [te(1, 1)], BOTH)).toBe(
      "One good tight end is left and 1 spot to fill. You still need one.",
    );
    expect(said([te(1, 1)], [te(0, 1)], BOTH)).toBe("No good tight ends are left. You still need one.");
  });

  it("says nothing of a position the reader has filled, or one that got better", () => {
    expect(supplyWarning([te(6, 4)], [te(5, 4)], new Set(["RB"]))).toEqual([]);
    expect(supplyWarning([te(1, 1)], [te(3, 3)], BOTH)).toEqual([]);
  });

  it("joins two into one line, each with a key of its own", () => {
    const parts = supplyWarning([te(6, 4), rb(13, 10)], [te(5, 4), rb(12, 10)], BOTH);
    expect(supplyText(parts)).toMatch(/^Tight ends are running thin.* Running backs are running thin.* You still need them\.$/);
    expect(parts.map((part) => part.once)).toEqual(["supply-TE-thin", "supply-RB-thin"]);
  });
});
