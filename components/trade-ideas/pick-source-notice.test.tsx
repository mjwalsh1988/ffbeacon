import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PickSourceNotice } from "./pick-source-notice";

describe("PickSourceNotice", () => {
  it("says only some picks are borrowed when the source prices the rest", () => {
    const html = renderToStaticMarkup(
      <PickSourceNotice pickSourceDisplay="FF Beacon" sourceDisplay="KTC" partial />,
    );
    expect(html).toContain(
      ">Some draft pick values are from FF Beacon. KTC does not price every pick.</p>",
    );
  });

  it("is one plain sentence pair naming both sources", () => {
    const html = renderToStaticMarkup(
      <PickSourceNotice pickSourceDisplay="FF Beacon" sourceDisplay="Other" />,
    );
    expect(html).toContain(">Draft pick values are from FF Beacon. Other does not price picks.</p>");
    expect(html).not.toContain("aria-live");
  });

  it("says nothing when the reader's source priced the picks", () => {
    expect(renderToStaticMarkup(<PickSourceNotice pickSourceDisplay={null} sourceDisplay="KTC" />)).toBe("");
  });
});
