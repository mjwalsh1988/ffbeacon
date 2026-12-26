import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProjectionReportPanel } from "./projection-report";
import type { ProjectionReport } from "@/lib/season-pulse/types";

describe("season page wording", () => {
  it("says which week players beat the projection most often", () => {
    const report: ProjectionReport = {
      sourceName: "Sleeper",
      season: [],
      byWeek: [
        { week: 1, graded: 10, beatRate: 0.4 },
        { week: 2, graded: 10, beatRate: 0.62 },
      ],
      mostReliable: [],
      leastReliable: [],
    };
    const html = renderToStaticMarkup(
      <ProjectionReportPanel report={report} scoringLabel="PPR" idPrefix="t" />,
    );
    expect(html).toContain("Players beat their projection most often in week 2, at 62%.");
    expect(html).not.toContain("kindest");
  });

  // The note is in the week by week view and the answer is in the page's FAQ.
  it.each(["components/season-pulse/leaders-board.tsx", "app/season/leaders/page.tsx"])(
    "describes the finish shading by its color in %s",
    (file) => {
      const source = readFileSync(file, "utf8").replace(/\s+/g, " ");
      expect(source).toContain(
        "Yellow marks a top three finish, and a shaded cell is a finish in the starting range.",
      );
      expect(source).not.toContain("darker cell");
    },
  );
});
