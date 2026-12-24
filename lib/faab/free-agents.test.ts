import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: vi.fn(async () => ({ season: 2026, currentWeek: 16, gradedSeason: 2026 })),
}));
vi.mock("@/lib/injury-reserve-load", () => ({ loadHiddenReserveIds: vi.fn() }));
vi.mock("@/lib/power-pulse/load", () => ({ loadProjections: vi.fn() }));
vi.mock("@/lib/power-pulse/settings", () => ({ loadPowerPulseSettings: async () => ({}) }));
vi.mock("@/lib/projections/source", () => ({
  resolveProjectionSourceForWindow: vi.fn(async () => "ffbeacon"),
}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("./player-list", () => ({ loadRankedUniverseCached: vi.fn() }));

import { loadLeagueFreeAgents } from "./free-agents";
import { loadRankedUniverseCached } from "./player-list";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import { loadHiddenReserveIds } from "@/lib/injury-reserve-load";
import { loadProjections } from "@/lib/power-pulse/load";
import { resolveProjectionSourceForWindow } from "@/lib/projections/source";

function entry(
  id: string,
  name: string,
  injuryStatus: string | null,
  team: string | null = "MIA",
) {
  return {
    playerId: id,
    slug: id,
    name,
    position: "RB",
    team,
    sleeperId: `s-${id}`,
    injuryStatus,
    overallRank: 1,
    positionRank: 1,
  };
}

const supabase = {
  from(table: string) {
    const data = table === "rosters" ? [{ player_ids: ["s-owned"] }] : { roster_positions: ["RB"] };
    const chain: Record<string, unknown> = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => ({ data, error: null }),
      then: (resolve: (v: unknown) => unknown) => resolve({ data, error: null }),
    };
    return chain;
  },
} as never;

const args = { leagueRowId: "l", formatConfigId: "f", source: "ffbeacon" };

beforeEach(() => {
  vi.mocked(loadProjections).mockReset();
  vi.mocked(loadProjections).mockResolvedValue([]);
  vi.mocked(resolveSeasonClock).mockClear();
  vi.mocked(loadHiddenReserveIds).mockReset();
  vi.mocked(loadHiddenReserveIds).mockResolvedValue(new Set(["achane"]));
  vi.mocked(loadRankedUniverseCached).mockResolvedValue([
    entry("achane", "Test Achane", "IR"),
    entry("back", "Test Back", "IR"),
    entry("owned", "Test Owned", "IR"),
  ] as never);
});

describe("loadLeagueFreeAgents and injured reserve", () => {
  it("lists a hidden player in onReserve and not in players", async () => {
    const result = await loadLeagueFreeAgents(supabase, args);
    expect(result?.players.map((p) => [p.player_id, p.injury_status])).toEqual([["back", "IR"]]);
    expect(result?.onReserve).toEqual([
      { name: "Test Achane", sleeper_id: "s-achane", status: "IR" },
    ]);
    expect(result?.week).toBe(16);
    // Only unrostered players are judged.
    const call = vi.mocked(loadHiddenReserveIds).mock.calls[0][0];
    expect([call.season, call.week, call.source]).toEqual([2026, 16, undefined]);
    expect(call.players.map((p) => p.playerId)).toEqual(["achane", "back"]);
  });

  it("uses the caller's season, week and projection source without the clock", async () => {
    await loadLeagueFreeAgents(supabase, {
      ...args,
      season: 2026,
      week: 15,
      projectionSource: "sleeper",
    });
    const call = vi.mocked(loadHiddenReserveIds).mock.calls[0][0];
    expect([call.season, call.week, call.source]).toEqual([2026, 15, "sleeper"]);
    expect(resolveSeasonClock).not.toHaveBeenCalled();
  });

  it("judges nobody and names no week once the regular season is over", async () => {
    vi.mocked(resolveSeasonClock).mockResolvedValueOnce({
      season: 2026,
      currentWeek: 19,
      gradedSeason: 2026,
    });
    const result = await loadLeagueFreeAgents(supabase, args);
    expect(loadHiddenReserveIds).not.toHaveBeenCalled();
    expect(result?.week).toBeNull();
    expect(result?.onReserve).toEqual([]);
    expect(result?.players).toHaveLength(2);
  });

  it("fails rather than answering when the reserve read fails", async () => {
    vi.mocked(loadHiddenReserveIds).mockRejectedValue(new Error("read failed"));
    await expect(loadLeagueFreeAgents(supabase, args)).rejects.toThrow("read failed");
  });

  // The Lineups waiver panel offers only what this returns, so it is enough
  // that it judges on the live week.
  it("is called by Lineups with the live week and its projection source", () => {
    const source = readFileSync(join(process.cwd(), "lib", "league-lineups", "data.ts"), "utf8");
    expect(source).toMatch(
      /loadLeagueFreeAgents\(admin, \{[\s\S]*?season,\s+week: currentWeek,\s+projectionSource,/,
    );
  });
});

describe("loadLeagueFreeAgents and players whose season is over", () => {
  const row = (playerId: string, week: number, availability: string, ppr: number | null) => ({
    playerId,
    week,
    availability,
    ppr,
    halfPpr: ppr,
    std: ppr,
  });

  beforeEach(() => {
    vi.mocked(loadHiddenReserveIds).mockResolvedValue(new Set());
    vi.mocked(loadRankedUniverseCached).mockResolvedValue([
      entry("suspended", "Test Suspended", "Sus", null),
      entry("suspended-back", "Test Suspended Back", "Sus"),
      entry("no-team", "Test No Team", null, null),
      entry("signing", "Test Signing", null, null),
      entry("out", "Test Out", "Out"),
      entry("quiet", "Test Quiet", null),
    ] as never);
    vi.mocked(loadProjections).mockResolvedValue([
      row("suspended", 17, "out", 0),
      row("suspended-back", 18, "projected", 9),
      row("no-team", 16, "unprojected", null),
      row("signing", 17, "projected", 4),
    ] as never);
  });

  it("drops the suspended and the teamless with nothing left, and keeps Out players", async () => {
    const result = await loadLeagueFreeAgents(supabase, args);
    expect(result?.players.map((p) => [p.player_id, p.injury_status])).toEqual([
      ["suspended-back", "Sus"],
      ["signing", null],
      ["out", "Out"],
      ["quiet", null],
    ]);
    // Returned with the reason, so a search by name can say it.
    expect(result?.onReserve).toEqual([
      { name: "Test Suspended", sleeper_id: "s-suspended", status: "SUS" },
      { name: "Test No Team", sleeper_id: "s-no-team", status: "NO TEAM" },
    ]);
  });

  it("reads every week left, on the source resolved for that window", async () => {
    await loadLeagueFreeAgents(supabase, { ...args, season: 2026, week: 15, projectionSource: "sleeper" });
    const [, ids, season, fromWeek, toWeek, source] = vi.mocked(loadProjections).mock.calls[0];
    expect(ids).toEqual(["suspended", "suspended-back", "no-team", "signing"]);
    expect([season, fromWeek, toWeek, source]).toEqual([2026, 15, 18, "ffbeacon"]);
    expect(vi.mocked(resolveProjectionSourceForWindow).mock.lastCall?.[0]).toMatchObject({
      fromWeek: 15,
      toWeek: 18,
    });
  });

  it("fails rather than answering with nobody when the rankings cannot be read", async () => {
    vi.mocked(loadRankedUniverseCached).mockRejectedValue(new Error("rankings down"));
    await expect(loadLeagueFreeAgents(supabase, args)).rejects.toThrow("rankings down");
  });

  it("drops nobody when the projections cannot be read", async () => {
    vi.mocked(loadProjections).mockRejectedValue(new Error("read failed"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await loadLeagueFreeAgents(supabase, args);
    expect(result?.players).toHaveLength(6);
    expect(logged).toHaveBeenCalled();
    logged.mockRestore();
  });
});
