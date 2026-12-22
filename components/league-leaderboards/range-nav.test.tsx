import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RangeNav } from "./range-nav";

let search = "";
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search),
}));

vi.mock("next/link", async () => {
  const { createElement: h } = await import("react");
  return { default: (props: Record<string, unknown>) => h("a", props) };
});

describe("RangeNav", () => {
  const render = (weeks: number[]) =>
    renderToStaticMarkup(
      createElement(RangeNav, {
        sleeperLeagueId: "123",
        weeks,
        current: null,
        playoffWeekStart: 15,
        linkUsername: null,
      }),
    );
  const markup = render([14, 15]);
  /** Each link's text, as its accessible name reads. */
  const linkNames = (html: string) =>
    [...html.matchAll(/<a [^>]*>(.*?)<\/a>/g)].map((m) =>
      m[1].replace(/<[^>]*>/g, ""),
    );

  it("positions every item, so nothing inside one escapes the scroller", () => {
    const items = markup.match(/<li [^>]*>/g) ?? [];
    expect(items).toHaveLength(3);
    for (const item of items) expect(item).toMatch(/class="relative /);
  });

  it("lists every week and says which one is a playoff week, in one text", () => {
    expect(linkNames(markup)).toEqual(["Season", "Week 14", "Week 15 Playoffs"]);
    expect(markup.match(/Playoffs/g)).toHaveLength(1);
    expect(markup).not.toContain("aria-hidden");
    expect(markup).not.toContain("sr-only");
    expect(markup).not.toContain("marks a playoff week");
  });

  it("says the weeks are finished ones and names the latest", () => {
    expect(markup).toContain('aria-label="Season or a finished week"');
    expect(markup).toContain("Finished weeks only. Week 15 is the latest.");
    expect(render([3, 1, 2])).toContain("Week 3 is the latest.");
  });

  it("keeps the rest of the address and changes only the week", () => {
    search = "source=ktc&week=14";
    const html = render([14, 15]);
    search = "";
    expect(html).toContain('href="/leagues/123/leaderboards?source=ktc#leaderboard-range"');
    expect(html).toContain(
      'href="/leagues/123/leaderboards?source=ktc&amp;week=15#leaderboard-range"',
    );
  });

  it("has no line with no finished week", () => {
    expect(render([])).not.toContain("Finished weeks only");
  });
});
