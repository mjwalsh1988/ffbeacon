import { beforeEach, describe, expect, it, vi } from "vitest";

/** Any call into lib/sleeper is recorded and throws: the resolver makes none. */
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
}));

vi.mock("@/lib/supabase/server", () => {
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
        async maybeSingle() {
          if (table === "user_preferences") {
            return { data: { current_sleeper_league_id: db.current }, error: null };
          }
          if (db.failing) return { data: null, error: { message: "timed out" } };
          const found = db.stored.includes(String(id));
          return {
            data: found ? { id: `row-${id}`, sleeper_league_id: id, name: "Home" } : null,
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

import { resolveCalculatorLeague } from "./resolve-calculator-league";

/** Each claim, and how many league reads had happened when it was made. */
const claims: Array<{ id: string; readsBefore: number }> = [];
let refuse = false;
const allowLeague = async (id: string) => {
  claims.push({ id, readsBefore: loader.asked.length });
  return !refuse;
};
const GUEST = { userId: null, allowLeague };
const MEMBER = { userId: "u1", savedUsername: "saved_name", allowLeague };
const NOT_STORED =
  "That league is not loaded yet. Enter a Sleeper username and choose it to load it.";

beforeEach(() => {
  sleeperCalls.length = 0;
  loader.asked.length = 0;
  db.current = null;
  db.stored = ["900", "901"];
  db.failing = false;
  db.reads.length = 0;
  claims.length = 0;
  refuse = false;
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

  it.each([
    ["failed", true],
    [undefined, false],
    ["FAILED", false],
    ["ok", false],
    [["failed"], false],
  ])("reads sync=%s as stale rosters %s", async (sync, staleRosters) => {
    expect(await resolveCalculatorLeague({ league: "900", sync }, GUEST)).toMatchObject({
      mode: "league",
      staleRosters,
    });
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
    expect(loader.asked).toEqual([["901", { username: null, sleeperUserId: null, userId: "u1" }]]);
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
    expect(await resolveCalculatorLeague(params, reader)).toMatchObject({
      mode: "open",
      picker: { notice: "League mode is busy right now. Try again in a minute." },
    });
    expect(claims).toHaveLength(1);
    expect(loader.asked).toEqual([]);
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

  it("makes no Sleeper request on any path", async () => {
    db.current = "901";
    await resolveCalculatorLeague({}, MEMBER);
    await resolveCalculatorLeague({ league: "900", username: "a_fan", user: "77" }, GUEST);
    await resolveCalculatorLeague({ league: "5" }, MEMBER);
    await resolveCalculatorLeague({ league: "none" }, MEMBER);
    expect(sleeperCalls).toEqual([]);
  });
});
