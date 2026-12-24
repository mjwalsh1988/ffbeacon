import { describe, expect, it, vi } from "vitest";

vi.mock("react", () => ({ cache: <T>(fn: T) => fn }));
const shared = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/sleeper-leagues/cached-league-list", () => ({ getMemberLeagueListOrNull: shared.read }));

import { loadUserOtherLeagues } from "@/lib/league-switcher-data";

describe("loadUserOtherLeagues", () => {
  it("shows no switcher when Sleeper did not answer", async () => {
    shared.read.mockResolvedValue(null);
    const chain = { select: () => chain, eq: () => chain, then: (done: (v: unknown) => unknown) => done({ count: 1 }) };
    const supabase = { from: () => chain } as unknown as Parameters<typeof loadUserOtherLeagues>[0];
    const viewer = { username: "me", sleeperUserId: "u-me" } as Parameters<typeof loadUserOtherLeagues>[3];
    expect(await loadUserOtherLeagues(supabase, "row-1", "111", viewer, "2026")).toEqual([]);
    expect(shared.read).toHaveBeenCalledWith("u-me", "2026");
  });

  it("lets in a reader who is only a co-owner", async () => {
    shared.read.mockResolvedValue([{ league_id: "222", name: "Other", season: "2026" }]);
    const containsArgs: unknown[] = [];
    const supabase = {
      from: () => {
        let coOwnerRead = false;
        const chain = {
          select: () => chain,
          eq: () => chain,
          limit: () => chain,
          contains: (_column: string, value: unknown) => {
            containsArgs.push(value);
            coOwnerRead = true;
            return chain;
          },
          then: (resolve: (value: unknown) => unknown) =>
            resolve({ data: coOwnerRead ? [{ id: "r1" }] : [], count: 0, error: null }),
        };
        return chain;
      },
    } as unknown as Parameters<typeof loadUserOtherLeagues>[0];

    const out = await loadUserOtherLeagues(
      supabase,
      "row-1",
      "111",
      { username: "me", sleeperUserId: "u-me" } as Parameters<typeof loadUserOtherLeagues>[3],
      "2026",
    );
    expect(containsArgs).toEqual(['["u-me"]']);
    expect(out.map((l) => l.sleeperLeagueId)).toEqual(["222"]);
  });
});
