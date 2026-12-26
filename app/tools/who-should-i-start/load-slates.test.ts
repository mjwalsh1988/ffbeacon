/** The season's games grouped by week, and nothing at all when the read fails. */
import { describe, expect, it, vi } from "vitest";
import { loadSlates } from "./load-slates";

function client(answer: { data: unknown; error: unknown }) {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "gte"]) q[k] = () => q;
  q.then = (resolve: (v: unknown) => unknown) => resolve(answer);
  return { from: () => q } as never;
}

const game = (week: number, home: string, away: string) => ({ week, home_team: home, away_team: away });

describe("loadSlates", () => {
  it("groups the games by week", async () => {
    const slates = await loadSlates(
      client({ data: [game(3, "ATL", "BUF"), game(4, "NYJ", "ATL"), game(3, "DAL", "PHI")], error: null }),
      2026,
      3,
    );
    expect([...slates.keys()]).toEqual([3, 4]);
    expect([...slates.get(3)!.keys()].sort()).toEqual(["ATL", "BUF", "DAL", "PHI"]);
    expect([...slates.get(4)!.keys()].sort()).toEqual(["ATL", "NYJ"]);
  });

  it("is empty when the read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const slates = await loadSlates(client({ data: null, error: { message: "timeout" } }), 2026, 3);
    expect(slates.size).toBe(0);
  });
});
