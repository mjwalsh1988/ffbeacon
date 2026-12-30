import { beforeEach, describe, expect, it, vi } from "vitest";

/** The two places a bid is priced refuse a reserve player with no projection. */

vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("@/lib/sleeper", () => ({
  getNflState: vi.fn(async () => ({ season: "2026", week: 16, season_type: "regular" })),
}));
vi.mock("@/lib/league-matchups", () => ({ resolveCurrentWeek: () => 16 }));
// No stored calendar, so the week comes from the state above.
vi.mock("@/lib/nfl-week", () => ({
  REGULAR_SEASON_WEEKS: 18,
  liveWeekFromKickoffs: () => null,
  loadLastKickoffByWeek: async () => new Map(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => {
    const chain: Record<string, unknown> = { range: async () => ({ data: [], error: null }) };
    for (const key of ["from", "select", "eq", "gte", "lte", "order"]) chain[key] = () => chain;
    return chain;
  },
  createAdminClient: () => ({}),
}));
vi.mock("@/lib/power-pulse/settings", () => ({
  loadPowerPulseSettings: vi.fn(async () => ({ opponent: { enabled: false } })),
}));
vi.mock("@/lib/power-pulse/default-settings", async (original) => ({
  ...(await original<object>()),
  idpEnabledFrom: () => false,
}));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: async () => "sleeper",
}));
// Weeks 16 to 18 are priced, so a position curve is read. It holds nobody here.
vi.mock("@/lib/projections/read", () => ({
  loadAdjustedProjections: async () => ({ byPlayer: new Map() }),
}));
vi.mock("@/lib/power-pulse/load", () => ({
  loadLeague: vi.fn(async () => ({
    season: 2026,
    chopped: false,
    playoffWeekStart: 15,
    rosterPositions: [],
    scoringSettings: { rec: 1 },
  })),
  loadRosters: vi.fn(async () => [{ sleeperRosterId: 1, playerSleeperIds: [] }]),
  loadPlayers: vi.fn(),
  loadProjections: vi.fn(),
  loadAccuracy: vi.fn(async () => new Map()),
  loadDefenseSplits: vi.fn(async () => []),
  loadSchedule: vi.fn(async () => ({ weeks: [], setLineups: new Map() })),
}));
vi.mock("./league-load", () => ({
  loadLeagueMoney: vi.fn(async () => ({})),
  loadTeamNames: vi.fn(async () => new Map()),
  loadLeagueValueContext: vi.fn(async () => ({ formatConfigId: null, valueSourceSlug: null })),
  loadPlayerValues: vi.fn(async () => new Map()),
  loadGameLogs: vi.fn(async () => []),
  loadPositionalFinishes: vi.fn(async () => []),
}));

import { DEFAULT_FAAB_SETTINGS } from "./default-settings";
import { calculateLeagueFaab } from "./league-faab";
import { loadPlayerOutlook } from "./outlook";
import { getNflState } from "@/lib/sleeper";
import { loadPlayers, loadProjections } from "@/lib/power-pulse/load";

const REFUSAL =
  "Test Achane is on injured reserve and has no projection for week 16, so there is no bid to recommend.";

function rows(availability: string, points: number) {
  return [
    {
      playerId: "achane",
      week: 16,
      opponent: null,
      availability,
      statLine: null,
      ppr: points,
      halfPpr: points,
      std: points,
    },
  ] as never;
}

beforeEach(() => {
  vi.mocked(loadPlayers).mockResolvedValue(
    new Map([
      ["s1", { playerId: "achane", name: "Test Achane", position: "RB", injuryStatus: "IR" }],
    ]) as never,
  );
});

describe("the league bid", () => {
  const price = () =>
    calculateLeagueFaab({} as never, {
      leagueRowId: "l",
      sleeperRosterId: 1,
      candidateSleeperId: "s1",
      settings: DEFAULT_FAAB_SETTINGS,
    } as never);

  it("refuses a reserve player marked out with no points", async () => {
    vi.mocked(loadProjections).mockResolvedValue(rows("out", 0));
    expect(await price()).toEqual({ ok: false, error: REFUSAL });
  });

  it("goes on to price a reserve player who is projected for the week", async () => {
    vi.mocked(loadProjections).mockResolvedValue(rows("projected", 14.2));
    // The stub league has no starting slots, so it stops at the next check.
    expect(await price()).toEqual({
      ok: false,
      error: "We could not read this league's starting lineup shape.",
    });
  });
});

describe("the manual calculator", () => {
  const player = {
    id: "achane",
    full_name: "Test Achane",
    position: "RB",
    team: "MIA",
    external_ids: {},
    metadata: { sleeper: { injury_status: "IR" } },
  };
  const supabase = {
    from(table: string) {
      const data = table === "players" ? player : { scoring_type: "ppr" };
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: async () => ({ data, error: null }),
      };
      return chain;
    },
  } as never;

  // The regular season is over, so the playoff weeks are priced. The reserve
  // check reads this week's row.
  const settings = {
    ...DEFAULT_FAAB_SETTINGS,
    userDefaults: { ...DEFAULT_FAAB_SETTINGS.userDefaults, defaultLastRegularWeek: 15 },
  };
  const outlook = () =>
    loadPlayerOutlook(supabase, { playerId: "achane", formatSlug: "ppr", settings });

  it("answers with the refusal sentence", async () => {
    vi.mocked(loadProjections).mockResolvedValue(rows("out", 0));
    expect((await outlook())?.refusal).toBe(REFUSAL);
  });

  it("gives no refusal, and says when the player is due, if projected", async () => {
    vi.mocked(loadProjections).mockResolvedValue(rows("projected", 14.2));
    const result = await outlook();
    expect(result?.refusal).toBeNull();
    expect(result?.notices).toContain(
      "On injured reserve, projected to play in week 16. Check the player's status before you bid.",
    );
  });
});

describe("the week when the calendar is empty and Sleeper fails", () => {
  it("is refused by the manual calculator, never read as week 1", async () => {
    vi.mocked(getNflState).mockResolvedValueOnce(null).mockResolvedValueOnce(null);
    const supabase = {
      from() {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({ data: { id: "p", position: "RB" }, error: null }),
        };
        return chain;
      },
    } as never;
    await expect(
      loadPlayerOutlook(supabase, {
        playerId: "p",
        formatSlug: "ppr",
        settings: DEFAULT_FAAB_SETTINGS,
      }),
    ).rejects.toThrow("We could not work out the current week. Try again shortly.");
  });
});
