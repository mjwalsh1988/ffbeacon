/**
 * The kept final result counts every roster in the league, empty ones too:
 * the bottom places are numbered from the team count.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/sleeper", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sleeper")>()),
  getNflState: vi.fn(async () => ({ week: 18, season_type: "regular", season: "2026" })),
}));
vi.mock("@/lib/league-matchups", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/league-matchups")>()),
  syncLeagueMatchups: vi.fn(async () => ({
    ok: true,
    weeksFetched: [],
    rowsWritten: 0,
    failedWeeks: [],
    noScheduleYet: false,
  })),
}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: vi.fn(),
  loadRosters: vi.fn(),
  loadSchedule: vi.fn(async () => ({ weeks: [], setLineups: new Map() })),
  loadCompletedResults: vi.fn(async () => new Map()),
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: vi.fn(async () => ({ modelVersion: "v1" })),
}));

import { calculateLeaguePowerPulse } from "./league-power-pulse";
import { loadLeague, loadRosters } from "@/lib/power-pulse/load";
import type { SleeperBracketMatch } from "@/lib/sleeper";

const game = (m: number, r: number, t1: number, t2: number, p?: number): SleeperBracketMatch => ({
  m,
  r,
  t1,
  t2,
  w: t1,
  l: t2,
  ...(p ? { p } : {}),
  t1_from: null,
  t2_from: null,
});

/** Six teams, two on byes, rosters offset + 1 to offset + 6. */
const six = (o: number) => [
  game(1, 1, o + 4, o + 5),
  game(2, 1, o + 3, o + 6),
  game(3, 2, o + 1, o + 4),
  game(4, 2, o + 2, o + 3),
  game(5, 2, o + 5, o + 6, 5),
  game(6, 3, o + 1, o + 2, 1),
  game(7, 3, o + 4, o + 3, 3),
];

const eight = (o: number) => [
  game(1, 1, o + 1, o + 8),
  game(2, 1, o + 4, o + 5),
  game(3, 1, o + 2, o + 7),
  game(4, 1, o + 3, o + 6),
  game(5, 2, o + 1, o + 4),
  game(6, 2, o + 2, o + 3),
  game(7, 2, o + 8, o + 5),
  game(8, 2, o + 7, o + 6),
  game(9, 3, o + 1, o + 2, 1),
  game(10, 3, o + 4, o + 3, 3),
  game(11, 3, o + 8, o + 7, 5),
  game(12, 3, o + 5, o + 6, 7),
];

/** Run a finished league with one empty roster and return each written place. */
async function places(count: number, emptyId: number, losers: SleeperBracketMatch[]) {
  vi.mocked(loadLeague).mockResolvedValue({
    id: "league",
    sleeperLeagueId: "sleeper",
    season: 2026,
    status: "complete",
    chopped: false,
    playoffTeams: 6,
    playoffWeekStart: 15,
    playoffType: 0,
    winnersBracket: six(0),
    losersBracket: losers,
  } as never);
  vi.mocked(loadRosters).mockResolvedValue(
    Array.from({ length: count }, (_, i) => ({
      id: `row-${i + 1}`,
      sleeperRosterId: i + 1,
      wins: count - i,
      ties: 0,
      pointsFor: 1000 - i,
      playerSleeperIds: i + 1 === emptyId ? [] : ["1"],
    })) as never,
  );
  const written = new Map<string, number>();
  const rows = Array.from({ length: count }, (_, i) => ({
    id: `row-${i + 1}`,
    roster_id: `row-${i + 1}`,
    title_odds: null,
    playoff_odds: null,
    components: {},
  }));
  const read = { eq: () => read, then: (done: (v: unknown) => unknown) => done({ data: rows, error: null }) };
  const client = {
    from: () => ({
      select: () => read,
      update: (payload: { components: { playoff: { finalPlace: number } } }) => ({
        eq: async (_column: string, id: string) => {
          written.set(id, payload.components.playoff.finalPlace);
          return { error: null };
        },
      }),
    }),
  };
  await calculateLeaguePowerPulse(client as never, "league");
  return written;
}

describe("the kept final result with an empty roster", () => {
  it("numbers a toilet bowl from all 16 teams", async () => {
    // Rosters 15 and 16 are in neither bracket; 16 is empty.
    const written = await places(16, 16, eight(6));
    expect(written.get("row-7")).toBe(16);
  });

  it("still accepts a losers bracket that needs all 12 teams", async () => {
    const written = await places(12, 12, six(6));
    expect(written.get("row-7")).toBe(12);
    expect(written.get("row-8")).toBe(11);
  });
});
