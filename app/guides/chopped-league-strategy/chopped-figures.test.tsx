import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PriceDecayFigure } from "./chopped-figures";

describe("the price curve's text summary", () => {
  it("gives the middle price its own range, matching the chart's table", () => {
    const markup = renderToStaticMarkup(createElement(PriceDecayFigure));
    expect(markup).toContain("0.45 of that price between 30 and 50 percent");
    expect(markup).toContain("0.15 of it once fewer than 30 percent remain");
    expect(markup).not.toContain("between 0 and 30");
  });
});
