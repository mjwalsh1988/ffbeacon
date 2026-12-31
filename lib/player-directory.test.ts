import { describe, expect, it, vi } from "vitest";

// More than one page of rows, so a read capped at 1000 would lose the last player.
const rows = Array.from({ length: 1500 }, (_, i) => ({
  players: { slug: `p-${i}`, full_name: `Player ${i}`, first_name: null, last_name: null, position: i === 1499 ? "QB" : "WR", team: null },
}));

vi.mock("@/lib/supabase/server", () => {
  const api = {
    select: () => api,
    gte: () => api,
    in: () => api,
    order: () => api,
    range: async (from: number, to: number) => ({ data: rows.slice(from, Math.min(to + 1, from + 1000)), error: null }),
  };
  return { createAdminClient: () => ({ from: () => api }) };
});

import { groupDirectory, loadPlayerDirectory } from "./player-directory";

describe("player directory", () => {
  it("reads past the first 1000 rows", async () => {
    const groups = await loadPlayerDirectory();
    expect(groups.map((g) => [g.heading, g.players.length])).toEqual([
      ["Quarterbacks", 1],
      ["Wide receivers", 1499],
    ]);
  });

  it("lists a player once however many rankings he has", () => {
    const row = { players: [{ slug: "a", full_name: "A B", position: "RB", team: "KC" }] };
    expect(groupDirectory([row, row])[0].players).toEqual([{ slug: "a", name: "A B", team: "KC" }]);
  });
});
