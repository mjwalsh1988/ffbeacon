import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RangeNav } from "./range-nav";

vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return { default: (props: Record<string, unknown>) => h("a", props) };
});

describe("RangeNav", () => {
  const markup = renderToStaticMarkup(
    createElement(RangeNav, {
      sleeperLeagueId: "123",
      weeks: [14, 15],
      current: null,
      playoffWeekStart: 15,
      linkUsername: null,
    }),
  );

  it("positions every item, so the hidden playoff text stays inside the scroller", () => {
    const items = markup.match(/<li [^>]*>/g) ?? [];
    expect(items).toHaveLength(3);
    for (const item of items) expect(item).toMatch(/class="relative /);
  });

  it("still lists every week and says which one is a playoff week", () => {
    expect(markup).toContain("Week 14");
    expect(markup).toContain("Week 15");
    expect(markup.match(/, playoffs/g)).toHaveLength(1);
  });
});
