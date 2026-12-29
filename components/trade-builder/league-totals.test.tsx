import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BuilderTeam } from "./builder-types";
import type { BuildAsset } from "@/lib/trade-impact/types";
import { LeagueTotals } from "./league-totals";
import { sideSum, totalsSentence, type SideSum } from "./league-trade-assets";

const player = (playerId: string, value: number, noValue = false) => ({
  playerId,
  value,
  ...(noValue ? { noValue: true } : {}),
});

const TEAM = {
  players: [player("a", 3000), player("b", 1200), player("x", 0, true), player("y", 0, true)],
  picks: [],
} as unknown as BuilderTeam;

const sum = (...ids: string[]): SideSum =>
  sideSum(
    TEAM,
    ids.map((playerId): BuildAsset => ({ kind: "player", playerId })),
  );

const text = (valueIn: SideSum, valueOut: SideSum) =>
  renderToStaticMarkup(<LeagueTotals valueIn={valueIn} valueOut={valueOut} />)
    .replace(/<[^>]+>/g, "|")
    .split("|")
    .filter(Boolean);

describe("league trade totals", () => {
  it("counts priced and unpriced assets apart", () => {
    expect(sum("a", "x", "gone")).toEqual({ total: 3000, priced: 1, unpriced: 1 });
  });

  it("shows words for a side with nothing priced and compares nothing", () => {
    expect(text(sum("x"), sum("a", "b"))).toEqual([
      "You send",
      "4,200",
      "You receive",
      "No market value",
      "Value gap",
      "Not compared",
    ]);
    expect(totalsSentence(sum("x"), sum("a", "b"))).toBe(
      "You send 4,200 in value and receive an asset with no market value.",
    );
    expect(totalsSentence(sum("a"), sum("x"))).toBe(
      "You send an asset with no market value and receive 3,000 in value.",
    );
    expect(totalsSentence(sum("x", "y"), sum("x"))).toBe(
      "You send an asset with no market value and receive assets with no market value.",
    );
    // A plain number carries no count and always reads as its total.
    expect(totalsSentence(0, sum("x", "y"))).toBe(
      "You send assets with no market value and receive 0 in value.",
    );
  });

  it("sums the priced assets of a mixed side and says what is left out, once", () => {
    const note = "1 asset with no market value is not counted.";
    expect(text(sum("a", "x"), sum("b"))).toEqual([
      "You send",
      "1,200",
      "You receive",
      "3,000",
      "Value gap, you gain",
      "1,800",
      note,
    ]);
    expect(totalsSentence(sum("a", "x"), sum("b"))).toBe(
      `You send 1,200 in value and receive 3,000. You are up 1,800. ${note}`,
    );
    expect(totalsSentence(sum("a", "x"), sum("b", "y"))).toContain(
      "2 assets with no market value are not counted.",
    );
  });

  it("is unchanged when every asset is priced", () => {
    expect(totalsSentence(sum("b"), sum("a"))).toBe(
      "You send 3,000 in value and receive 1,200. You are down 1,800.",
    );
    expect(text(sum("b"), sum("a"))).toHaveLength(6);
  });

  it("is unchanged for empty sides", () => {
    expect(text(sum(), sum())).toEqual([
      "You send",
      "0",
      "You receive",
      "0",
      "Value gap, level",
      "0",
    ]);
    expect(totalsSentence(sum(), sum())).toBe(
      "You send 0 in value and receive 0. The two sides are level.",
    );
  });
});
