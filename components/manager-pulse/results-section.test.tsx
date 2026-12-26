import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ManagerResults } from "@/lib/manager-pulse/types";
import { ResultsSection } from "./results-section";
import { SampleManagerReport } from "./sample-report";

const lenses = <T,>(v: T) => ({ all: v, dynasty: v, redraft: v });

const results: ManagerResults = {
  sampleSize: lenses(4),
  record: lenses({ wins: 30, losses: 20, ties: 0 }),
  winRate: lenses(0.6),
  championships: lenses(1),
  runnerUps: lenses(1),
  playoffRate: lenses(0.5),
  lastPlaceFinishes: lenses(0),
  avgFinishPercentile: lenses(0.9),
  pointsForRank: lenses(0.7),
  pointsAgainstRank: lenses(0.4),
};

describe("ResultsSection rank labels", () => {
  it("says which end of each percentage is good", () => {
    const html = renderToStaticMarkup(<ResultsSection results={results} lens="all" />);
    expect(html).toContain("Average finish (100% is first place)");
    expect(html).toContain("Only counts seasons that ended in first or second place.");
    expect(html).toContain("Points scored (100% is most in the league)");
    expect(html).toContain("Points against (100% is fewest in the league)");
    expect(html).toContain("which they do not control.");
  });

  it("says in words why a finish figure is missing", () => {
    const none = { ...results, avgFinishPercentile: lenses(null) };
    const html = renderToStaticMarkup(<ResultsSection results={none} lens="redraft" />);
    expect(html).toContain("Not enough first or second place seasons");
  });

  it("shows a sample finish figure the label allows", () => {
    const html = renderToStaticMarkup(<SampleManagerReport />);
    const row = html.slice(html.indexOf("Average finish (100% is first place)"));
    expect(row.slice(0, row.indexOf("</dd>"))).toMatch(/>97%$/);
  });
});
