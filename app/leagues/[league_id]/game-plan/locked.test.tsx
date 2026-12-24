import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

const state = {
  premium: true,
  startsOn: "2027-02-01",
  user: null as { id: string } | null,
  admin: false,
  member: false,
  row: null as unknown,
  clientProps: [] as unknown[],
  fullReads: 0,
  /** What a build answers. Null means a build is a mistake. */
  build: null as null | (() => unknown),
  builds: [] as Record<string, unknown>[],
};

const SECRET = "SECRETDETAIL";

vi.mock("@/lib/membership/settings", async () => {
  const { DEFAULT_MEMBERSHIP_SETTINGS } = await import("@/lib/membership/default-settings");
  return {
    loadMembershipSettings: async () => ({
      ...DEFAULT_MEMBERSHIP_SETTINGS,
      programStartsOn: state.startsOn,
      features: { "game-plan": { premium: state.premium } },
    }),
  };
});
vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: async () => state.admin }));
vi.mock("@/lib/membership/store", () => ({
  loadPeriods: async () =>
    state.member
      ? [{ id: "p", plan: "monthly", startsAt: "2000-01-01T00:00:00Z", endsAt: "2099-01-01T00:00:00Z", revokedAt: null }]
      : [],
}));
vi.mock("@/lib/membership/locked-notice", () => ({ loadLockedNotice: async () => null }));
vi.mock("@/lib/supabase/server", () => {
  const builder = (table: string) => {
    const b = {
      select: () => b,
      eq: () => b,
      maybeSingle: async () => ({ data: table === "league_blueprint_cache" ? state.row : null, error: null }),
    };
    return b;
  };
  const client = { from: builder, auth: { getUser: async () => ({ data: { user: state.user } }) } };
  return { createAdminClient: () => client, createClient: async () => client };
});
vi.mock("@/lib/commerce/products", () => ({
  loadMembershipProducts: async () => ({ monthly: { price_cents: 499 } }),
}));
vi.mock("@/components/league-view-refused", () => ({ refuseLeagueView: async () => null }));
vi.mock("@/lib/league-pulse", () => ({
  LEAGUE_CORE_COLUMNS: "*",
  pulseLeagueCore: async () => ({
    ok: true,
    cached: true,
    league: { id: "L", name: "Home League", season: 2027, metadata: { settings: { type: 2 } } },
  }),
}));
vi.mock("@/lib/sleeper-handle/resolve", () => ({ resolveSleeperViewer: async () => null }));
vi.mock("@/lib/preferences", () => ({ resolveSourceSlug: async () => ({ slug: null }) }));
vi.mock("@/lib/source", () => ({ describeSource: () => "FF Beacon", getAvailableSources: async () => [] }));
vi.mock("@/lib/league-header-data", () => ({ loadLeagueHeaderActions: async () => ({ otherLeagues: [] }) }));
vi.mock("@/lib/league-masthead", () => ({ leagueMastheadProps: () => ({}) }));
vi.mock("@/lib/league-positional-war-data", () => ({ loadViewerCandidates: async () => [] }));
vi.mock("@/lib/power-pulse/load", () => ({
  loadRosters: async () =>
    [1, 2].map((n) => ({
      sleeperRosterId: n,
      id: `r${n}`,
      teamName: `Team ${n}`,
      ownerHandle: null,
      wins: 0,
      losses: 0,
      ties: 0,
      playerSleeperIds: ["1"],
    })),
}));
vi.mock("@/lib/commerce/offer", () => ({
  loadOfferState: async () => ({ settings: { placements: {} }, availability: {}, products: [] }),
}));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({ coverage: "exact", sourceSlug: "ffbeacon" }),
}));
vi.mock("@/lib/league-blueprint/cache", () => ({
  readCachedBlueprint: async () => {
    state.fullReads += 1;
    return null;
  },
}));
vi.mock("@/lib/league-blueprint/data", () => ({
  loadBlueprint: async (args: Record<string, unknown>) => {
    state.builds.push(args);
    if (!state.build) throw new Error("the full Game Plan must not be built");
    return state.build();
  },
}));
vi.mock("@/components/league-shell", () => ({
  LeagueShell: ({ children, ...props }: { children: ReactNode }) => {
    state.clientProps.push(props);
    return <div>{children}</div>;
  },
}));
vi.mock("@/components/league-blueprint/blueprint-controls", () => ({ BlueprintControls: () => "CONTROLS" }));

import Page, { generateMetadata } from "./page";
import { BLUEPRINT_MODEL_VERSION } from "@/lib/league-blueprint/types";
import { hasFeatureAccess } from "@/lib/membership/access";

const props = (roster?: string) => ({
  params: Promise.resolve({ league_id: "123" }),
  searchParams: Promise.resolve(roster ? { roster } : {}),
});
/** The element tree, without rendering the unlocked page's async body. */
const isLocked = async () => JSON.stringify(await Page(props("1"))).includes('"monthlyPrice"');
const locked = async (roster?: string) => renderToStaticMarkup(await Page(props(roster)));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-03-01T12:00:00Z"));
  Object.assign(state, { premium: true, user: { id: "u" }, admin: false, member: false, clientProps: [], fullReads: 0, build: null, builds: [] });
  state.row = {
    standing: { overall: 7.25, status: { label: SECRET }, rosterArchetype: SECRET, reasons: [SECRET] },
    model_version: BLUEPRINT_MODEL_VERSION,
    generated_at: "2027-02-01T00:00:00Z",
  };
});

describe("the gate", () => {
  it.each([
    ["before the date", { at: "2027-01-31T12:00:00Z" }, false],
    ["after the date", {}, true],
    ["with the switch off", { premium: false }, false],
    ["for an admin", { admin: true }, false],
    ["for a member", { member: true }, false],
    ["signed out", { user: null }, true],
  ] as const)("%s", async (_name, over: { at?: string; premium?: boolean; admin?: boolean; member?: boolean; user?: null }, refused) => {
    const { at, ...rest } = over;
    if (at) vi.setSystemTime(new Date(at));
    Object.assign(state, rest);
    expect(await hasFeatureAccess("game-plan")).toBe(!refused);
    expect(await isLocked()).toBe(refused);
  });
});

describe("the locked page", () => {
  it("shows the grade and nothing else from the report", async () => {
    const html = await locked("1");
    expect(html).toContain("7.3");
    expect(html).toContain("An example Game Plan");
    expect(html).toContain("What yours includes");
    expect(html).toContain("/plus");
    expect(html).toContain("$4.99");
    expect(html).not.toContain("<h1");
    expect(html).not.toContain(SECRET);
    expect(html).not.toContain("CONTROLS");
    expect(JSON.stringify(state.clientProps)).not.toContain(SECRET);
    expect(state.fullReads).toBe(0);
    expect(state.builds).toHaveLength(0);
  });

  it.each(["fresh", "rebuilt"])("builds a missing grade and keeps only the grade (%s)", async (kind) => {
    state.row = null;
    state.build = () => ({
      kind,
      view: { standing: { overall: 6.42, status: { label: SECRET }, reasons: [SECRET] }, priorities: [SECRET] },
      context: { sourceSlug: "ffbeacon" },
    });
    const tree = await Page(props("1"));
    const html = renderToStaticMarkup(tree);
    expect(state.builds).toHaveLength(1);
    expect(state.builds[0]).toMatchObject({ rosterId: 1, sourceSlug: "ffbeacon", resynced: false });
    expect(html).toContain("6.4");
    expect(html).not.toContain(SECRET);
    expect(JSON.stringify(tree)).not.toContain(SECRET);
    expect(JSON.stringify(state.clientProps)).not.toContain(SECRET);
  });

  it.each([
    ["rate limited", () => ({ kind: "rate-limited" })],
    ["failed", () => ({ kind: "failed", message: SECRET })],
    ["an older stored view", () => ({ kind: "stale", view: { standing: { overall: 9.9 } }, reason: "failed" })],
    [
      "a throw",
      () => {
        throw new Error("down");
      },
    ],
  ])("says there is no grade yet when the build answers %s", async (_name, build) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.row = null;
    state.build = build;
    const html = await locked("1");
    expect(html).toContain("We do not have a grade for this team yet.");
    expect(html).not.toContain("Overall grade: </span>");
    expect(html).not.toContain("9.9");
    expect(html).not.toContain(SECRET);
  });

  it("says the team is empty when the build finds no players", async () => {
    state.row = null;
    state.build = () => ({ kind: "failed", reason: "empty-roster", message: SECRET });
    expect(await locked("1")).toContain("This team has no players yet, so it has no grade.");
  });

  it("asks for a team when none matched", async () => {
    const html = await locked();
    expect(html).toContain("Pick your team to see its grade.");
    expect(html).not.toContain("7.3");
    expect(state.builds).toHaveLength(0);
    expect(state.clientProps[0]).toMatchObject({
      copyHref: "/leagues/123/game-plan",
      copyAriaLabel: "Copy link to this Game Plan page",
    });
  });

  it("names the chosen team on its copy button", async () => {
    await locked("1");
    expect(state.clientProps[0]).toMatchObject({ copyAriaLabel: "Copy link to Team 1's Game Plan" });
  });
});

describe("metadata", () => {
  it("says nothing about the report's parts once premium, signed in or out", async () => {
    for (const user of [{ id: "u" }, null]) {
      state.user = user;
      const text = JSON.stringify(await generateMetadata(props("1")));
      expect(text).not.toContain("buy and sell calls");
      expect(text).not.toContain(SECRET);
    }
  });
});
