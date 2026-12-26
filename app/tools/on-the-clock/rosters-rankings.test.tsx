import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { DraftPulseTeam } from "@/lib/on-the-clock/draft-pulse";
import type { TeamRollup } from "@/lib/on-the-clock/rosters";
import { RostersRankings } from "./rosters-rankings";

const byPosition = { QB: [], RB: [], WR: [], TE: [], K: [], DEF: [], DL: [], LB: [], DB: [] };
const teams = [1, 2].map(
  (rosterId) =>
    ({
      rosterId,
      ownerName: `owner-${rosterId}`,
      teamName: null,
      isYou: false,
      players: byPosition,
      positionTotals: {},
      playersValue: 100,
      playerCount: 3,
      futurePicks: [],
      futurePicksValue: 0,
      totalValue: 100,
      rank: rosterId,
    }) as unknown as TeamRollup,
);

const render = (points: number) =>
  renderToStaticMarkup(
    <RostersRankings
      teams={teams}
      myRosterId={null}
      boardReady
      isDynasty
      onSortChange={() => {}}
      pulseTeams={[1, 2].map(
        (rosterId) => ({ rosterId, rank: 1, score: 50, meanStartingPoints: points }) as DraftPulseTeam,
      )}
    />,
  );

describe("RostersRankings and Draft Pulse", () => {
  it("shows the score, rank and status when there are projections", () => {
    const html = render(120);
    expect(html).toContain("120.0 pts/wk");
    expect(html).toContain("Order by Draft Pulse");
    expect(html).toContain("Draft Pulse");
  });

  it("says no projection, with no zero, order or status, when there is nothing to project", () => {
    const html = render(0);
    expect(html).toContain("No projection");
    expect(html).not.toContain("pts/wk");
    expect(html).not.toContain("Order by Draft Pulse");
    expect(html).not.toContain("by Draft Pulse");
  });
});
