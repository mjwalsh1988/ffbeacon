/** "Free with an account" is on the home page only while the Game Plan is free. */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomeGamePlanStrip } from "./home-game-plan-strip";

const html = (strip: Parameters<typeof HomeGamePlanStrip>[0]["strip"]) =>
  renderToStaticMarkup(<HomeGamePlanStrip strip={strip} eyebrow="New" />);

describe("HomeGamePlanStrip", () => {
  it("shows the free strip while the Game Plan is free", () => {
    expect(html("free")).toContain("Free with an account.");
  });

  it("shows nothing when the Game Plan is premium and Beacon Plus cannot be offered", () => {
    expect(html(null)).toBe("");
  });

  it("shows the Beacon Plus offer in its place while there is one", () => {
    const offer = html({
      variant: "after",
      startDate: "February 1, 2027",
      monthlyCents: 799,
      reviewCents: null,
      boardLimit: null,
    });
    expect(offer).toContain("$7.99");
    expect(offer).not.toContain("Free with an account.");
  });
});
