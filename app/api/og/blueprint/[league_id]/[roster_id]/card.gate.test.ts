import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  headline: null as unknown,
  fullReads: 0,
  row: null as unknown,
  /** What the two checks on the account behind a link answer. */
  entitled: "yes" as "yes" | "no" | "unknown",
  rosterIds: [1] as number[],
  teamUnread: false,
  checked: [] as unknown[],
};

// The limit has its own tests (lib/og/picture-limit.test.ts).
vi.mock("@/lib/og/picture-request", () => ({ refuseOverPictureLimit: async () => null }));
vi.mock("@/lib/membership/access", () => ({
  readFeatureAccessForUser: async (...args: unknown[]) => {
    state.checked.push(args);
    return state.entitled;
  },
}));
vi.mock("@/lib/membership/own-team", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/membership/own-team")>()),
  loadOwnTeamForUser: async (...args: unknown[]) => {
    state.checked.push(args);
    if (state.teamUnread) return { status: "unknown", reason: "failed" };
    return state.rosterIds.length
      ? { status: "known", rosterIds: state.rosterIds }
      : { status: "unknown", reason: "no-account" };
  },
}));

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
vi.mock("@/lib/source", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/source")>()),
  getActiveFormatsStrict: async () => [],
  getAvailableSourcesStrict: async () => [],
}));
vi.mock("@/lib/league-blueprint/cache", () => ({
  readCachedBlueprintStrict: async () => {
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
import { PICTURE_DESCRIPTION_HEADER } from "@/lib/picture-description";
import { fullPictureCache, GRADE_ONLY_CACHE } from "@/lib/membership/game-plan-gate";
import { createSharePictureToken } from "@/lib/membership/share-picture-token";
import { BLUEPRINT_MODEL_VERSION } from "@/lib/league-blueprint/types";

const load = () => loadBlueprintImage(new Request("http://x/api/og/blueprint/123/1"), "123", "1");

beforeEach(() => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.useFakeTimers({ toFake: ["Date"] });
  state.fullReads = 0;
  state.entitled = "yes";
  state.teamUnread = false;
  state.rosterIds = [1];
  state.checked = [];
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
    // The stored grade can be old, so the picture dates it.
    expect(JSON.stringify(state.headline)).toContain("Graded January 31, 2027.");
    expect(JSON.stringify(state.headline)).not.toContain("SECRETDETAIL");
    expect(state.fullReads).toBe(0);
    if (out.kind === "response") expect(out.response.headers.get("cache-control")).toBe(GRADE_ONLY_CACHE);
  });

  it("reads the full view before the date", async () => {
    vi.setSystemTime(new Date("2027-01-15T12:00:00Z"));
    await load();
    expect(state.fullReads).toBe(1);
  });

  describe("at a signed address", () => {
    const at = (query: string, roster = "1", signedLinks = true) =>
      loadBlueprintImage(new Request(`http://x/api/og/blueprint/123/${roster}/share${query}`), "123", roster, { signedLinks });
    const token = () => createSharePictureToken({ sleeperLeagueId: "123", rosterId: 1, userId: "u" })!;
    beforeEach(() => vi.setSystemTime(new Date("2027-03-01T12:00:00Z")));

    it("reads the full view for a good token, after asking about its account", async () => {
      await at(`?t=${token()}`);
      expect(state.fullReads).toBe(1);
      expect(state.checked).toEqual([["u", "game-plan"], ["u", "L"]]);
    });

    it.each([
      ["the membership ended", () => void (state.entitled = "no")],
      ["the saved Sleeper account now runs another team", () => void (state.rosterIds = [2])],
      ["no Sleeper account is saved", () => void (state.rosterIds = [])],
    ])("shows the grade alone at the same address when %s", async (_why, change) => {
      const good = token();
      change();
      const out = await at(`?t=${good}`);
      if (out.kind !== "response") throw new Error("a full card was served");
      expect(out.response.status).toBe(200);
      expect(JSON.stringify(state.headline)).toContain("7.3 of 10");
      expect(JSON.stringify(state.headline)).not.toContain("SECRETDETAIL");
      expect(out.response.headers.get("cache-control")).toBe("public, max-age=60, s-maxage=120");
      expect(state.fullReads).toBe(0);
      // Copy image reads this out, so it says what was really copied.
      const said = decodeURIComponent(out.response.headers.get(PICTURE_DESCRIPTION_HEADER) ?? "");
      expect(said).toContain("only the overall grade, 7.3 of 10, as of January 31, 2027.");
      expect(said).not.toContain("SECRETDETAIL");
    });

    it.each([
      ["the membership", () => void (state.entitled = "unknown")],
      ["the team", () => void (state.teamUnread = true)],
    ])("opens nothing and keeps nothing when %s could not be read", async (_what, change) => {
      const good = token();
      change();
      const out = await at(`?t=${good}`);
      if (out.kind !== "response") throw new Error("a full card was served");
      expect(JSON.stringify(state.headline)).not.toContain("SECRETDETAIL");
      expect(out.response.headers.get("cache-control")).toBe("private, no-store");
      expect(state.fullReads).toBe(0);
    });

    it("asks nothing about an account while the feature is still free", async () => {
      vi.setSystemTime(new Date("2027-01-15T12:00:00Z"));
      await at(`?t=${token()}`);
      expect(state.checked).toEqual([]);
      expect(state.fullReads).toBe(1);
    });

    it("sends any other token to the plain address, which shows the grade", async () => {
      const good = token();
      const refused = [await at("?t=junk"), await at(`?t=${good}`, "2"), await at(`?t=${good}`, "1", false)];
      vi.setSystemTime(new Date("2027-03-10T12:00:00Z"));
      refused.push(await at(`?t=${good}`));
      for (const out of refused) {
        if (out.kind !== "response") throw new Error("a full card was served");
        expect(out.response.status).toBe(308);
        expect(out.response.headers.get("location")).not.toContain("?");
      }
      expect(state.fullReads).toBe(0);
    });

    it("drops anything added to a good token", async () => {
      const good = token();
      const out = await at(`?t=${good}&x=1`);
      if (out.kind !== "response") throw new Error("junk was kept");
      expect(out.response.headers.get("location")).toMatch(new RegExp(`\\?t=${good}$`));
    });
  });

  it("lets no full picture be served past the start", () => {
    const start = new Date("2027-02-01T05:00:00Z");
    expect(fullPictureCache(new Date("2027-02-01T04:59:00Z"), start)).toBe(
      "public, max-age=60, s-maxage=60",
    );
    expect(fullPictureCache(new Date("2027-01-15T00:00:00Z"), start)).toBe(
      "public, max-age=300, s-maxage=600",
    );
  });
});
