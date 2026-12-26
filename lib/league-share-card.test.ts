import { describe, expect, it, vi } from "vitest";

const players = vi.hoisted(() => ({ failed: false }));

vi.mock("@/lib/league-pick-slots", () => ({
  loadLeagueDraftSlots: async () => ({ slotFor: () => null }),
}));
vi.mock("@/lib/league-view-data", () => ({
  resolvePlayers: async (_db: unknown, _ids: unknown, options?: { throwOnError?: boolean }) => {
    if (players.failed && options?.throwOnError) throw new Error("players read failed");
    return new Map([
      ["s1", { id: "p1", full_name: "Priced", position: "QB", team: "BUF" }],
      ["s2", { id: "p2", full_name: "Unpriced", position: "QB", team: null }],
    ]);
  },
  loadTrends: async () => ({ p1: { current_value: 500 } }),
  loadPositionRanks: async () => ({}),
}));

import { loadTeamShareCard } from "./league-share-card";

const roster = {
  id: "r1",
  sleeper_roster_id: 1,
  owner_user_id: null,
  player_ids: ["s2", "s1"],
  starter_ids: [],
  draft_pick_assets: [],
  wins: 1,
  losses: 0,
  ties: 0,
};

function client(failed: string | null) {
  return {
    from(table: string) {
      const chain: Record<string, unknown> = {
        then: (resolve: (value: unknown) => unknown) =>
          resolve(
            table === failed
              ? { data: null, error: { message: "down" } }
              : { data: table === "rosters" ? [roster] : [], error: null },
          ),
      };
      for (const name of ["select", "eq", "order"]) chain[name] = () => chain;
      return chain;
    },
  } as never;
}

const load = (failed: string | null = null) =>
  loadTeamShareCard(client(failed), "l1", 1, "f1", "ffbeacon", "2026", "in_season");

describe("loadTeamShareCard", () => {
  it("leaves totals and unpriced players null, never zero", async () => {
    const card = (await load())!;
    expect(card).toMatchObject({
      totalValue: null,
      starterValue: null,
      benchValue: null,
      picksValue: null,
    });
    expect(card.positions[0].value).toBeNull();
    expect(card.positions[0].players.map((p) => [p.name, p.value])).toEqual([
      ["Priced", 500],
      ["Unpriced", null],
    ]);
  });

  it.each(["rosters", "league_users", "league_power_rankings_cache"])(
    "throws when the %s read fails",
    async (table) => {
      await expect(load(table)).rejects.toThrow("read failed");
    },
  );

  it("throws when the players read fails", async () => {
    players.failed = true;
    await expect(load()).rejects.toThrow("read failed");
    players.failed = false;
  });
});
