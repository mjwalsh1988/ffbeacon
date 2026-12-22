import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TeamCard } from "@/components/team-card";

vi.mock("server-only", () => ({}));

const data = {
  sleeperRosterId: 1,
  teamName: "Harbor Lights",
  ownerSleeperUsername: null,
  ownerDisplayName: null,
  record: { wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 },
  cacheRow: null,
  players: [],
  trends: new Map(),
  draftPicks: [],
  starterIds: [],
  rosterIdToTeamName: new Map(),
  rosterIdToOwnerUsername: new Map(),
  positionValues: { QB: 0, RB: 0, WR: 0, TE: 0 },
  positionRanks: { QB: null, RB: 3, WR: null, TE: null },
  playerPositionRanks: {},
  teamCount: 12,
  statRanks: {},
  includePicks: false,
  displayOverallRank: null,
} as unknown as Parameters<typeof TeamCard>[0]["data"];

describe("TeamCard empty position", () => {
  it("says the words alone, with no dash, rank or zero total", () => {
    const html = renderToStaticMarkup(<TeamCard data={data} sleeperLeagueId="123" />);
    const column = html.slice(html.indexOf('aria-label="Running'));
    const section = column.slice(0, column.indexOf("</section>"));
    expect(section.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).toContain("RB No RBs");
    expect(section).not.toMatch(/ of 12|>-<|>0</);
  });
});
