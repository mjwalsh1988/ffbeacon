import { describe, expect, it } from "vitest";
import type { BuilderSideView, BuilderView } from "./builder-view";
import { readerSideText, toReaderView } from "./reader-sides";

describe("readerSideText", () => {
  it.each([
    [
      "Side A wins by 26.8% of total trade value.",
      "What you receive is worth more by 26.8% of total trade value.",
    ],
    [
      "Side B wins by 4% of total trade value.",
      "What you send is worth more by 4% of total trade value.",
    ],
    [
      "Side A receives several lower-value pieces, so depth beyond the top 3 assets is discounted.",
      "What you receive includes several lower-value pieces, so depth beyond the top 3 assets is discounted.",
    ],
    [
      "Side B carries the more concentrated package, so the smaller pieces on the other side, the ones worth under half the best asset in the deal, count for less than their face value.",
      "What you send is the more concentrated package, so the smaller pieces on the other side, the ones worth under half the best asset in the deal, count for less than their face value.",
    ],
    [
      "Side B receives the strongest individual asset in the deal.",
      "What you send includes the strongest individual asset in the deal.",
    ],
  ])("rewrites a template: %s", (from, to) => {
    expect(readerSideText(from)).toBe(to);
  });

  it("capitalizes only where a sentence starts", () => {
    expect(readerSideText("Signal Check says Side A wins by 5%. Side B receives depth.")).toBe(
      "Signal Check says what you receive is worth more by 5%. What you send includes depth.",
    );
    expect(readerSideText("Leans Side B")).toBe("Leans what you send");
  });

  it("handles a possessive", () => {
    expect(readerSideText("Side A's package beats Side B's package.")).toBe(
      "The receiving side's package beats the sending side's package.",
    );
  });

  it("leaves everything else alone", () => {
    for (const text of ["Sideline A wins", "Inside A", "Side Array", "Fair Trade", "Fleeced", ""]) {
      expect(readerSideText(text)).toBe(text);
    }
  });
});

describe("toReaderView", () => {
  const side = (key: "a" | "b"): BuilderSideView => ({
    side: key,
    teamLabel: key === "a" ? "Alphas" : "Betas",
    assets: [],
    total: 1,
    adjustment: null,
    adjustmentPct: null,
  });
  const view = {
    verdictLabel: "Side B wins.",
    explanation: "Side B wins. Side B receives depth.",
    winnerSide: "b",
    sides: [side("a"), side("b")],
  } as unknown as BuilderView;

  it("puts what you send first, in the reader's words, and keeps the keys", () => {
    const before = structuredClone(view);
    const out = toReaderView(view);
    expect(out.verdictLabel).toBe("What you send is worth more.");
    expect(out.explanation).toBe("What you send is worth more. What you send includes depth.");
    expect(out.sides.map((s) => [s.side, s.teamLabel])).toEqual([
      ["b", "You send"],
      ["a", "You receive"],
    ]);
    expect(out.winnerSide).toBe("b");
    expect(view).toEqual(before);
  });
});
