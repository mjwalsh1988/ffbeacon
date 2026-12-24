/** The lineup tab says "your" of the reader's own team and "this team" of a looked-up one. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LeagueImpactReport } from "@/lib/breakdown/league-impact";
import { LeagueTab } from "./league-tab";
import type { Side } from "./league-tab-headline";

const side = (name: string, net: number, over: object = {}) =>
  ({
    player: { slug: name.toLowerCase(), name },
    impact: {
      netPointsPerWeek: net,
      pointsPerStartedWeek: net,
      weeksStarting: 5,
      weeksConsidered: 8,
      isBenchOnly: net === 0,
      dropName: "Test Bench",
      dropCostPerWeek: 0.2,
      playoffOddsBefore: null,
      playoffOddsAfter: null,
      expectedWinsAdded: null,
      onYourRoster: net > 0,
      rosteredBy: null,
      weeks: [{ week: 9, startsForYou: net > 0, pointsAdded: net }],
      ...over,
    },
  }) as unknown as Side;
const report = {
  league: { name: "Home", season: 2026, currentWeek: 9, lastRegularWeek: 14, scoringDescription: "PPR" },
  team: { name: "Rival Team", rosterId: 1, record: "5-3", ownerUserId: "2" },
  impacts: [],
  notices: [],
} as unknown as LeagueImpactReport;
const html = (sides: Side[], ownTeam?: boolean) =>
  renderToStaticMarkup(<LeagueTab sides={sides} report={report} ownTeam={ownTeam} />);

const unmeasured = { ...side("Cara", 0), impact: null } as Side;
const cases: [string, Side[]][] = [
  ["one measured", [side("Ann", 3), unmeasured]],
  ["a lead", [side("Ann", 3), side("Bea", 1)]],
  ["an even pair", [side("Ann", 3), side("Bea", 3)]],
  ["a group", [side("Ann", 3), side("Bea", 1), side("Dee", 0.5)]],
  ["all bench", [side("Ann", 0), side("Bea", 0)]],
];

describe("LeagueTab", () => {
  it.each(cases)("never says you or your of a looked-up team (%s)", (_label, sides) => {
    const out = html(sides, false);
    expect(out).not.toMatch(/\byour?\b/i);
    expect(out).toContain("this team&#x27;s");
  });

  it.each(cases)("says your of the reader's own team (%s)", (_label, sides) => {
    const out = html(sides);
    expect(out).toMatch(/\byour (starting )?lineup\b/);
    expect(out).not.toMatch(/\bthis team\b/);
  });
});
