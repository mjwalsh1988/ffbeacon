/**
 * In a league that starts more than the chart draws, the chart stops at its cap
 * and the tables under it run to the last starter.
 */
import {
  fakeDocument,
  FakeEvent,
  FakeElement,
} from "@/app/tools/trade-calculator/characterization-dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  buildWarDashboardPositions,
  tableRankLimit,
} from "@/lib/positional-war/table";
import type { PlottableCurve, WarCurvePoint } from "@/lib/positional-war/types";

const seen = vi.hoisted(() => ({ scatterRows: 0 }));
vi.mock("./war-player-table", () => ({ WarPlayerTable: () => null }));
vi.mock("./war-scatter-chart", () => ({
  WarScatterChart: ({ rows }: { rows: unknown[] }) => {
    seen.scatterRows = rows.length;
    return null;
  },
}));

const { WarDashboard } = await import("./war-dashboard");
const { PositionalWarChart } = await import("./positional-war-chart");

const point = (rank: number): WarCurvePoint => ({
  playerId: `p${rank}`,
  sleeperId: `s${rank}`,
  slug: `p${rank}`,
  name: `Receiver ${rank}.`,
  team: "AAA",
  injuryStatus: null,
  positionRank: rank,
  war: 2 - rank / 50,
  pointsAboveReplacement: 1,
  projectedPointsPerWeek: 10,
  replacementPointsPerWeek: 5,
  weeksProjected: 6,
});
const curves = [
  {
    position: "WR",
    structuralDemand: 40,
    warRank1: 1.98,
    curve: Array.from({ length: 45 }, (_, i) => point(i + 1)),
  },
] as unknown as PlottableCurve[];
const build = (toLastStarter: boolean, ownedRank?: number) =>
  buildWarDashboardPositions({
    curves,
    maxRank: 36,
    toLastStarter,
    scale: null,
    owners: ownedRank
      ? new Map([[`s${ownedRank}`, { rosterId: 1, teamName: "Mine", handle: "me" }]])
      : new Map(),
    values: new Map([["p1", 100]]),
    viewerRosterId: ownedRank ? 1 : null,
  });

const dashboard = () => (
  <WarDashboard
    positions={build(true)}
    axisMode="rank"
    maxRank={36}
    tierScale={null}
    chartSummary="Summary."
    leagueName="Home League"
    sourceDisplay="Source"
    formatDisplay="Format"
  />
);

describe("rows past the chart's cap", () => {
  it("run to the last starter on the full page only", () => {
    expect(build(true)[0].curve).toHaveLength(40);
    expect(build(false)[0].curve).toHaveLength(36);
    expect(tableRankLimit({ structuralDemand: 12 }, 36, true)).toBe(36);
  });

  it("are not written into the page while the disclosure is closed", () => {
    const html = renderToStaticMarkup(dashboard());
    expect(html).toContain("View the numbers behind this chart");
    expect(html).not.toContain("Receiver 40.");
    expect(seen.scatterRows).toBe(36);
  });

  it("are all in the table under the chart once it is opened", async () => {
    const container = fakeDocument.createElement("div");
    fakeDocument.body.appendChild(container);
    const root = createRoot(container as unknown as Element);
    await act(async () => root.render(dashboard()));
    const [underLine, underScatter] = container.querySelectorAll("details") as FakeElement[];
    const toggle = async (details: FakeElement, open: boolean) => {
      await act(async () => {
        (details as unknown as { open: boolean }).open = open;
        details.dispatchEvent(new FakeEvent("toggle", {}, false));
      });
    };
    const rowHeaders = (details: FakeElement) =>
      details
        .querySelectorAll("th")
        .filter((th) => th.getAttribute("scope") === "row")
        .map((th) => th.textContent);

    expect(rowHeaders(underLine)).toHaveLength(0);
    await toggle(underLine, true);
    expect(rowHeaders(underLine)).toHaveLength(40);
    expect(rowHeaders(underLine)).toContain("Receiver 40.");
    expect(underLine.textContent).toContain("the top 36 and every starter");

    // The table under the trade value chart names each row by its player too.
    expect(rowHeaders(underScatter)).toHaveLength(0);
    await toggle(underScatter, true);
    expect(rowHeaders(underScatter)).toEqual(["Receiver 1."]);

    await toggle(underLine, false);
    expect(rowHeaders(underLine)).toHaveLength(0);
    await act(async () => root.unmount());
    fakeDocument.body.removeChild(container);
  });
});

describe("the chart's button for the reader's players", () => {
  const chart = (ownedRank: number) =>
    renderToStaticMarkup(
      <PositionalWarChart
        curves={build(true, ownedRank)}
        axisMode="rank"
        maxRank={36}
        legend={false}
      />,
    );

  it("shows only when the chart draws one of them", () => {
    expect(chart(36)).toContain("aria-pressed");
    expect(chart(40)).not.toContain("aria-pressed");
  });
});
