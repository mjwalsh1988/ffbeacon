import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LastThreeFinishes, SeasonFinishesRail } from "./positional-finishes";

describe("a season still being played", () => {
  it("is labeled to date in the row of finishes", () => {
    const html = renderToStaticMarkup(
      <LastThreeFinishes
        position="WR"
        finishes={[
          { season: 2026, finish: 4, toDate: true },
          { season: 2025, finish: 7 },
        ]}
      />,
    );
    expect(html).toContain('aria-label="2026 finish to date: WR4"');
    expect(html).toContain(">2026 to date<");
    expect(html).toContain('aria-label="2025 finish: WR7"');
    expect(html).not.toContain("2025 to date");
  });

  it("is labeled to date for a defender", () => {
    const html = renderToStaticMarkup(
      <LastThreeFinishes position="LB" finishes={[{ season: 2026, finish: 3, toDate: true }]} />,
    );
    expect(html).toContain('aria-label="2026 finish to date: 3rd among linebackers"');
  });

  it("is labeled to date in the sidebar list", () => {
    const html = renderToStaticMarkup(
      <SeasonFinishesRail
        position="WR"
        finishes={[
          { season: 2026, scoring: "pts_ppr", finish: 4, totalPoints: 100, playersRanked: 200, toDate: true },
          { season: 2025, scoring: "pts_ppr", finish: 7, totalPoints: 100, playersRanked: 200 },
        ]}
      />,
    );
    expect(html).toContain('aria-label="2026 positional finishes to date"');
    expect(html).toContain(">2026 to date<");
    expect(html).toContain('aria-label="2025 positional finishes"');
    expect(html).not.toContain("2025 to date");
  });
});
