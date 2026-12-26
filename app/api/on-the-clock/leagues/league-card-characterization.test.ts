/**
 * Characterization of GET /api/on-the-clock/leagues, written before the league
 * card mapping is extracted (CK-T302). The handler runs with its real Sleeper
 * client, format detection, classification and rate limit helpers; only the
 * network, the database client, the settings and the session are faked. Every
 * expected value is written out by hand.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHash } from "node:crypto";

const { events, rpcMock, loadSettingsMock, fetchMock, loadSavedMock, ensureIdMock, formatState } =
  vi.hoisted(() => ({
    events: [] as string[],
    rpcMock: vi.fn(),
    loadSettingsMock: vi.fn(),
    fetchMock: vi.fn(),
    loadSavedMock: vi.fn(),
    ensureIdMock: vi.fn(),
    formatState: { supported: null as string[] | null, rows: [] as unknown[] },
  }));

// An active reader: suspension has its own tests (suspended-routes.test.ts).
vi.mock("@/lib/account-tracking/reader-access", () => ({
  readerAccess: async () => ({ state: "active", userId: "u1" }),
  suspendedRefusal: async () => null,
  suspendedJson: async () => null,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({}),
  createAdminClient: () => ({
    rpc: rpcMock,
    from: (table: string) => {
      events.push(`from:${table}`);
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: async () => ({ data: formatState.rows, error: null }),
        maybeSingle: async () => ({
          data: { supported_format_slugs: formatState.supported },
          error: null,
        }),
      };
      return builder;
    },
  }),
}));
vi.mock("@/lib/on-the-clock/settings", () => ({ readOnTheClockSettings: async (client: unknown) => ({ ok: true, settings: await loadSettingsMock(client) }) }));
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: loadSavedMock,
  ensureSleeperUserId: ensureIdMock,
}));
vi.mock("@/lib/sleeper-budget", () => ({
  acquireSleeperToken: async () => {},
  pauseSleeperBudget: () => {},
  isSleeperJobContext: () => false,
}));

vi.mock("@/lib/league-reader", () => ({ leagueReaderSignedIn: async () => true }));

import { GET } from "./route";

function row(
  slug: string,
  display_name: string,
  league_type: string,
  scoring_type: string,
  is_superflex: boolean,
  display_order: number,
) {
  return {
    slug,
    display_name,
    league_type,
    scoring_type,
    is_superflex,
    te_premium_bonus: 0,
    display_order,
  };
}

const ALL_ROWS = [
  row("redraft-ppr-std", "Redraft PPR", "redraft", "ppr", false, 1),
  row("redraft-half-std", "Redraft Half PPR", "redraft", "half_ppr", false, 2),
  row("redraft-ppr-sflex", "Redraft Superflex", "redraft", "ppr", true, 3),
  row("dynasty-ppr-std", "Dynasty PPR", "dynasty", "ppr", false, 4),
  row("dynasty-ppr-sflex", "Dynasty Superflex", "dynasty", "ppr", true, 5),
  row("bestball-ppr-std", "Best Ball", "redraft", "ppr", false, 6),
];

const PATH_USER = "/v1/user/Mike";
const PATH_LEAGUES = "/v1/user/u1/leagues/nfl/2026";

/** What the two Sleeper URLs answer. A number is a bare HTTP error status. */
let userReply: unknown;
let leaguesReply: unknown;

function reply(value: unknown): Response {
  if (typeof value === "number") return new Response("error", { status: value });
  return new Response(JSON.stringify(value), { status: 200 });
}

function settings(enabled: boolean, maxActiveLeagues: number) {
  return { feature: { enabled }, limits: { maxActiveLeagues } };
}

const HEADERS = { "x-requested-with": "ff-beacon", "x-real-ip": "203.0.113.7" };

/** The limit key: SHA-256 of purpose, salt and address, never the address. */
const IP_KEY = createHash("sha256").update("on-the-clock:card-test-salt:203.0.113.7").digest("hex");
vi.stubEnv("LEAGUE_SYNC_IP_SALT", "card-test-salt");

async function call(qs = "?username=Mike&season=2026", headers: Record<string, string> = HEADERS) {
  const res = await GET(new Request(`http://test/api/on-the-clock/leagues${qs}`, { headers }));
  return { res, body: await res.json() };
}

/** A Sleeper league object with only the fields a case cares about changed. */
function league(id: string, over: Record<string, unknown> = {}) {
  return {
    league_id: id,
    name: `League ${id}`,
    season: "2026",
    sport: "nfl",
    status: "drafting",
    total_rosters: 12,
    draft_id: `D_${id}`,
    avatar: null,
    settings: { type: 0 },
    scoring_settings: { rec: 1 },
    roster_positions: ["QB", "RB", "WR", "TE", "FLEX", "BN"],
    ...over,
  };
}

/** The card a default league() becomes. */
function card(id: string, over: Record<string, unknown> = {}) {
  return {
    leagueId: id,
    draftId: `D_${id}`,
    season: "2026",
    name: `League ${id}`,
    totalRosters: 12,
    avatar: null,
    draftStatus: "drafting",
    stage: "drafting",
    formatSlug: "redraft-ppr-std",
    formatLabel: "Redraft PPR",
    formatDerivedLabel: "Redraft PPR",
    formatIsClosest: false,
    keeperStyle: "redraft",
    categoryKey: "redraft",
    ...over,
  };
}

async function cardsFor(leagues: unknown[]) {
  leaguesReply = leagues;
  const { res, body } = await call();
  expect(res.status).toBe(200);
  return body.leagues;
}

beforeEach(() => {
  vi.clearAllMocks();
  events.length = 0;
  formatState.supported = null;
  formatState.rows = ALL_ROWS;
  userReply = { user_id: "u1", username: "mike" };
  leaguesReply = [];
  loadSettingsMock.mockImplementation(async () => {
    events.push("settings");
    return settings(true, 10);
  });
  rpcMock.mockImplementation(async (name: string) => {
    events.push(`rpc:${name}`);
    return { data: true, error: null };
  });
  fetchMock.mockImplementation(async (url: string) => {
    events.push(`fetch:${new URL(url).pathname}`);
    return reply(url.includes("/leagues/") ? leaguesReply : userReply);
  });
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("league card shapes", () => {
  it("maps a dynasty superflex league to the whole card and nothing else", async () => {
    const cards = await cardsFor([
      league("a", {
        name: "Dynasty Room",
        total_rosters: 10,
        avatar: "abc123",
        status: "pre_draft",
        settings: { type: 2 },
        roster_positions: ["QB", "RB", "SUPER_FLEX", "BN"],
        previous_league_id: "999",
      }),
    ]);
    expect(cards).toStrictEqual([
      {
        leagueId: "a",
        draftId: "D_a",
        season: "2026",
        name: "Dynasty Room",
        totalRosters: 10,
        avatar: "abc123",
        draftStatus: "pre_draft",
        stage: "pre_draft",
        formatSlug: "dynasty-ppr-sflex",
        formatLabel: "Dynasty Superflex",
        formatDerivedLabel: "Dynasty PPR Superflex",
        formatIsClosest: false,
        keeperStyle: "dynasty",
        categoryKey: "dynasty",
      },
    ]);
  });

  it("maps redraft, keeper, best ball and chopped leagues", async () => {
    const cards = await cardsFor([
      league("redraft"),
      league("keeper", { settings: { type: 1 } }),
      league("bestball", { settings: { type: 0, best_ball: 1 } }),
      league("chopped", { settings: { type: 3 } }),
    ]);
    expect(cards).toStrictEqual([
      card("redraft"),
      card("keeper", { keeperStyle: "keeper" }),
      card("bestball", {
        formatSlug: "bestball-ppr-std",
        formatLabel: "Best Ball",
        formatDerivedLabel: "Best Ball Redraft PPR",
        categoryKey: "best-ball-redraft",
      }),
      card("chopped", { categoryKey: "chopped" }),
    ]);
  });

  it("marks a closest format when the exact one is not carried", async () => {
    const cards = await cardsFor([
      league("half", { settings: { type: 2 }, scoring_settings: { rec: 0.5 } }),
    ]);
    expect(cards).toStrictEqual([
      card("half", {
        formatSlug: "dynasty-ppr-std",
        formatLabel: "Dynasty PPR",
        formatDerivedLabel: "Dynasty Half PPR",
        formatIsClosest: true,
        keeperStyle: "dynasty",
        categoryKey: "dynasty",
      }),
    ]);
  });

  it("only matches formats the source lists as supported", async () => {
    formatState.supported = ["redraft-half-std"];
    const cards = await cardsFor([league("a")]);
    expect(cards).toStrictEqual([
      card("a", {
        formatSlug: "redraft-half-std",
        formatLabel: "Redraft Half PPR",
        formatIsClosest: true,
      }),
    ]);
  });

  it("nulls the slug and label when no format shares the league type", async () => {
    formatState.supported = ["redraft-ppr-std"];
    const cards = await cardsFor([league("a", { settings: { type: 2 } })]);
    expect(cards).toStrictEqual([
      card("a", {
        formatSlug: null,
        formatLabel: null,
        formatDerivedLabel: null,
        formatIsClosest: false,
        keeperStyle: "dynasty",
        categoryKey: "dynasty",
      }),
    ]);
  });

  it("passes each status through and stages it", async () => {
    const cards = await cardsFor([
      league("done", { status: "complete" }),
      league("season", { status: "in_season" }),
      league("pre", { status: "pre_draft" }),
      league("live", { status: "drafting" }),
      league("post", { status: "post_season" }),
    ]);
    expect(cards).toStrictEqual([
      card("live"),
      card("pre", { draftStatus: "pre_draft", stage: "pre_draft" }),
      card("done", { draftStatus: "complete", stage: "completed" }),
      card("season", { draftStatus: "in_season", stage: "completed" }),
      card("post", { draftStatus: "post_season", stage: "completed" }),
    ]);
  });

  it("reads a missing avatar and missing league settings as defaults", async () => {
    const cards = await cardsFor([
      {
        league_id: "bare",
        name: "Bare",
        season: "2025",
        status: "complete",
        total_rosters: 8,
        draft_id: "D_bare",
      },
    ]);
    expect(cards).toStrictEqual([
      {
        leagueId: "bare",
        draftId: "D_bare",
        season: "2025",
        name: "Bare",
        totalRosters: 8,
        avatar: null,
        draftStatus: "complete",
        stage: "completed",
        formatSlug: "redraft-ppr-std",
        formatLabel: "Redraft PPR",
        formatDerivedLabel: "Redraft Standard",
        formatIsClosest: true,
        keeperStyle: "redraft",
        categoryKey: "redraft",
      },
    ]);
  });

  it("leaves out a league whose draft_id is missing, null, empty or not a string", async () => {
    const cards = await cardsFor([
      league("none", { draft_id: undefined }),
      league("null", { draft_id: null }),
      league("empty", { draft_id: "" }),
      league("number", { draft_id: 42 }),
      league("kept"),
    ]);
    expect(cards).toStrictEqual([card("kept")]);
  });
});

describe("order, cap and userId", () => {
  it("caps each stage on its own, keeping Sleeper's order inside a stage", async () => {
    loadSettingsMock.mockResolvedValue(settings(true, 2));
    leaguesReply = [
      league("c1", { status: "complete" }),
      league("d1"),
      league("nodraft", { draft_id: null }),
      league("p1", { status: "pre_draft" }),
      league("c2", { status: "in_season" }),
      league("d2"),
      league("c3", { status: "complete" }),
      league("d3"),
    ];
    const { body } = await call();
    expect(body.leagues.map((l: { leagueId: string }) => l.leagueId)).toEqual([
      "d1",
      "d2",
      "p1",
      "c1",
      "c2",
    ]);
    expect(body.truncated).toBe(true);
  });

  it("is not truncated when a stage is exactly at the cap", async () => {
    loadSettingsMock.mockResolvedValue(settings(true, 1));
    leaguesReply = [league("d1"), league("nodraft", { draft_id: "" })];
    const { body } = await call();
    expect(body).toStrictEqual({
      ok: true,
      season: "2026",
      userId: "u1",
      leagues: [card("d1")],
      truncated: false,
    });
  });

  it("answers saved mode with the saved user id and one Sleeper request", async () => {
    loadSavedMock.mockResolvedValue({ username: "Mike" });
    ensureIdMock.mockResolvedValue({ username: "Mike", sleeperUserId: "u1" });
    const { body } = await call("?saved=1&season=2026&username=Other");
    expect(body).toStrictEqual({
      ok: true,
      season: "2026",
      userId: "u1",
      leagues: [],
      truncated: false,
    });
    expect(fetchMock.mock.calls.map((c) => new URL(c[0]).pathname)).toEqual([PATH_LEAGUES]);
  });
});

describe("refusals and failures", () => {
  const NOT_FOUND = { error: "We could not find a Sleeper user with that name." };

  it("states the refusal for a missing header, a bad username and a bad season", async () => {
    const noHeader = await call("?username=Mike&season=2026", {});
    expect([noHeader.res.status, noHeader.body]).toEqual([403, { error: "Invalid request" }]);
    const badName = await call("?username=bad%20name&season=2026");
    expect([badName.res.status, badName.body]).toEqual([
      400,
      { error: "Enter a valid Sleeper username." },
    ]);
    const badSeason = await call("?username=Mike&season=20");
    expect([badSeason.res.status, badSeason.body]).toEqual([400, { error: "Invalid season." }]);
    expect(badSeason.res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(events).toEqual([]);
  });

  it("answers 401 in saved mode with nothing saved", async () => {
    loadSavedMock.mockResolvedValue(null);
    const { res, body } = await call("?saved=1&season=2026");
    expect([res.status, body]).toEqual([
      401,
      { error: "Sign in and save your Sleeper username first." },
    ]);
    expect(events).toEqual([]);
  });

  it("answers 503 with the switch off, claiming nothing", async () => {
    loadSettingsMock.mockImplementation(async () => {
      events.push("settings");
      return settings(false, 10);
    });
    const { res, body } = await call();
    expect([res.status, body]).toEqual([503, { error: "On The Clock is not available yet." }]);
    expect(events).toEqual(["settings"]);
  });

  it("checks the switch, claims both buckets, then asks Sleeper, then reads formats", async () => {
    await call();
    expect(events).toEqual([
      "settings",
      "rpc:try_claim_on_the_clock_ip_budget",
      "rpc:try_claim_on_the_clock_lookup",
      `fetch:${PATH_USER}`,
      `fetch:${PATH_LEAGUES}`,
      "from:source_registry",
      "from:format_configs",
    ]);
    expect(rpcMock.mock.calls).toStrictEqual([
      [
        "try_claim_on_the_clock_ip_budget",
        { p_ip_key: IP_KEY, p_max_requests: 40, p_window_seconds: 60 },
      ],
      [
        "try_claim_on_the_clock_lookup",
        { p_ip: IP_KEY, p_username: "mike", p_window_seconds: 10 },
      ],
    ]);
  });

  it.each([
    ["try_claim_on_the_clock_ip_budget", 1],
    ["try_claim_on_the_clock_lookup", 2],
  ])("answers 429 with no Retry-After when %s refuses", async (refused, claims) => {
    rpcMock.mockImplementation(async (name: string) => ({ data: name !== refused, error: null }));
    const { res, body } = await call();
    expect([res.status, body]).toEqual([
      429,
      { error: "Too many lookups. Try again in a few seconds." },
    ]);
    expect(res.headers.get("Retry-After")).toBeNull();
    expect(rpcMock).toHaveBeenCalledTimes(claims);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fails closed with 503 when a claim cannot be evaluated", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    rpcMock.mockResolvedValue({ data: null, error: { message: "down" } });
    const { res, body } = await call();
    expect([res.status, body]).toEqual([503, { error: "Try again in a moment." }]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 404 and asks for no leagues when Sleeper answers null", async () => {
    userReply = null;
    const { res, body } = await call();
    expect([res.status, body]).toEqual([404, NOT_FOUND]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("answers 502 and asks for no leagues when the user request fails", async () => {
    userReply = 500;
    const { res, body } = await call();
    expect([res.status, body]).toEqual([
      502,
      { error: "We could not reach Sleeper to load your leagues. Wait a moment and try again." },
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("answers 200 with no leagues for an empty list", async () => {
    leaguesReply = [];
    const { res, body } = await call();
    expect(res.status).toBe(200);
    expect(body).toStrictEqual({
      ok: true,
      season: "2026",
      userId: "u1",
      leagues: [],
      truncated: false,
    });
  });

  // getSleeperLeaguesOrNull reads a JSON null as no usable answer.
  it.each([
    ["a failed request", 500],
    ["a JSON null", null],
  ])("answers 502, reading no formats, for %s", async (_label, value) => {
    leaguesReply = value;
    const { res, body } = await call();
    expect([res.status, body]).toEqual([
      502,
      { error: "We could not reach Sleeper to load your leagues. Wait a moment and try again." },
    ]);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect(events).not.toContain("from:format_configs");
  });
});
