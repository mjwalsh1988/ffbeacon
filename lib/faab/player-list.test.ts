import { describe, expect, it, vi } from "vitest";

let selected = "";
const row = (id: string, injury: string | null) => ({
  overall_rank: 1,
  position_rank: 1,
  players: {
    id,
    slug: id,
    first_name: "Some",
    last_name: id,
    position: "RB",
    team: null,
    external_ids: { sleeper: id },
    injury_status: injury,
  },
});

vi.mock("next/cache", () => ({ unstable_cache: (fn: () => unknown) => fn }));
vi.mock("@/lib/supabase/server", () => ({
  createCachedReadClient: () => {
    const chain = {
      select: (columns: string) => ((selected = columns), chain),
      eq: () => chain,
      order: () => chain,
      limit: async () => ({ data: [row("a", "IR"), row("b", null)] }),
    };
    return { from: () => chain };
  },
}));

import { loadFaabPlayerListCached } from "./player-list";

describe("manual calculator player list", () => {
  it("carries each player's injury status", async () => {
    const players = await loadFaabPlayerListCached({
      formatConfigId: "f",
      rankingsSource: "ffbeacon",
      valueSource: null,
    });
    expect(selected).toContain("injury_status:metadata->sleeper->>injury_status");
    expect(players.map((p) => p.injury_status)).toEqual(["IR", null]);
  });
});
