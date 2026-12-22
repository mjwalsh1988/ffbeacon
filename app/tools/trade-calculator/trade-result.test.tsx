import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { BuilderView } from "@/lib/signal-check/builder-view";
import { TradeResult } from "./trade-result";

vi.mock("./asset-avatar", () => ({ AssetAvatar: () => null }));

const asset = (name: string, value: number | null, noValue: boolean) => ({
  name,
  detail: null,
  value,
  noValue,
  unpriced: false,
});

const view = {
  graded: false,
  resultLabel: "Result",
  verdictLabel: "No verdict",
  formatDisplay: "Dynasty",
  explanation: "Explained.",
  sides: [
    { side: "a", teamLabel: null, total: 0, assets: [asset("2029 5th", 0, true)] },
    {
      side: "b",
      teamLabel: null,
      total: 500,
      assets: [asset("Priced", 500, false), asset("Unpriced", 0, true)],
    },
  ],
} as unknown as BuilderView;

describe("a side total with unpriced assets", () => {
  it("says no market value in words and notes what was left out", () => {
    const html = renderToStaticMarkup(
      <TradeResult view={view} shareUrl={null} copied={false} onCopy={() => {}} />,
    );
    expect(html).not.toContain(">0<");
    // One side total and two asset rows.
    expect(html.split(">No market value<")).toHaveLength(4);
    expect(html).toContain("1 asset with no market value is not counted.");
  });
});
