import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: vi.fn(async () => ({ season: 2026, currentWeek: 16, gradedSeason: 2026 })),
}));
vi.mock("@/lib/injury-reserve-load", () => ({ loadHiddenReserveIds: vi.fn() }));
vi.mock("./player-list", () => ({ loadRankedUniverseCached: vi.fn() }));

import { loadLeagueFreeAgents } from "./free-agents";
import { loadRankedUniverseCached } from "./player-list";
import { resolveSeasonClock } from "@/lib/start-sit/clock";
import { loadHiddenReserveIds } from "@/lib/injury-reserve-load";

function entry(id: string, name: string, injuryStatus: string | null) {
  return {
    playerId: id,
    slug: id,
    name,
    position: "RB",
    team: "MIA",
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
