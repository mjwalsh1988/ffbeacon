/** A failed read throws, so the cache never stores it as "no trades". */
import { describe, expect, it } from "vitest";
import { findPlayerTrades } from "@/lib/player-trades";

const failed = { data: null, error: { message: "timeout" } };
const trade = { sleeper_transaction_id: "t", league_id: "l", adds: { "1": 2 }, drops: {}, draft_picks: [] };

function client(failing: "rpc" | "leagues" | "players" | "none") {
  const rows = (table: string) => async () =>
    failing === table ? failed : { data: [], error: null };
  return {
    rpc: async () => (failing === "rpc" ? failed : { data: [trade], error: null }),
    from: (table: string) => ({
      select: () => ({ in: rows(table), or: rows(table) }),
    }),
  } as never;
}

describe("findPlayerTrades", () => {
  it.each(["rpc", "leagues", "players"] as const)("throws when the %s read fails", async (read) => {
    await expect(findPlayerTrades(client(read), "1")).rejects.toThrow("timeout");
  });

  it("answers when every read does", async () => {
    await expect(findPlayerTrades(client("none"), "1")).resolves.toHaveLength(1);
  });
});
