/**
 * The nightly build loads players only for the boards that count (audit 352):
 * one per account, format and scope, however many an account keeps.
 */
import { describe, expect, it, vi } from "vitest";

const requested: string[][] = [];
const board = (id: string, updatedAt: string, count: number) => ({
  id,
  user_id: "me",
  scope: "overall",
  includes_defenders: false,
  format_config_id: "format",
  community_opt_out: false,
  updated_at: updatedAt,
  seed_source_slug: null,
  left_off_player_ids: [],
  user_ranking_board_players: [{ count }],
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/source", () => ({
  getActiveFormatsStrict: async () => [],
  getAvailableSourcesStrict: async () => [],
  resolveSourceForFormat: () => ({ source: null }),
}));
vi.mock("@/lib/ranking-boards/seed", () => ({ loadDefenderSeed: vi.fn() }));
vi.mock("@/lib/supabase/fetch-all", () => ({
  fetchAllRows: async () => [
    board("old", "2026-01-01", 30),
    board("new", "2026-02-01", 30),
    board("short", "2026-03-01", 1),
  ],
  fetchAllRowsInChunks: async (_: string, ids: string[]) => {
    requested.push(ids);
    return [];
  },
}));

import { buildCommunityRankings } from "./build";

describe("buildCommunityRankings", () => {
  it("loads the newest eligible board of an account only", async () => {
    await buildCommunityRankings(
      {} as never,
      { community: { minPlayersMulti: 10, minPlayersSingle: 5 } } as never,
      new Date(),
    );
    expect(requested).toEqual([["new"]]);
  });
});
