import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { OrderTimeline } from "./order-timeline";

describe("order timeline", () => {
  const draw = (unread: boolean) =>
    renderToStaticMarkup(<OrderTimeline events={[]} messages={[]} unread={unread} />);

  it("says when part of the history did not load", () => {
    expect(draw(true)).toContain("Some of this history could not be loaded just now.");
    expect(draw(false)).not.toContain("could not be loaded");
  });
});
