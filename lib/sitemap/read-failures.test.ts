import { beforeEach, describe, expect, it, vi } from "vitest";
import { bustMemo } from "@/lib/memo-ttl";

/**
 * A database failure must not read as "this page does not exist": not as a
 * shorter sitemap (audit 247) and not as a 404 (audit 246).
 */

type Answer = { data: unknown; error: { message: string } | null; count?: number | null };

const h = vi.hoisted(() => ({
  answers: {} as Record<string, Answer>,
  season: null as number | null,
  settingsDown: false,
}));

function client() {
  return {
    from(table: string) {
      const answer = () => h.answers[table] ?? { data: [], error: null, count: 0 };
      const query: Record<string, unknown> = {};
      for (const name of ["select", "eq", "order", "limit", "range", "gte", "gt", "not", "in"]) {
        query[name] = () => query;
      }
      query.maybeSingle = async () => answer();
      query.then = (resolve: (value: Answer) => unknown) => Promise.resolve(resolve(answer()));
      return query;
    },
  } as never;
}

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => client(),
  createClient: async () => client(),
  createCachedReadClient: () => client(),
}));
vi.mock("@/lib/start-sit/clock", () => ({
  resolveSeasonClock: async () => ({ season: h.season, currentWeek: 1, gradedSeason: null }),
}));
vi.mock("@/lib/membership/settings", () => ({
  loadMembershipSettingsStrict: async () => {
    if (h.settingsDown) throw new Error("settings down");
    return { sales: { enabled: true } };
  },
}));

vi.mock("@/lib/preferences", () => ({
  resolveFormatSlug: async () => ({ slug: "redraft-ppr" }),
  resolveSourceSlug: async () => ({ slug: null }),
}));

import { GET as relaysRss } from "@/app/brief/relays.xml/route";
import { GET as rss } from "@/app/brief/rss.xml/route";
import { RankingsView } from "@/components/rankings/rankings-view";
import { loadPlayerAndContext } from "@/lib/player-profile";
import {
  assertNoProjectedSeason,
  hasPublishedEditions,
  HAS_EDITIONS_MEMO_KEY,
  loadSitemapSection,
} from "./sections";
import { getActiveFormats, getActiveFormatsStrict } from "@/lib/source";
import { loadArticle } from "@/lib/beacon-brief-feed";

const down = { data: null, error: { message: "down" }, count: null };

beforeEach(() => {
  h.answers = {};
  h.season = 2026;
  h.settingsDown = false;
  bustMemo(HAS_EDITIONS_MEMO_KEY);
  bustMemo("ref:formats");
});

describe("core sitemap", () => {
  for (const table of [
    "format_configs",
    "rankings",
    "relays",
    "community_ranking_formats",
    "nfl_game_weather",
  ]) {
    it(`fails when the ${table} read fails`, async () => {
      h.answers[table] = down;
      await expect(loadSitemapSection("core")).rejects.toThrow("down");
    });
  }

  it("fails when the membership settings read fails, and lists /plus when on sale", async () => {
    expect((await loadSitemapSection("core")).some((u) => u.loc.endsWith("/plus"))).toBe(true);
    h.settingsDown = true;
    await expect(loadSitemapSection("core")).rejects.toThrow("settings down");
  });

  it("fails when the kickoff read behind the week lists fails", async () => {
    h.answers.nfl_game_odds = down;
    await expect(loadSitemapSection("core")).rejects.toThrow("down");
  });

  it("fails when the clock found no season only because the read failed", async () => {
    h.season = null;
    h.answers.player_weekly_projections = down;
    await expect(loadSitemapSection("core")).rejects.toThrow("down");
  });

  it("leaves the season pages out when there is truly no season", async () => {
    h.season = null;
    const urls = await loadSitemapSection("core");
    expect(urls.some((u) => u.loc.endsWith("/waiver-wire"))).toBe(false);
    expect(urls.some((u) => u.loc.endsWith("/season"))).toBe(false);
  });

  it("does not accept a clock with no season when a season exists", async () => {
    h.answers.player_weekly_projections = { data: [{ season: 2026 }], error: null };
    await expect(assertNoProjectedSeason(client())).rejects.toThrow("a season exists");
  });
});

describe("hasPublishedEditions", () => {
  it("throws on a failed count and does not remember it", async () => {
    h.answers.articles = down;
    await expect(hasPublishedEditions(client())).rejects.toThrow("down");
    h.answers.articles = { data: null, error: null, count: 1 };
    expect(await hasPublishedEditions(client())).toBe(true);
  });
});

describe("active formats", () => {
  it("throws for the strict caller, stays quiet for the rest, and remembers neither", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.answers.format_configs = down;
    await expect(getActiveFormatsStrict(client())).rejects.toThrow("down");
    expect(await getActiveFormats(client())).toEqual([]);
    h.answers.format_configs = { data: [{ slug: "redraft-ppr" }], error: null };
    expect(await getActiveFormatsStrict(client())).toEqual([{ slug: "redraft-ppr" }]);
  });
});

describe("RankingsView", () => {
  it("throws on a failed format read rather than saying the format is not found", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.answers.format_configs = down;
    await expect(
      RankingsView({
        formatSlug: "redraft-ppr",
        requestedSourceSlug: null,
        position: null,
        basePath: "/rankings/redraft-ppr",
        hasActiveFilter: false,
        title: "Rankings",
        intro: "",
      }),
    ).rejects.toThrow("down");
  });
});

describe("brief feeds", () => {
  it("throw on a failed read rather than publishing an empty feed", async () => {
    h.answers.articles = down;
    await expect(rss()).rejects.toThrow("down");
    h.answers.relays = down;
    await expect(relaysRss()).rejects.toThrow("feed read failed");
  });
});

describe("loadPlayerAndContext", () => {
  it("throws on a failed player read and answers null for no such player", async () => {
    h.answers.players = down;
    await expect(loadPlayerAndContext(client(), "a", {})).rejects.toThrow("down");
    h.answers.players = { data: null, error: null };
    expect(await loadPlayerAndContext(client(), "a", {})).toBeNull();
  });
});

describe("loadArticle", () => {
  it("throws on a failed read and answers null for no such article", async () => {
    h.answers.articles = down;
    await expect(loadArticle(client(), "a")).rejects.toThrow("down");
    h.answers.articles = { data: null, error: null };
    expect(await loadArticle(client(), "a")).toBeNull();
  });
});
