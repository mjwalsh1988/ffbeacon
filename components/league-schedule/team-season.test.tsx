import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ScheduleTeam, SosState } from "@/lib/league-schedule/types";
import { TeamSeason } from "./team-season";

const team: ScheduleTeam = {
  sleeperRosterId: 1,
  rosterRowId: "r1",
  teamName: "Team 1",
  ownerHandle: null,
  ownerUserId: null,
  coOwnerIds: [],
  eliminatedWeek: null,
  ownerAvatarId: null,
  record: { wins: 0, losses: 0, ties: 0 },
  pointsFor: 0,
  pulseRank: null,
  sosPoints: null,
  sosRank: null,
};

function render(sosState: SosState, chopped: boolean): string {
  return renderToStaticMarkup(
    <TeamSeason
      team={team}
      own
      rows={[]}
      sleeperLeagueId="1"
      linkUsername={null}
      playoffWeekStart={15}
      sosState={sosState}
      chopped={chopped}
      summary={{
        remainingSosRank: 3,
        remainingSosPoints: 112.4,
        projectedWins: null,
        hardest: { startWeek: 5, endWeek: 7, opponentPoints: 120 },
        easiest: null,
        h2h: [],
      }}
    />,
  );
}

describe("the team view's schedule tiles", () => {
  it("says no games are left even when an old row still holds a figure", () => {
    const html = render("season-over", false);
    expect(html).toContain("No games left");
    expect(html).not.toContain("112.4");
  });

  it("ranks the games left when there are some", () => {
    const html = render("ready", false);
    expect(html).toContain("112.4");
    expect(html).toContain("Weeks 5 to 7");
    expect(html).toContain("This team plays every opponent once.");
  });

  it("says nothing about opponents in a chopped league", () => {
    const html = render("ready", true);
    expect(html).not.toContain("every opponent");
    expect(html).not.toContain("Weeks 5 to 7");
  });
});
