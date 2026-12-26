/** A failed defender check is reported, so it never reads as no matches (audit 263). */
import { describe, expect, it, vi } from "vitest";
import { searchFantasyPlayers } from "@/lib/player-search";

const row = { id: "d1", full_name: "Bo Backer", position: "LB" };

vi.mock("@/lib/memo-ttl", () => ({ memoTtl: (_: string, __: number, load: () => unknown) => load() }));

function client() {
  const from = (table: string) => {
    let defense = false;
    const query: Record<string, unknown> = {};
    for (const name of ["select", "ilike", "order", "gte", "not", "eq"]) query[name] = () => query;
    query.in = (column: string, values: string[]) => {
      if (column === "position") defense = values.includes("LB");
      return query;
    };
    query.limit = async () => ({ data: defense ? [row] : [], error: null });
    query.range = async () =>
      table === "player_idp_seasons"
        ? { data: null, error: { message: "down" } }
        : { data: [], error: null };
    return query;
  };
  return { from } as unknown as Parameters<typeof searchFantasyPlayers>[0];
}

describe("the IDP pool when the defender check fails", () => {
  it("says the answer is missing players", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onPartialFailure = vi.fn();
    const rows = await searchFantasyPlayers(client(), {
      query: "backer",
      limit: 10,
      pool: "ranked+idp",
      onPartialFailure,
    });
    expect(rows).toEqual([]);
    expect(onPartialFailure).toHaveBeenCalledOnce();
  });
});
