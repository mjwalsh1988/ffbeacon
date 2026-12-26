import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LeagueTradeSides } from "./league-trade-sides";
import type { LeagueTrade } from "./use-league-trade";

const EMPTY = {
  myTeam: null,
  theirTeam: null,
  theirRosterId: null,
  otherTeams: [],
  picker: null,
  incoming: [],
  outgoing: [],
  valueIn: 0,
  valueOut: 0,
  assetsOf: () => [],
  teamOf: () => null,
} as unknown as LeagueTrade;

describe("league trade sides", () => {
  // The row and the two sides change shape together, or a tablet shows stacked
  // sides carrying a side by side border and padding.
  it("goes side by side at the same width as its two sides split", () => {
    const html = renderToStaticMarkup(<LeagueTradeSides trade={EMPTY} canAddPicks={false} />);
    expect(html).toContain("flex flex-col md:flex-row");
    expect(html).toContain("md:border-l");
    expect(html).toContain("md:pr-6");
    expect(html).not.toContain("lg:flex-row");
    expect(html).not.toContain("lg:border-l");
  });
});
