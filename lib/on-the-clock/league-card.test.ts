import { describe, it, expect } from "vitest";
import { buildLeagueCard, stageOf } from "./league-card";
import type { SleeperLeague } from "@/lib/sleeper";
import type { FormatCandidate } from "@/lib/sleeper-to-format";

function candidate(
  slug: string,
  display: string,
  league_type: string,
  scoring_type: string,
  is_superflex: boolean,
  display_order: number,
): FormatCandidate {
  return { slug, display, league_type, scoring_type, is_superflex, is_tep: false, display_order };
}

const CANDIDATES = [
  candidate("redraft-ppr-std", "Redraft PPR", "redraft", "ppr", false, 1),
  candidate("dynasty-ppr-std", "Dynasty PPR", "dynasty", "ppr", false, 4),
  candidate("dynasty-ppr-sflex", "Dynasty Superflex", "dynasty", "ppr", true, 5),
];

const LEAGUE: SleeperLeague = {
  league_id: "a",
  name: "Dynasty Room",
  season: "2026",
  sport: "nfl",
  status: "pre_draft",
  total_rosters: 10,
  draft_id: "D_a",
  avatar: "abc123",
  settings: { type: 2 },
  scoring_settings: { rec: 1 },
  roster_positions: ["QB", "RB", "SUPER_FLEX", "BN"],
};

const CARD = {
  leagueId: "a",
  draftId: "D_a",
  season: "2026",
  name: "Dynasty Room",
  totalRosters: 10,
  avatar: "abc123",
  draftStatus: "pre_draft",
  stage: "pre_draft",
  formatSlug: "dynasty-ppr-sflex",
  formatLabel: "Dynasty Superflex",
  formatDerivedLabel: "Dynasty PPR Superflex",
  formatIsClosest: false,
  keeperStyle: "dynasty",
  categoryKey: "dynasty",
};

describe("buildLeagueCard", () => {
  it("builds the whole card", () => {
    expect(buildLeagueCard(LEAGUE, CANDIDATES)).toStrictEqual(CARD);
  });

  it("builds the same card from the league object as stored in leagues.metadata", () => {
    // The stored copy is the whole Sleeper league object after a JSON round
    // trip, with fields the card ignores and a brackets key added later.
    const stored = JSON.parse(
      JSON.stringify({
        ...LEAGUE,
        previous_league_id: "999",
        bracket_id: null,
        company_id: null,
        metadata: { keeper_deadline: "0" },
        brackets: { winners: [], losers: [] },
      }),
    ) as SleeperLeague;
    expect(buildLeagueCard(stored, CANDIDATES)).toStrictEqual(CARD);
  });

  it.each([undefined, null, ""])("returns null for draft_id %j", (draft_id) => {
    expect(buildLeagueCard({ ...LEAGUE, draft_id }, CANDIDATES)).toBeNull();
  });

  it("nulls the format fields when no candidate shares the league type", () => {
    expect(buildLeagueCard({ ...LEAGUE, avatar: undefined }, [CANDIDATES[0]])).toStrictEqual({
      ...CARD,
      avatar: null,
      formatSlug: null,
      formatLabel: null,
      formatDerivedLabel: null,
    });
  });
});

describe("stageOf", () => {
  it.each([
    ["drafting", "drafting"],
    ["pre_draft", "pre_draft"],
    ["in_season", "completed"],
    ["complete", "completed"],
    ["post_season", "completed"],
  ])("files %s as %s", (status, stage) => {
    expect(stageOf(status)).toBe(stage);
  });
});
