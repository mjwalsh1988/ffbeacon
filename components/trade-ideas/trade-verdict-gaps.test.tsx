import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { TradeImpact, TeamImpact } from "@/lib/trade-impact/types";
import { TradeVerdict } from "./trade-verdict";

vi.mock("@/app/actions/trade-finder", () => ({}));
vi.mock("@/app/actions/trade-impact", () => ({}));

const player = (id: string, name: string, value: number) => ({
  kind: "player" as const,
  playerId: id,
  sleeperId: null,
  name,
  position: "RB",
  team: "PHI",
  value,
  age: 24,
  projPoints: 14.2,
});



const team: TeamImpact = {
  rosterId: 1,
  teamName: "Team A",
  statusKey: "competitor",
  statusLabel: "Contender",
  pulseRank: 1,
  valueBefore: 10000,
  valueAfter: 10500,
  valueDelta: 500,
  ageDelta: -1,
  pickCountDelta: 1,
  lineupBefore: 100,
  lineupAfter: 103,
  lineupDelta: 3,
  weeks: [],
  weeksImproved: 2,
  weeksWorsened: 0,
  incomingStartWeeks: { p1: 3 },
  projectedWinsBefore: 8,
  projectedWinsAfter: 9,
  playoffOddsBefore: 0.5,
  playoffOddsAfter: 0.6,
  titleOddsBefore: 0.1,
  titleOddsAfter: 0.2,
  positionBefore: { RB: 20 },
  positionAfter: { RB: 25 },
  incoming: [
    { ...player("p1", "Alpha One", 3000), isInactive: false },
    {
      kind: "pick",
      key: "pick:2027:1:2",
      label: "2027 R1 Mid",
      season: 2027,
      round: 1,
      pickPosition: "mid",
      originalRosterId: 2,
      isOwnPick: false,
      originalOwnerHandle: null,
      originalTeamName: "Team B",
      positionEstimated: true,
      value: 1000,
    },
  ],
  outgoing: [{ ...player("p2", "Bravo Two", 2500), isInactive: true }],
};

const impact: TradeImpact = {
  mine: team,
  theirs: { ...team, teamName: "Team B" },
  reasons: [
    { kind: "lineup-gain", label: "Lineup gains points", detail: "Your starting lineup gains.", tone: "good" },
    { kind: "direction-fit", label: "Fits your direction", detail: "You are ranked 1st by Power Pulse.", tone: "good" },
    { kind: "value-gain", label: "You gain trade value", detail: "You come out ahead.", tone: "good" },
    { kind: "their-side", label: "What they get", detail: "plus 3.0 points a week in their lineup", tone: "neutral" },
  ],
  caveats: ["This league has no remaining games, so the odds figures are unavailable."],
  grade: null,
  gaps: { lineup: false, simulation: false, picks: false },
  weeksConsidered: 3,
  isDynasty: true,
  formatDisplay: "Dynasty PPR",
  sourceDisplay: "FF Beacon",
  pickSourceDisplay: null,
  leagueKind: "dynasty",
  strategy: "value",
  strategyReason: "Compete, because Power Pulse has your team contending.",
};


const render = (gaps: TradeImpact["gaps"]) =>
  renderToStaticMarkup(
    <TradeVerdict
      impact={{ ...impact, gaps }}
      myTeamLabel="Team A"
      theirTeamLabel="Team B"
      sleeperLeagueId="1"
      seasonOver={false}
    />,
  );

describe("missing season odds", () => {
  it("shows the other team no playoff odds tile in a chopped league", () => {
    const html = render({ lineup: false, simulation: true, picks: false, simulationCause: "chopped" });
    expect(html).toContain("Their value");
    expect(html).not.toContain("Their playoff odds");
  });

  it("does not claim the season is out of games when the odds are not built", () => {
    const html = render({ lineup: false, simulation: true, picks: false, simulationCause: "not-built" });
    expect(html).toContain("Their playoff odds");
    expect(html).toContain("We could not simulate the season.");
    expect(html).not.toContain("No regular season games left");
  });
});
