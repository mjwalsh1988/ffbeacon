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
    expect(html).toContain(
      "flex flex-col md:grid md:grid-cols-2 md:[grid-template-rows:repeat(5,auto)]",
    );
    expect(html.match(/md:row-span-5 md:grid md:grid-cols-1 md:\[grid-template-rows:subgrid\]/g)).toHaveLength(2);
    expect(html).toContain("md:border-l");
    expect(html).toContain("md:pr-6");
    expect(html).not.toContain("lg:grid");
    expect(html).not.toContain("lg:border-l");
  });

  it("puts each side's total and add buttons in the same two rows", () => {
    const html = renderToStaticMarkup(<LeagueTradeSides trade={EMPTY} canAddPicks={false} />);
    const [send, receive] = html.split("</section>");
    for (const side of [send!, receive!]) {
      expect(side).toMatch(/<div class="mt-4 md:row-start-4"><p[^>]*>Total value 0<\/p><\/div>/);
      expect(side).toMatch(/<div class="mt-4 md:row-start-5">.*Add player/);
    }
  });

  it("names your team in text opposite the team select, send first", () => {
    const trade = {
      ...EMPTY,
      myTeam: { rosterId: 1, teamName: "Alphas", players: [], picks: [] },
    } as unknown as LeagueTrade;
    const html = renderToStaticMarkup(<LeagueTradeSides trade={trade} canAddPicks={false} />);
    const [send, receive] = html.split("</section>");
    expect(send).toContain('<p class="ss-field-label">Sending from</p>');
    expect(send).toContain(">Alphas</span>");
    expect(send).not.toContain("<select");
    expect(receive).toContain("<select");
    expect(html.indexOf("You send")).toBeLessThan(html.indexOf("You receive"));
  });
});
