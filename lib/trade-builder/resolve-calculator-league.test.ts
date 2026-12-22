import { beforeEach, describe, expect, it, vi } from "vitest";

/** Any call into lib/sleeper is recorded and throws. */
const sleeperCalls = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/sleeper", async (importOriginal) => {
  const real = await importOriginal<Record<string, unknown>>();
  return Object.fromEntries(
    Object.entries(real).map(([name, value]) => [
      name,
      typeof value === "function"
        ? () => {
            sleeperCalls.push(name);
            throw new Error(`Sleeper was called: ${name}`);
          }
        : value,
    ]),
  );
});

const db = vi.hoisted(() => ({
  current: null as string | null,
  stored: [] as string[],
  failing: false,
  reads: [] as string[],
  /** The stored league's last sync. */
  minutesOld: 5,
  status: "complete",
}));

/** The real refresh over a stand-in pulse, which records each sync it runs. */
const pulse = vi.hoisted(() => ({
  synced: [] as Array<{ id: string; readsBefore: number }>,
  derived: 0,
  result: "ok" as "ok" | "partial" | "failed" | "throws",
}));
vi.mock("@/lib/league-pulse", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/league-pulse")>()),
  pulseLeagueCore: async (_db: unknown, id: string) => {
    pulse.synced.push({ id, readsBefore: loader.asked.length });
    if (pulse.result === "throws") throw new Error("lost the database");
    if (pulse.result !== "ok") db.status = "error";
    if (pulse.result === "failed") return { ok: false, reason: "sleeper_failed" };
    if (pulse.result === "partial") {
      return { ok: true, leagueRowId: "row", cached: true, syncFailed: "rosters" };
    }
    db.minutesOld = 0;
    db.status = "complete";
    return { ok: true, leagueRowId: "row", cached: false };
  },
  pulseLeagueDerived: async () => {
    pulse.derived += 1;
    return { transactions: 0 };
  },
}));

vi.mock("@/lib/supabase/server", () => {
  const row = (id: unknown) => ({
    id: `row-${id}`,
    sleeper_league_id: id,
    name: "Home",
    last_pulsed_at: new Date(Date.now() - db.minutesOld * 60_000).toISOString(),
    pulse_status: db.status,
    frozen_at: null,
  });
  const client = () => ({
    from(table: string) {
      db.reads.push(table);
      let id: unknown = null;
      const query = {
        select: () => query,
        eq(_column: string, value: unknown) {
          id = value;
          return query;
        },
        async in(_column: string, ids: string[]) {
          if (db.failing) return { data: null, error: { message: "timed out" } };
          return { data: ids.filter((i) => db.stored.includes(i)).map(row), error: null };
        },
        async maybeSingle() {
          if (table === "user_preferences") {
            return { data: { current_sleeper_league_id: db.current }, error: null };
          }
          if (db.failing) return { data: null, error: { message: "timed out" } };
          const found = db.stored.includes(String(id));
          return {
            data: found ? row(id) : null,
            error: null,
          };
        },
      };
      return query;
    },
  });
  return {
    createClient: async () => client(),
    createAdminClient: () => client(),
    createCachedReadClient: () => client(),
  };
});

// No board for the league, so the real loader stops after the league row.
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({ coverage: "none", derived: { league_type: "redraft" } }),
}));

const loader = vi.hoisted(() => ({ asked: [] as unknown[][] }));
vi.mock("./load-calculator-league", async (importOriginal) => {
  const real = await importOriginal<typeof import("./load-calculator-league")>();
  return {
    loadCalculatorLeague: (...args: Parameters<typeof real.loadCalculatorLeague>) => {
      loader.asked.push(args);
      return real.loadCalculatorLeague(...args);
    },
  };
});

const home = vi.hoisted(() => ({
  memberHome: true,
  /** The Sleeper user ids holding a roster in the stored league. */
  owners: ["55"] as string[],
  coOwners: [] as string[],
}));
vi.mock("@/lib/site-layout/settings", () => ({
  loadSiteLayout: async () => ({ cockpit: { memberHome: home.memberHome } }),
}));
vi.mock("@/lib/league-positional-war-data", () => ({
  loadViewerCandidates: async () =>
    home.owners.map((id, index) => ({
      sleeperRosterId: index + 1,
      ownerSleeperUsername: null,
      ownerSleeperUserId: id,
      coOwnerIds: home.coOwners,
    })),
}));

import { resolveCalculatorLeague } from "./resolve-calculator-league";

/** Each claim, and how many league reads had happened when it was made. */
const claims: Array<{ id: string; readsBefore: number }> = [];
let refuse = false;
const allowLeague = async (id: string) => {
  claims.push({ id, readsBefore: loader.asked.length });
  return !refuse;
};
const GUEST = { userId: null, allowLeague };
const HANDLE = {
  username: "saved_name",
  sleeperUserId: "55",
  displayName: "Saved",
  avatar: null,
  verifiedAt: null,
};
const MEMBER = {
  userId: "u1",
  savedUsername: "saved_name",
  savedHandle: HANDLE,
  allowLeague,
};
const NOT_STORED =
  "That league is not loaded yet. Enter a Sleeper username and choose it to load it.";

beforeEach(() => {
  sleeperCalls.length = 0;
  loader.asked.length = 0;
  db.current = null;
  db.stored = ["900", "901"];
  db.failing = false;
  db.reads.length = 0;
  db.minutesOld = 5;
  db.status = "complete";
  pulse.synced.length = 0;
  pulse.derived = 0;
  pulse.result = "ok";
  claims.length = 0;
  refuse = false;
  home.memberHome = true;
  home.owners = ["55"];
  home.coOwners = [];
});

describe("resolveCalculatorLeague", () => {
  it("is open with no league for a guest, and reads nothing", async () => {
    expect(await resolveCalculatorLeague({}, GUEST)).toEqual({
      mode: "open",
      picker: { initialUsername: null, notice: null },
    });
    expect(db.reads).toEqual([]);
  });

  it("opens the named league and hands the loader the reader", async () => {
    const view = await resolveCalculatorLeague(
      { league: "900", username: "a_fan", user: "77" },
      GUEST,
    );
    expect(view).toMatchObject({
      mode: "league",
      username: "a_fan",
      signedIn: false,
      noLeagueHref: "/tools/trade-calculator?league=none",
      league: { sleeperLeagueId: "900" },
    });
    expect(loader.asked).toEqual([
      ["900", { username: "a_fan", sleeperUserId: "77", userId: null }],
    ]);
  });

  it("opens a member's current league, known by the saved handle", async () => {
    db.current = "901";
    const view = await resolveCalculatorLeague({}, MEMBER);
    expect(view).toMatchObject({
      mode: "league",
      username: "saved_name",
      signedIn: true,
      league: { sleeperLeagueId: "901" },
    });
    // The saved handle is left to the loader, which matches it by id.
    expect(loader.asked).toEqual([
      ["901", { username: null, sleeperUserId: null, userId: "u1", savedHandle: HANDLE }],
    ]);
  });

  it("opens the current league for a co-owner", async () => {
    db.current = "901";
    home.owners = ["1"];
    home.coOwners = ["55"];
    expect(await resolveCalculatorLeague({}, MEMBER)).toMatchObject({ mode: "league" });
  });

  it.each([
    ["the member home switch is off", () => (home.memberHome = false), MEMBER],
    ["the member holds no roster there", () => (home.owners = ["1"]), MEMBER],
    [
      "the saved handle has no Sleeper user id",
      () => {},
      { ...MEMBER, savedHandle: { ...HANDLE, sleeperUserId: null } },
    ],
    ["there is no saved handle", () => {}, { ...MEMBER, savedHandle: null }],
  ])("ignores the current league when %s", async (_name, arrange, reader) => {
    db.current = "901";
    arrange();
    expect(await resolveCalculatorLeague({}, reader)).toMatchObject({
      mode: "open",
      picker: { notice: null },
    });
    expect(loader.asked).toEqual([]);
    expect(claims).toEqual([]);
  });

  it.each([undefined, "saved_name", "Saved_NAME"])(
    "carries no name in league links for a member on their own handle (%s)",
    async (name) => {
      expect(
        await resolveCalculatorLeague({ league: "900", username: name }, MEMBER),
      ).toMatchObject({ mode: "league", linkUsername: null });
    },
  );

  it.each([
    ["a member viewing somebody else", MEMBER],
    ["a guest", GUEST],
  ])("carries the named user in league links for %s", async (_name, reader) => {
    expect(
      await resolveCalculatorLeague({ league: "900", username: "a_fan" }, reader),
    ).toMatchObject({ mode: "league", linkUsername: "a_fan" });
  });

  it("lets the address win over the current league", async () => {
    db.current = "901";
    const view = await resolveCalculatorLeague({ league: "900" }, MEMBER);
    expect(view).toMatchObject({ league: { sleeperLeagueId: "900" } });
    expect(db.reads).not.toContain("user_preferences");
  });

  it("stays open for league=none, even with a current league", async () => {
    db.current = "901";
    expect(await resolveCalculatorLeague({ league: "none" }, MEMBER)).toEqual({
      mode: "open",
      picker: { initialUsername: "saved_name", notice: null },
    });
    expect(db.reads).toEqual([]);
  });

  it("is open for a member with no current league", async () => {
    expect(await resolveCalculatorLeague({}, MEMBER)).toMatchObject({
      mode: "open",
      picker: { notice: null },
    });
    expect(loader.asked).toEqual([]);
  });

  it("says when the named league is not stored", async () => {
    expect(await resolveCalculatorLeague({ league: "5", username: "a_fan" }, GUEST)).toEqual({
      mode: "open",
      picker: { initialUsername: "a_fan", notice: NOT_STORED },
    });
  });

  it("says when the league could not be read", async () => {
    db.failing = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await resolveCalculatorLeague({ league: "900" }, GUEST)).toEqual({
      mode: "open",
      picker: {
        initialUsername: null,
        notice: "That league could not be read. Try again in a moment.",
      },
    });
    log.mockRestore();
  });

  it.each([
    ["arrays", ["900", "901"]],
    ["a long string", "9".repeat(5000)],
    ["script text", "<script>alert(1)</script>"],
    ["a path", "../900"],
    ["empty", ""],
  ])("ignores %s in every parameter", async (_name, value) => {
    expect(
      await resolveCalculatorLeague({ league: value, username: value, user: value }, GUEST),
    ).toEqual({ mode: "open", picker: { initialUsername: null, notice: null } });
    expect(loader.asked).toEqual([]);

    await resolveCalculatorLeague({ league: "900", username: value, user: value }, GUEST);
    expect(loader.asked).toEqual([
      ["900", { username: null, sleeperUserId: null, userId: null }],
    ]);
  });

  it.each([
    ["named in the address", { league: "900" }, GUEST],
    ["the member's current league", {}, MEMBER],
  ])("reads no league %s when the gate refuses", async (_name, params, reader) => {
    db.current = "901";
    refuse = true;
    db.minutesOld = 90;
    expect(await resolveCalculatorLeague(params, reader)).toMatchObject({
      mode: "open",
      picker: { notice: "League mode is busy right now. Try again in a minute." },
    });
    expect(claims).toHaveLength(1);
    expect(loader.asked).toEqual([]);
    expect(pulse.synced).toEqual([]);
  });

  it("claims once, before the league is read", async () => {
    await resolveCalculatorLeague({ league: "900" }, GUEST);
    expect(claims).toEqual([{ id: "900", readsBefore: 0 }]);
    expect(loader.asked).toHaveLength(1);
  });

  it("claims nothing when no league is about to load", async () => {
    await resolveCalculatorLeague({}, GUEST);
    await resolveCalculatorLeague({ league: "none" }, MEMBER);
    await resolveCalculatorLeague({ league: "9,0" }, GUEST);
    await resolveCalculatorLeague({}, MEMBER);
    expect(claims).toEqual([]);
  });

  it("does not sync a fresh league for a member", async () => {
    expect(await resolveCalculatorLeague({ league: "900" }, MEMBER)).toMatchObject({
      mode: "league",
      staleRosters: false,
    });
    expect(pulse.synced).toEqual([]);
  });

  it("syncs a stale league once for a member, then loads it", async () => {
    db.minutesOld = 61;
    // No saved handle: the sync is of the league, so it needs none.
    const view = await resolveCalculatorLeague({ league: "900" }, { userId: "u1", allowLeague });
    expect(view).toMatchObject({ mode: "league", staleRosters: false });
    expect(view).not.toHaveProperty("league.rostersFresh");
    expect(pulse.synced).toEqual([{ id: "900", readsBefore: 0 }]);
    expect(pulse.derived).toBe(1);
    expect(loader.asked).toHaveLength(1);
  });

  it.each(["failed", "partial", "throws"] as const)(
    "shows the stored rosters as stale when the sync is %s",
    async (result) => {
      db.minutesOld = 61;
      pulse.result = result;
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      expect(await resolveCalculatorLeague({ league: "900" }, MEMBER)).toMatchObject({
        mode: "league",
        staleRosters: true,
        league: { sleeperLeagueId: "900" },
      });
      expect(pulse.synced).toHaveLength(1);
      quiet.mockRestore();
    },
  );

  it("never syncs for a guest, and says when the rosters are old", async () => {
    db.minutesOld = 61;
    expect(await resolveCalculatorLeague({ league: "900" }, GUEST)).toMatchObject({
      mode: "league",
      staleRosters: true,
    });
    expect(pulse.synced).toEqual([]);
  });

  it("syncs nothing with no league, or one that is not stored", async () => {
    db.minutesOld = 61;
    await resolveCalculatorLeague({}, MEMBER);
    await resolveCalculatorLeague({ league: "none" }, MEMBER);
    await resolveCalculatorLeague({ league: "5" }, MEMBER);
    expect(pulse.synced).toEqual([]);
  });

  it("makes no Sleeper request when the league is fresh", async () => {
    db.current = "901";
    await resolveCalculatorLeague({}, MEMBER);
    await resolveCalculatorLeague({ league: "900", username: "a_fan", user: "77" }, GUEST);
    await resolveCalculatorLeague({ league: "5" }, MEMBER);
    await resolveCalculatorLeague({ league: "none" }, MEMBER);
    expect(sleeperCalls).toEqual([]);
  });
});
