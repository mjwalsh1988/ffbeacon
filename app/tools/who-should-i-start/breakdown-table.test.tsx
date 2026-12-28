/**
 * The mark on a finish from the season still being played: once in each of the
 * two layouts, never on a finished season, and after the figure it describes.
 */
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { makeSide } from "@/lib/breakdown/_test-kit";
import { computeGroupEdge } from "@/lib/breakdown/edge";
import { METRIC_BY_KEY, type MetricSide } from "@/lib/breakdown/metrics";
import { BreakdownTable } from "./breakdown-table";

const MARK = "The 2026 season is still being played. This finish counts the games so far.";

function side(name: string, season: number, inProgress: boolean): MetricSide {
  const base = makeSide({ name, value: 5000 });
  const finish = {
    season,
    finish: 5,
    scoring: "pts_ppr" as const,
    totalPoints: 100,
    playersRanked: 100,
  };
  return {
    ...base,
    player: {
      ...base.player,
      latestFinish: finish,
      recentFinishes: [finish],
      latestFinishInProgress: inProgress,
    },
  };
}

function render(sides: MetricSide[]) {
  return renderToStaticMarkup(
    <BreakdownTable sides={sides} edge={computeGroupEdge(sides, "win-now")} valueIsBeacon={false} />,
  );
}

describe("in-progress finish mark", () => {
  it("is defined only for a season still being played", () => {
    const production = METRIC_BY_KEY.get("production")!;
    expect(production.mark!(side("A", 2026, true))).toBe(MARK);
    expect(production.mark!(side("B", 2025, false))).toBeUndefined();
    expect(production.mark!(makeSide({}))).toBeUndefined();
    expect(production.help).not.toContain("full-season");
  });

  it("appears once per layout, on the marked player only, after the figure", () => {
    const html = render([side("Alpha", 2026, true), side("Bravo", 2025, false)]);
    const marks = html.split(`role="img" aria-label="${MARK}"`);
    expect(marks).toHaveLength(3);
    expect(marks[0]).toContain("WR5 (2026)");
    expect(marks[0]).not.toContain("WR5 (2025)");
    expect(html).toContain(`title="${MARK}"`);
  });

  it("is absent once every season shown is finished", () => {
    expect(render([side("Alpha", 2025, false), side("Bravo", 2025, false)])).not.toContain(
      'role="img"',
    );
  });
});
