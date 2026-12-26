/**
 * A failed community read throws, so the cache never keeps it as "not
 * published", a short list or zero counts (audit 311).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Answer = { data: unknown; error: { message: string } | null; count?: number | null };

const h = vi.hoisted(() => ({ answers: {} as Record<string, unknown[]> }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/server", () => {
  const client = {
    from: (table: string) => {
      const query: unknown = new Proxy(
        {},
        {
          get: (_t, key) => {
            if (key === "then") {
              return (resolve: (a: unknown) => unknown) => {
                const queue = h.answers[table] ?? [];
                resolve(queue.length > 1 ? queue.shift() : (queue[0] ?? { data: null, error: null }));
              };
            }
            return () => query;
          },
        },
      );
      return query;
    },
  };
  return { createCachedReadClient: () => client, createAdminClient: () => client };
});

import {
  loadCommunityFormatRow,
  loadCommunityRankForPlayer,
  loadCommunityRankings,
} from "./community-page-data";
import { loadRankerSiteStats } from "./community-state";
import { loadCommunityComparison } from "./community-comparison";

const down: Answer = { data: null, error: { message: "timeout" } };
const row = { player_id: "p", players: { slug: "a", full_name: "A", external_ids: null } };

beforeEach(() => {
  h.answers = {};
});

describe("community reads", () => {
  it("format row: throws on failure, null only for no row", async () => {
    h.answers.community_ranking_formats = [down];
    await expect(loadCommunityFormatRow("f")).rejects.toThrow("timeout");
    h.answers = {};
    await expect(loadCommunityFormatRow("f")).resolves.toBeNull();
  });

  it("list: a later failed page throws rather than returning a short list", async () => {
    const full = { data: Array.from({ length: 1000 }, () => row), error: null };
    h.answers.community_rankings = [full, down];
    await expect(loadCommunityRankings("f")).rejects.toThrow("timeout");
  });

  it("player rank and comparison throw on failure", async () => {
    h.answers.community_rankings = [down];
    await expect(loadCommunityRankForPlayer("f", "p")).rejects.toThrow("timeout");
    h.answers.community_ranking_formats = [down];
    await expect(
      loadCommunityComparison({ scope: "overall", formatConfigId: "f" }),
    ).rejects.toThrow("timeout");
  });

  it("site stats: any failed count throws instead of showing zero", async () => {
    for (const table of ["user_ranking_boards", "user_ranking_board_players", "community_ranking_formats"]) {
      h.answers = { [table]: [down] };
      await expect(loadRankerSiteStats()).rejects.toThrow("timeout");
    }
  });
});
