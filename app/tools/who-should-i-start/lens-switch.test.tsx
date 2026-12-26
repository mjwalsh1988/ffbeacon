/** The offseason comparison shows the long-term lens alone. */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LensSwitch } from "./lens-switch";

const panels = { dynasty: "DYNASTY PANEL", "win-now": "NOW PANEL", "this-week": "WEEK PANEL" };

describe("LensSwitch", () => {
  it("offers no chooser and renders one panel when held to a lens", () => {
    const html = renderToStaticMarkup(<LensSwitch panels={panels} only="dynasty" />);
    expect(html).toContain("DYNASTY PANEL");
    expect(html).not.toContain("WEEK PANEL");
    expect(html).not.toContain("NOW PANEL");
    expect(html).not.toContain("Win now");
    expect(html).not.toContain("<button");
  });

  it("offers all three otherwise", () => {
    const html = renderToStaticMarkup(<LensSwitch panels={panels} />);
    expect(html.match(/<button/g)).toHaveLength(3);
    expect(html).toContain("WEEK PANEL");
  });
});
