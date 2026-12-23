import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { headline: null as unknown, fullReads: 0, row: null as unknown };

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const data =
        table === "leagues"
          ? { id: "L", name: "League", season: 2027, metadata: {} }
          : table === "league_blueprint_cache"
            ? state.row
            : null;
      const b = { select: () => b, eq: () => b, maybeSingle: async () => ({ data, error: null }) };
      return b;
    },
  }),
}));
vi.mock("@/lib/membership/settings", async () => {
  const { DEFAULT_MEMBERSHIP_SETTINGS } = await import("@/lib/membership/default-settings");
  return { loadMembershipSettings: async () => DEFAULT_MEMBERSHIP_SETTINGS };
});
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({ coverage: "exact", sourceSlug: "ffbeacon" }),
}));
vi.mock("@/lib/league-blueprint/cache", () => ({
  readCachedBlueprint: async () => {
    state.fullReads += 1;
    return null;
  },
}));
vi.mock("@/lib/og/headline-card", () => ({
  renderHeadlineCard: (card: unknown, cache: string) => {
    state.headline = card;
    return new Response("img", { headers: { "Cache-Control": cache } });
  },
}));

import { loadBlueprintImage } from "./card";
import { fullPictureCache, GRADE_ONLY_CACHE } from "@/lib/membership/game-plan-gate";
import { BLUEPRINT_MODEL_VERSION } from "@/lib/league-blueprint/types";

const load = () => loadBlueprintImage(new Request("http://x/api/og/blueprint/123/1"), "123", "1");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  state.fullReads = 0;
  state.row = {
    standing: { overall: 7.25, status: { label: "SECRETDETAIL" } },
    model_version: BLUEPRINT_MODEL_VERSION,
    generated_at: "2027-02-01T00:00:00Z",
  };
});

describe("the Game Plan picture", () => {
  it("carries only the grade once premium, and never reads the full view", async () => {
    vi.setSystemTime(new Date("2027-02-02T12:00:00Z"));
    const out = await load();
    expect(out.kind).toBe("response");
    expect(JSON.stringify(state.headline)).toContain("7.3 of 10");
    expect(JSON.stringify(state.headline)).not.toContain("SECRETDETAIL");
    expect(state.fullReads).toBe(0);
    if (out.kind === "response") expect(out.response.headers.get("cache-control")).toBe(GRADE_ONLY_CACHE);
  });

  it("reads the full view before the date", async () => {
    vi.setSystemTime(new Date("2027-01-15T12:00:00Z"));
    await load();
    expect(state.fullReads).toBe(1);
  });

  it("lets no full picture be served past the start", () => {
    const start = new Date("2027-02-01T05:00:00Z");
    expect(fullPictureCache(new Date("2027-02-01T04:59:00Z"), start)).toBe(
      "public, max-age=60, s-maxage=60, stale-while-revalidate=0",
    );
    expect(fullPictureCache(new Date("2027-01-15T00:00:00Z"), start)).toBe(
      "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    );
  });
});
