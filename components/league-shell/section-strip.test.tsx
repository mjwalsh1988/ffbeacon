import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SectionStrip, stripEdges } from "./section-strip";

describe("stripEdges", () => {
  it("shows only the right arrow at the start", () => {
    expect(stripEdges(0, 300, 700)).toEqual({ left: false, right: true });
  });

  it("shows both in the middle", () => {
    expect(stripEdges(200, 300, 700)).toEqual({ left: true, right: true });
  });

  it("shows only the left arrow at the end, within a pixel", () => {
    expect(stripEdges(399.5, 300, 700)).toEqual({ left: true, right: false });
  });

  it("shows neither when the row fits", () => {
    expect(stripEdges(0, 700, 700)).toEqual({ left: false, right: false });
  });
});

describe("SectionStrip", () => {
  const html = renderToStaticMarkup(
    <SectionStrip currentKey="a">
      <li>One</li>
    </SectionStrip>,
  );

  it("starts on the column edge and wraps from lg", () => {
    expect(html).toContain("scroll-px-6");
    expect(html).toContain("lg:flex-wrap lg:overflow-visible");
    expect(html).not.toContain("invisible");
  });
});
