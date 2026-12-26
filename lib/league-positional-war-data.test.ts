/**
 * loadLeagueOwnership keeps a failed roster read apart from an empty league.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadLeagueOwnership } from "./league-positional-war-data";

type Answer = { data: unknown[] | null; error: { message: string } | null };

function client(answers: Record<string, Answer>) {
  return {
    from: (table: string) => ({
      select: () => ({ eq: () => Promise.resolve(answers[table]) }),
    }),
  } as never;
}

const rosters: Answer = {
  data: [{ sleeper_roster_id: 4, owner_user_id: "u1", player_ids: ["100", "0"] }],
  error: null,
};
const failed: Answer = { data: null, error: { message: "timeout" } };

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("loadLeagueOwnership", () => {
  it("returns null, not an empty map, when the rosters cannot be read", async () => {
    const owners = await loadLeagueOwnership(
      client({ rosters: failed, league_users: { data: [], error: null } }),
      "l1",
    );
    expect(owners).toBeNull();
    expect(console.warn).toHaveBeenCalled();
  });

  it("keeps the rosters when only the names read fails", async () => {
    const owners = await loadLeagueOwnership(
      client({ rosters, league_users: failed }),
      "l1",
    );
    expect(owners?.get("100")).toEqual({ rosterId: 4, manager: null });
    expect(owners?.size).toBe(1);
  });
});
