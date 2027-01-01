import { PassThrough } from "node:stream";
import { renderToPipeableStream, renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";

const state = {
  premium: true,
  startsOn: "2027-02-01",
  user: null as { id: string } | null,
  admin: false,
  member: false,
  /** The renewal's card was declined yesterday, so the grace days are running. */
  grace: false,
  periodsFail: false,
  /** The saved Sleeper account could not be read. */
  handleReadFails: false,
  sellsReviews: false,
  /** Beacon Plus is on sale. */
  salesOpen: false,
  /** What the reader's orders say. */
  notice: null as null | { kind: "unread" },
  row: null as unknown,
  /** The Sleeper id saved on the account. Rosters 1 and 2 are owned by s1 and s2. */
  savedSleeperId: "s1" as string | null,
  rosterReadFails: false,
  linkUser: null as null | { username: string; sleeperUserId: string | null; source: "url" },
  clientProps: [] as unknown[],
  fullReads: 0,
  /** What a build answers. Null means a build is a mistake. */
  build: null as null | (() => unknown),
  mockDraft: false as boolean | "fails",
  builds: [] as Record<string, unknown>[],
};

const SECRET = "SECRETDETAIL";

vi.mock("@/lib/membership/settings", async () => {
  const { DEFAULT_MEMBERSHIP_SETTINGS } = await import("@/lib/membership/default-settings");
  return {
    loadMembershipSettings: async () => ({
      ...DEFAULT_MEMBERSHIP_SETTINGS,
      programStartsOn: state.startsOn,
      sales: { ...DEFAULT_MEMBERSHIP_SETTINGS.sales, enabled: state.salesOpen },
      features: { "game-plan": { premium: state.premium }, "mock-draft-boards": { premium: true } },
    }),
  };
});
vi.mock("@/lib/mock-draft/settings-store", () => ({
  isMockDraftEnabled: async () => {
    if (state.mockDraft === "fails") throw new Error("down");
    return state.mockDraft;
  },
}));
vi.mock("@/lib/admin-auth", () => ({ getIsAdmin: async () => state.admin }));
vi.mock("@/lib/membership/store", () => ({
  loadPeriods: async () => {
    if (state.periodsFail) throw new Error("down");
    if (state.grace) {
      return [{ id: "p", plan: "monthly", startsAt: "2027-01-28T12:00:00Z", endsAt: "2027-02-28T12:00:00Z", revokedAt: null, orderId: "o" }];
    }
    return state.member
      ? [{ id: "p", plan: "monthly", startsAt: "2000-01-01T00:00:00Z", endsAt: "2099-01-01T00:00:00Z", revokedAt: null }]
      : [];
  },
}));
vi.mock("@/lib/membership/locked-notice", () => ({ loadLockedNotice: async () => state.notice }));
vi.mock("@/lib/supabase/server", () => {
  const builder = (table: string) => {
    const b = {
      select: () => b,
      eq: () => b,
      gt: () => b,
      order: () => b,
      limit: () => b,
      then: (resolve: (v: unknown) => unknown) =>
        resolve(
          table === "rosters" && !state.rosterReadFails
            ? {
                data: [1, 2].map((n) => ({ sleeper_roster_id: n, owner_user_id: `s${n}`, co_owners: null })),
                error: null,
              }
            : table === "trade_suggestion_declines"
              ? { data: [], error: null }
              : { data: null, error: { message: "down" } },
        ),
      maybeSingle: async () => ({
        data:
          table === "league_blueprint_cache"
            ? state.row
            : table === "membership_subscriptions" && state.grace
              ? { id: "s", origin_order_id: "o", past_due_since: "2027-02-28T12:00:00Z" }
              : null,
        error: null,
      }),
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
  resolveSleeperViewer: async (
    _client: unknown,
    username: string | undefined,
    options?: { onReadFailed: () => void },
  ) => {
    if (state.handleReadFails) options?.onReadFailed();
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
  loadOfferState: async () => ({
    settings: { placements: { blueprintSection: state.sellsReviews } },
    availability: {},
    products: state.sellsReviews ? [{ family: "team-review", placements: ["blueprint"] }] : [],
  }),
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
import { GamePlanAheadNotice } from "@/components/membership/game-plan-ahead-notice";
import { BLUEPRINT_MODEL_VERSION } from "@/lib/league-blueprint/types";
import { hasFeatureAccess } from "@/lib/membership/access";

const props = (roster?: string, username?: string) => ({
  params: Promise.resolve({ league_id: "123" }),
  searchParams: Promise.resolve({ ...(roster ? { roster } : {}), ...(username ? { username } : {}) }),
});
/** The element tree, without rendering the unlocked page's async body. */
const isLocked = async () => JSON.stringify(await Page(props("1"))).includes('"monthlyPrice"');
const locked = async (roster?: string, username?: string) => renderToStaticMarkup(await Page(props(roster, username)));
/** The page once everything it waits for has arrived. */
const settled = (tree: ReactElement) =>
  new Promise<string>((resolve, reject) => {
    const out = new PassThrough();
    let html = "";
    out.on("data", (chunk) => (html += String(chunk)));
    out.on("end", () => resolve(html.replace(/<!--.*?-->/g, "")));
    const { pipe } = renderToPipeableStream(tree, { onAllReady: () => void pipe(out), onError: reject });
  });
const shareOf = async (roster: string) => /"share":(\{[^}]*\})/.exec(JSON.stringify(await Page(props(roster))))?.[1] ?? null;

beforeEach(() => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "test-secret");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-03-01T12:00:00Z"));
  Object.assign(state, { premium: true, user: { id: "u" }, admin: false, member: false, grace: false, periodsFail: false, handleReadFails: false, sellsReviews: false, salesOpen: false, notice: null, savedSleeperId: "s1", rosterReadFails: false, linkUser: null, clientProps: [], fullReads: 0, build: null, builds: [], mockDraft: false });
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
  it.each([
    [false, false],
    ["fails", false],
    [true, true],
  ] as const)("with the mock draft switch %s, names mock drafts: %s", async (on, named) => {
    state.mockDraft = on;
    expect(/mock draft/i.test(await locked("1"))).toBe(named);
  });

  it("shows the grade and nothing else from the report", async () => {
    const html = await locked("1");
    expect(html).toContain("7.3");
    expect(html).toContain("as of January 31, 2027.");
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
      view: { generatedAt: "2027-03-01T12:00:00Z", standing: { overall: 6.42, status: { label: SECRET }, reasons: [SECRET] }, priorities: [SECRET] },
      context: { sourceSlug: "ffbeacon" },
    });
    const tree = await Page(props("1"));
    const html = await settled(tree);
    expect(state.builds).toHaveLength(1);
    expect(state.builds[0]).toMatchObject({ rosterId: 1, sourceSlug: "ffbeacon", resynced: false });
    expect(html).toContain("6.4");
    expect(html).not.toContain(SECRET);
    expect(JSON.stringify(tree)).not.toContain(SECRET);
    expect(JSON.stringify(state.clientProps)).not.toContain(SECRET);
  });

  it("does not wait for a build before it shows the rest", async () => {
    state.row = null;
    state.build = () => new Promise(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const html = renderToStaticMarkup(await Page(props("1")));
    expect(html).toContain("Working out this team&#x27;s grade.");
    expect(html).toContain("An example Game Plan");
    expect(html).toContain("/plus");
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
    const html = await settled(await Page(props("1")));
    expect(html).toContain("We do not have a grade for this team yet.");
    expect(html).not.toContain("Overall grade: </span>");
    expect(html).not.toContain("9.9");
    expect(html).not.toContain(SECRET);
  });

  it("says the team is empty when the build finds no players", async () => {
    state.row = null;
    state.build = () => ({ kind: "failed", reason: "empty-roster", message: SECRET });
    expect(await settled(await Page(props("1")))).toContain("This team has no players yet, so it has no grade.");
  });

  it("asks for a team when none matched", async () => {
    const html = await locked();
    expect(html).toContain("Pick your team to see its grade.");
    expect(html).not.toContain("7.3");
    expect(state.builds).toHaveLength(0);
  });

  it("does not call a team from a friend's link the reader's own", async () => {
    state.savedSleeperId = null;
    state.linkUser = { username: "friend", sleeperUserId: null, source: "url" };
    const html = await locked("2", "friend");
    expect(html).toContain("This is the real grade for Team 2");
    expect(html).not.toContain("This is your real grade");
  });

  it("sells nothing when the membership could not be read, and still opens nothing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    Object.assign(state, { member: true, periodsFail: true });
    const tree = await Page(props("1"));
    const html = renderToStaticMarkup(tree);
    expect(html).toContain("We could not check your membership right now. Reload the page.");
    expect(html).not.toContain('href="/plus');
    expect(html).not.toContain("$4.99");
    for (const text of [html, JSON.stringify(tree), JSON.stringify(state.clientProps)]) expect(text).not.toContain(SECRET);
    expect(state.fullReads).toBe(0);
  });

  it("sells no plan and no review when the reader's orders could not be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    Object.assign(state, { sellsReviews: true, salesOpen: true });
    // The row reads its own data, so its place in the tree is what is checked.
    expect(JSON.stringify(await Page(props("1")))).toMatch(/"review":\{/);
    state.notice = { kind: "unread" };
    const tree = await Page(props("1"));
    expect(JSON.stringify(tree)).not.toMatch(/"review":\{/);
    const html = renderToStaticMarkup(tree);
    expect(html).toContain("We could not check your orders and membership right now. Reload the page.");
    expect(html).not.toContain('href="/plus');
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
    ["the rosters", { rosterReadFails: true }],
    ["the saved Sleeper account", { savedSleeperId: null, handleReadFails: true }],
  ])("is told to reload, not to link Sleeper, when %s could not be read", async (_name, over) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    Object.assign(state, over);
    const html = await locked("1");
    expect(html).toContain("We could not check which team in this league is yours right now. Reload the page.");
    expect(html).not.toContain('href="/my-beacon/sleeper-leagues"');
    expect(html).not.toContain('href="/plus');
    expect(state.fullReads).toBe(0);
  });

  it("is told to link Sleeper when no Sleeper account is saved", async () => {
    state.savedSleeperId = null;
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

describe("the review beside an open plan", () => {
  const sold = async () => JSON.stringify(await Page(props("1"))).includes('"aria-label":"Personal Team Review"');

  it("is not offered to a member, grace days included", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.sellsReviews = true;
    state.admin = true;
    expect(await sold()).toBe(true);
    Object.assign(state, { admin: false, member: true });
    expect(await sold()).toBe(false);
    Object.assign(state, { member: false, grace: true });
    expect(await isLocked()).toBe(false);
    expect(await sold()).toBe(false);
  });
});

describe("the notice that it becomes part of Beacon Plus", () => {
  const noticeDate = async () => /"startDate":"([^"]+)"/.exec(JSON.stringify(await Page(props("1"))))?.[1] ?? null;

  it("gives the settings' date before it, only while memberships are sold", async () => {
    vi.setSystemTime(new Date("2026-12-24T17:00:00Z"));
    expect(await noticeDate()).toBeNull();
    state.salesOpen = true;
    expect(await noticeDate()).toBe("February 1, 2027");
    // An admin sees what everyone sees.
    state.admin = true;
    expect(await noticeDate()).toBe("February 1, 2027");
    state.member = true;
    expect(await noticeDate()).toBeNull();
  });

  it("is gone once the date has passed", async () => {
    Object.assign(state, { salesOpen: true, admin: true });
    expect(await noticeDate()).toBeNull();
  });

  it("links to the plans", () => {
    const html = renderToStaticMarkup(<GamePlanAheadNotice startDate="February 1, 2027" />);
    expect(html).toContain("The Game Plan is free until February 1, 2027.");
    expect(html).toMatch(/<a[^>]*min-h-11[^>]*href="\/plus"|<a[^>]*href="\/plus"[^>]*min-h-11/);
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
      // A free account no longer opens this page.
      expect(text).not.toContain("to open it");
      expect(text).not.toContain(SECRET);
    }
  });
});
