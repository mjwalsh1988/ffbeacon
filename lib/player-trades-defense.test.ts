import { describe, expect, it, vi } from "vitest";
import { findPlayerTrades } from "@/lib/player-trades";
import { readSleeperId } from "@/lib/player-profile";

const defense = {
  id: "d1",
  slug: "atlanta-falcons-atl",
  full_name: "Atlanta Falcons",
  first_name: "Atlanta",
  last_name: "Falcons",
  position: "DEF",
  team: "ATL",
  external_ids: { sleeper: "ATL" },
  birth_date: null,
  years_experience: null,
};

function client() {
  const rpc = vi.fn(async () => ({
    data: [
      {
        sleeper_transaction_id: "t1",
        league_id: "l1",
        season: 2026,
        week: 3,
        created_at_sleeper: null,
        adds: { ATL: 2 },
        drops: { ATL: 1 },
        draft_picks: [],
      },
    ],
  }));
  const from = (table: string) => ({
    select: () => ({
      in: async () => ({ data: table === "players" ? [defense] : [] }),
      or: async () => ({ data: [defense], error: null }),
    }),
  });
  return { supabase: { rpc, from } as never, rpc };
}

describe("team defenses on the player page", () => {
  it("finds a defense's trades and names it", async () => {
    const { supabase, rpc } = client();

    const trades = await findPlayerTrades(supabase, "ATL");

    expect(rpc).toHaveBeenCalledWith("find_player_trade_transactions", {
      p_sleeper_id: "ATL",
      p_limit: 50,
    });
    expect(trades[0].sides[0].players[0]).toMatchObject({
      name: "Atlanta Falcons",
      position: "DEF",
      slug: "atlanta-falcons-atl",
    });
  });

  it("refuses anything that is not digits or an exact team code", async () => {
    const { supabase, rpc } = client();

    for (const id of ["ATL),x", "XYZ", "atl"]) {
      await expect(findPlayerTrades(supabase, id)).resolves.toEqual([]);
    }
    expect(rpc).not.toHaveBeenCalled();
    expect(readSleeperId({ slug: "x-atl", external_ids: { sleeper: "XYZ" } })).toBeNull();
  });

  it("reads a defense's team code as its Sleeper id", () => {
    expect(readSleeperId(defense)).toBe("ATL");
    expect(readSleeperId({ slug: "atlanta-falcons-atl", external_ids: {} })).toBeNull();
    expect(readSleeperId({ slug: "josh-allen-4984", external_ids: {} })).toBe("4984");
  });
});
