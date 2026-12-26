/** A lookup that failed is named in the reply, never sent as no matches (audit 263). */
import { beforeEach, describe, expect, it, vi } from "vitest";

const players = vi.fn();
let articles: { data: unknown[] | null; error: { message: string } | null };
const query = {
  select: () => query,
  eq: () => query,
  or: () => query,
  order: () => query,
  limit: async () => articles,
};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: () => query }) }));
vi.mock("@/lib/player-search", () => ({
  searchFantasyPlayers: (_: unknown, opts: unknown) => players(opts),
}));

import { GET } from "./route";

const search = () =>
  GET(new Request("http://x/api/search?q=bo", { headers: { "x-requested-with": "ff-beacon" } }));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  players.mockReset().mockResolvedValue([]);
  articles = { data: [], error: null };
});

describe("GET /api/search", () => {
  it("flags nothing when both lookups answer", async () => {
    const res = await search();
    expect(res.status).toBe(200);
    expect((await res.json()).failed).toEqual({ players: false, articles: false });
  });

  it("flags the player lookup alone", async () => {
    players.mockRejectedValue(new Error("down"));
    const res = await search();
    expect(res.status).toBe(200);
    expect((await res.json()).failed).toEqual({ players: true, articles: false });
  });

  it("flags the article lookup alone", async () => {
    articles = { data: null, error: { message: "down" } };
    expect((await (await search()).json()).failed).toEqual({ players: false, articles: true });
  });

  it("flags a partial player answer and keeps it when articles fail too", async () => {
    players.mockImplementation(async (opts: { onPartialFailure: () => void }) => {
      opts.onPartialFailure();
      return [{ slug: "bo-nix", full_name: "Bo Nix", position: "QB", team: "DEN", external_ids: null }];
    });
    articles = { data: null, error: { message: "down" } };
    const res = await search();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.failed).toEqual({ players: true, articles: true });
    expect(body.players).toHaveLength(1);
  });

  it("is a 503 when both fail", async () => {
    players.mockRejectedValue(new Error("down"));
    articles = { data: null, error: { message: "down" } };
    expect((await search()).status).toBe(503);
  });
});
