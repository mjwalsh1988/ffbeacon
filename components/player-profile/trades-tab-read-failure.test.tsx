/** A failed Trades tab keeps its heading, with the sentence under it. */
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/player-profile-cache", () => ({
  findPlayerTradesCached: () => Promise.reject(new Error("timeout")),
}));
vi.mock("@/lib/player-trade-grades", () => ({ loadPlayerTradeGradesCached: vi.fn() }));
vi.mock("@/lib/decision-values-names", () => ({ loadDecisionValuesNames: vi.fn() }));

const { TradesTab } = await import("./trades-tab");

it("says trades could not be loaded under the Trades heading", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const html = renderToStaticMarkup(
    await TradesTab({ player: {} as never, context: {} as never, sleeperId: "99" }),
  );
  expect(html).toMatch(/<h2[^>]*>Trades<\/h2>[\s\S]*We could not load trades/);
  expect(html).not.toContain("No trades in our system");
});
