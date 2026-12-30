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

describe("an Opportunity row that is not counted for one player", () => {
  const NOTE = 'Context only<span class="sr-only">, not counted toward the verdict</span>';
  const role = (name: string, depthRole: string, injuryStatus?: string) =>
    makeSide({ name, value: 5000, depthRole, injuryStatus });

  /** The Opportunity row's cells in the wide table. */
  function cells(sides: MetricSide[]) {
    const row = render(sides)
      .split("<tr>")
      .find((r) => r.includes(">Opportunity<"))!;
    return row.split("<td").slice(1);
  }

  it("says so on the unavailable player's cell in a group, in both layouts", () => {
    const sides = [role("Alpha", "Starter"), role("Bravo", "Starter", "IR"), role("Charlie", "Backup")];
    const [a, b, c] = cells(sides);
    expect(b).toContain("On injured reserve");
    expect(b).toContain(NOTE);
    expect(a).not.toContain("Context only");
    expect(c).not.toContain("Context only");
    // The phone block for this row, up to the next category's block.
    const phone = render(sides)
      .split("sm:hidden")[1]
      .split(">Opportunity</p>")[1]
      .split(">Health</p>")[0];
    expect(phone.split(NOTE)).toHaveLength(2);
  });

  it("leaves a pair to the row header, which already says it", () => {
    for (const cell of cells([role("Alpha", "Starter"), role("Bravo", "Starter", "IR")])) {
      expect(cell).not.toContain("Context only");
    }
  });
});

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
