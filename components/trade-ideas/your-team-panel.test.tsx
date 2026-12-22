import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { YourTeamPanel } from "./your-team-panel";

const base = {
  teamName: "Team A",
  pulseRank: 1,
  pulseScore: 80,
  teamCount: 12,
  statusLabel: null,
  projectedWins: 9,
  projectedLosses: 5,
  playoffOdds: 1,
  valueRank: 2,
  weakestSlot: null,
};

describe("YourTeamPanel playoff odds", () => {
  it("shows them while the season runs", () => {
    const html = renderToStaticMarkup(<YourTeamPanel {...base} />);
    expect(html).toContain("Playoff odds");
    expect(html).toContain("From here on");
  });

  it("leaves them out once the season is over", () => {
    const html = renderToStaticMarkup(<YourTeamPanel {...base} seasonComplete />);
    expect(html).not.toContain("Playoff odds");
    expect(html).not.toContain("From here on");
  });
});
