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
  /** The Sleeper id saved on the account. Rosters 1 and 2 are owned by s1 and s2. */
  savedSleeperId: "s1" as string | null,
  rosterReadFails: false,
  linkUser: null as null | { username: string; sleeperUserId: string | null; source: "url" },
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
      then: (resolve: (v: unknown) => unknown) =>
        resolve(
          table === "rosters" && !state.rosterReadFails
            ? {
                data: [1, 2].map((n) => ({ sleeper_roster_id: n, owner_user_id: `s${n}`, co_owners: null })),
                error: null,
              }
            : { data: null, error: { message: "down" } },
        ),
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
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  resolveSleeperViewer: async (_client: unknown, username: string | undefined) => {
    if (username) return state.linkUser;
    return state.savedSleeperId ? { username: "me", sleeperUserId: state.savedSleeperId, source: "saved" } : null;
  },
}));
vi.mock("@/lib/preferences", () => ({ resolveSourceSlug: async () => ({ slug: null }) }));
vi.mock("@/lib/source", () => ({ describeSource: () => "FF Beacon", getAvailableSources: async () => [] }));
vi.mock("@/lib/league-header-data", () => ({ loadLeagueHeaderActions: async () => ({ otherLeagues: [] }) }));
vi.mock("@/lib/league-masthead", () => ({ leagueMastheadProps: () => ({}) }));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadViewerCandidates: async () =>
    state.linkUser
      ? [{ sleeperRosterId: 2, ownerSleeperUsername: "friend", ownerSleeperUserId: "s2", coOwnerIds: [] }]
      : [],
}));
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

const props = (roster?: string, username?: string) => ({
  params: Promise.resolve({ league_id: "123" }),
  searchParams: Promise.resolve({ ...(roster ? { roster } : {}), ...(username ? { username } : {}) }),
});
/** The element tree, without rendering the unlocked page's async body. */
const isLocked = async () => JSON.stringify(await Page(props("1"))).includes('"monthlyPrice"');
const locked = async (roster?: string, username?: string) => renderToStaticMarkup(await Page(props(roster, username)));
const shareOf = async (roster: string) => /"share":(\{[^}]*\})/.exec(JSON.stringify(await Page(props(roster))))?.[1] ?? null;

beforeEach(() => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-03-01T12:00:00Z"));
  Object.assign(state, { premium: true, user: { id: "u" }, admin: false, member: false, savedSleeperId: "s1", rosterReadFails: false, linkUser: null, clientProps: [], fullReads: 0, build: null, builds: [] });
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
    ["for a member on their own team", { member: true }, false],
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
  });

  it("has nothing to copy", async () => {
    await locked("1");
    await locked();
    expect(state.clientProps).toMatchObject([{ copyHref: null }, { copyHref: null }]);
  });
});

describe("a member on a team that is not theirs", () => {
  beforeEach(() => {
    state.member = true;
  });

  it("sees the grade, no offer, and the way to their own team", async () => {
    const tree = await Page(props("2"));
    const html = renderToStaticMarkup(tree);
    expect(html).toContain("7.3");
    expect(html).toContain("The full plan for Team 2 is for that team&#x27;s manager.");
    expect(html).toMatch(/href="\/leagues\/123\/game-plan\?roster=1"[^>]*>Open your own Game Plan/);
    expect(html).not.toContain('href="/plus');
    expect(html).not.toContain("$4.99");
    for (const text of [html, JSON.stringify(tree), JSON.stringify(state.clientProps)]) expect(text).not.toContain(SECRET);
    expect(state.fullReads).toBe(0);
    expect(state.clientProps[0]).toMatchObject({ copyHref: null });
  });

  it("gains nothing from a username in the address", async () => {
    state.linkUser = { username: "friend", sleeperUserId: "s2", source: "url" };
    const html = await locked(undefined, "friend");
    expect(html).toContain("Team 2");
    expect(html).toContain("for that team&#x27;s manager");
    expect(html).not.toContain("This is your real grade.");
    expect(state.fullReads).toBe(0);
  });

  it.each([
    ["no Sleeper account is saved", { savedSleeperId: null }],
    ["the read fails", { rosterReadFails: true }],
  ])("is told to link Sleeper when %s", async (_name, over) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    Object.assign(state, over);
    const html = await locked("1");
    expect(html).toContain("We could not tell which team in this league is yours.");
    expect(html).toContain('href="/my-beacon/sleeper-leagues"');
    expect(html).not.toContain('href="/plus');
    expect(state.fullReads).toBe(0);
  });

  it("says so when they run no team here", async () => {
    state.savedSleeperId = "elsewhere";
    const html = await locked("1");
    expect(html).toContain("does not run a team in this league");
    expect(html).not.toContain("Open your own Game Plan");
  });
});

describe("sharing", () => {
  it("is the open picture and page before the paywall", async () => {
    vi.setSystemTime(new Date("2027-01-31T12:00:00Z"));
    expect(await shareOf("2")).toBe('{"kind":"open"}');
    expect(JSON.stringify(await Page(props("2")))).toContain('"copyHref":"/leagues/123/game-plan?roster=2"');
  });

  it("is a signed picture on a member's or an admin's own team, with no page link", async () => {
    for (const who of [{ member: true }, { admin: true }]) {
      Object.assign(state, { member: false, admin: false }, who);
      expect(await shareOf("1")).toMatch(/^\{"kind":"signed","imageHref":"\/api\/og\/blueprint\/123\/1\/share\?t=[\w.-]+"\}$/);
      expect(JSON.stringify(await Page(props("1")))).toContain('"copyHref":null');
    }
  });

  it("is nothing on another team, even for an admin", async () => {
    state.admin = true;
    expect(await shareOf("2")).toBe('{"kind":"none"}');
    Object.assign(state, { admin: false, member: true });
    expect(await shareOf("2")).toBeNull();
  });
});

describe("the member's own choices", () => {
  const choicesOn = async (roster: string) => {
    const tree = JSON.stringify(await Page(props(roster)));
    return { panel: tree.includes('"place":"game-plan"'), member: /"member":\{"kind":"(\w+)"/.exec(tree)?.[1] };
  };

  it("are offered on a member's or an admin's own team", async () => {
    for (const who of [{ member: true }, { admin: true }]) {
      Object.assign(state, { member: false, admin: false }, who);
      expect(await choicesOn("1")).toEqual({ panel: true, member: "ready" });
    }
  });

  it("are never offered on another team, whoever is looking", async () => {
    state.admin = true;
    expect(await choicesOn("2")).toEqual({ panel: false, member: "none" });
    Object.assign(state, { admin: false, member: true });
    expect((await choicesOn("2")).panel).toBe(false);
  });

  it("follow the same rule while the plan is free, and are not for guests", async () => {
    vi.setSystemTime(new Date("2027-01-31T12:00:00Z"));
    expect(await choicesOn("1")).toEqual({ panel: true, member: "ready" });
    expect(await choicesOn("2")).toEqual({ panel: false, member: "none" });
    state.user = null;
    expect(await choicesOn("1")).toEqual({ panel: false, member: "none" });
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
