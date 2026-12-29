/** What the board and the comparison say while a player's status is not confirmed. */
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { makeSide } from "@/lib/breakdown/_test-kit";
import { computeGroupEdge } from "@/lib/breakdown/edge";
import type { MetricSide } from "@/lib/breakdown/metrics";
import type { LensId } from "@/lib/breakdown/types";
import { computeStartSit } from "@/lib/start-sit/engine";
import type { StartSitBoard as BoardData } from "@/lib/start-sit/load";
import type { StartSitCandidate, StartSitProjection } from "@/lib/start-sit/types";
import { BeaconEdgeMeter } from "./beacon-edge-meter";
import { StartSitBoard } from "./start-sit-board";
import { UnconfirmedStatusNote } from "./unconfirmed-status-note";

vi.mock("server-only", () => ({}));

function renderBoard(tags: (string | null)[]) {
  const candidates = tags.map((injuryStatus, i) => ({
    playerId: `p${i}`,
    slug: `p${i}`,
    sleeperId: null,
    name: `First Last${i}`,
    position: "RB",
    team: "ATL",
    injuryStatus,
  })) as StartSitCandidate[];
  const projections = tags.map((_, i) => ({
    playerId: `p${i}`,
    week: 17,
    points: 15 - i,
    rawPoints: 15 - i,
    sigma: 5,
    floor: 5,
    ceiling: 20,
    opponent: "BAL",
    opponentMultiplier: null,
    defenseRankVsPosition: null,
    beatRate: null,
    availabilityRate: null,
    weeksGraded: 0,
    environment: null,
    environmentTier: null,
    onBye: false,
    availability: "projected",
  })) as StartSitProjection[];
  const board = {
    season: 2026,
    week: 17,
    currentWeek: 17,
    startCount: 1,
    scoringLabel: "PPR",
    projectionSource: "sleeper",
    updatedAt: "2026-12-29T00:00:00Z",
    format: { slug: "redraft-ppr-std", display: "PPR", formatConfigId: null },
    sourceSlug: null,
    notFoundSlugs: [],
    refusedPlayers: [],
    candidates,
    projections,
  } as unknown as BoardData;
  const verdict = computeStartSit({
    candidates,
    projections: Object.fromEntries(projections.map((p) => [p.playerId, p])),
    startCount: 1,
    week: 17,
    season: 2026,
    formatDisplay: "PPR",
    projectionSource: "sleeper",
  });
  return renderToStaticMarkup(<StartSitBoard board={board} verdict={verdict} />);
}

/** The verdict band's live region. The copy buttons further down have their own, empty until used. */
const announced = (html: string) => {
  const region = html.split('role="status"')[1];
  expect(region).toContain("Start First Last0.");
  return region.slice(0, region.indexOf("</div>"));
};

describe("the verdict band", () => {
  it("announces the condition with the call", () => {
    expect(announced(renderBoard(["Out", null]))).toContain(
      ">Last0 is listed Out and not confirmed for Week 17; this assumes Last0 plays.<",
    );
  });

  it("counts more than three players, and each card still states its own status", () => {
    const html = renderBoard(["Out", "Questionable", "Questionable", "Doubtful", null]);
    expect(announced(html)).toContain(
      ">4 of these players are not confirmed for Week 17; this assumes all of them play.<",
    );
    expect(html).toContain(">Listed Doubtful.<");
  });

  it("adds nothing when nobody is designated", () => {
    expect(renderBoard([null, null])).not.toContain("not confirmed");
  });
});

const healthy = makeSide({ name: "Max Healthy", projectionPoints: 110 });
const tagged = makeSide({ name: "Sam Tagged", injuryStatus: "Out", projectionPoints: 0 });
const live = makeSide({ projectionPoints: 140 }).extras.projection!;
const pending: MetricSide = {
  ...tagged,
  extras: {
    ...tagged.extras,
    projection: { ...tagged.extras.projection!, ifActive: { nextWeek: live.nextWeek!, perGame: 14 } },
  },
};

describe("UnconfirmedStatusNote", () => {
  const note = (sides: MetricSide[], lens: LensId) =>
    renderToStaticMarkup(<UnconfirmedStatusNote sides={sides} lens={lens} />);

  it("states the condition, the rows left out and how the total counts the week", () => {
    const html = note([pending, healthy], "this-week");
    expect(html).toContain(
      "Tagged is listed Out and not confirmed for Week 1; this assumes Tagged plays. Health and Opportunity do not count toward this composite while a status is not confirmed.",
    );
    expect(html).toContain("The rest of season figure counts Week 1 as 0 points while Sam Tagged");
  });

  it("says only how the totals count the week in the other lenses", () => {
    for (const lens of ["win-now", "dynasty"] as const) {
      const html = note([pending, healthy], lens);
      expect(html).toContain("The rest of season and per game figures count Week 1 as 0 points while Sam Tagged");
      expect(html).not.toContain("this assumes");
    }
  });

  it("renders nothing when every status is settled", () => {
    expect(note([tagged, healthy], "this-week")).toBe("");
  });
});

describe("BeaconEdgeMeter", () => {
  it("points to Confidence in This week only", () => {
    const meter = (lens: LensId) =>
      renderToStaticMarkup(
        <BeaconEdgeMeter
          sides={[pending.player, healthy.player]}
          edge={computeGroupEdge([pending, healthy], lens)}
        />,
      );
    expect(meter("this-week")).toContain("The chance to outscore is a separate figure, under Confidence.");
    expect(meter("win-now")).not.toContain("Confidence");
    expect(meter("dynasty")).not.toContain("Confidence");
  });
});
