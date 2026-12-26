import { describe, it, expect, vi } from "vitest";
import {
  deriveStatus,
  pickEligiblePositions,
  pickPrimaryPosition,
  runSleeperPlayersSync,
  slugifyPlayer,
} from "./sync-sleeper-players";
import type { SleeperPlayer } from "./sleeper";

const dump = vi.hoisted(() => ({ players: {} as Record<string, unknown> }));
vi.mock("./sleeper", async (original) => ({
  ...(await original<object>()),
  getSleeperPlayers: async () => dump.players,
}));

function player(p: Partial<SleeperPlayer>): SleeperPlayer {
  return { player_id: "1", first_name: "A", last_name: "B", ...p };
}

/**
 * deriveStatus reads two Sleeper fields that answer different questions, and the
 * order matters. The original version read the `active` boolean first and
 * returned early, throwing away the far more specific `status` string whenever
 * the two disagreed.
 *
 * The measured result on production, 2026-08-25: 53 players whose Sleeper status
 * read "Injured Reserve" came out as "inactive", while 39 with the identical
 * string came out as "ir". Same input, two different answers, decided by an
 * unrelated flag. Most of the specific branches this function exists to produce
 * never fired at all.
 */
describe("deriveStatus", () => {
  it("reports a named situation even when the roster flag disagrees", () => {
    // The regression. Both of these are on injured reserve and must agree.
    expect(deriveStatus(player({ status: "Injured Reserve", active: false }))).toBe("ir");
    expect(deriveStatus(player({ status: "Injured Reserve", active: true }))).toBe("ir");
  });

  it.each([
    ["Injured Reserve", "ir"],
    ["IR", "ir"],
    ["Practice Squad", "practice_squad"],
    ["Suspended", "suspended"],
    ["Physically Unable to Perform", "pup"],
    ["PUP", "pup"],
    ["Non Football Injury", "nfi"],
    ["NFI", "nfi"],
    ["Retired", "retired"],
  ])("maps %s to %s regardless of the roster flag", (raw, expected) => {
    expect(deriveStatus(player({ status: raw, active: false }))).toBe(expected);
    expect(deriveStatus(player({ status: raw, active: true }))).toBe(expected);
  });

  it("falls back to the roster flag when the string names nothing specific", () => {
    // Eli Manning: Sleeper still reports status "Active" for him and the boolean
    // is the only field that knows he left the league. With no named situation
    // to prefer, the boolean is the better witness.
    expect(deriveStatus(player({ status: "Active", active: false }))).toBe("inactive");
  });

  it("reads a plain active player as active", () => {
    expect(deriveStatus(player({ status: "Active", active: true }))).toBe("active");
    expect(deriveStatus(player({ status: "Active" }))).toBe("active");
  });

  it("reads Sleeper's Inactive as inactive", () => {
    // What Sleeper reports for a player off the active 53, which is what an IR
    // player looks like when the status string is not more specific.
    expect(deriveStatus(player({ status: "Inactive", active: true }))).toBe("inactive");
  });

  it("defaults to active when Sleeper says nothing at all", () => {
    expect(deriveStatus(player({}))).toBe("active");
  });

  it("is case insensitive", () => {
    expect(deriveStatus(player({ status: "INJURED RESERVE" }))).toBe("ir");
    expect(deriveStatus(player({ status: "practice squad" }))).toBe("practice_squad");
  });
});

describe("slugifyPlayer", () => {
  it("produces the slug shape the rest of the site parses a Sleeper id out of", () => {
    expect(slugifyPlayer("Patrick-Mahomes-4046")).toBe("patrick-mahomes-4046");
  });

  it("strips accents and punctuation rather than encoding them", () => {
    expect(slugifyPlayer("Amon-Ra St. Brown-7547")).toBe("amon-ra-st-brown-7547");
    expect(slugifyPlayer("D'Andre Swift-6790")).toBe("dandre-swift-6790");
  });
});

describe("pickPrimaryPosition", () => {
  it("prefers a fantasy position over the raw NFL position", () => {
    expect(
      pickPrimaryPosition(player({ position: "DB", fantasy_positions: ["WR"] })),
    ).toBe("WR");
  });

  it("keeps an unrecognized position verbatim rather than dropping the player", () => {
    expect(pickPrimaryPosition(player({ position: "XYZ" }))).toBe("XYZ");
  });

  it("returns null when there is nothing to go on", () => {
    expect(pickPrimaryPosition(player({}))).toBeNull();
  });
});

describe("pickPrimaryPosition, defenders", () => {
  it("prefers Sleeper's fantasy position over a raw defender label (the Azur Kamara row)", () => {
    // position "DE", fantasy_positions ["LB"]: stored as "DE" before the fix.
    expect(pickPrimaryPosition(player({ position: "DE", fantasy_positions: ["LB"] }))).toBe("LB");
    expect(pickPrimaryPosition(player({ position: "LB", fantasy_positions: ["DB"] }))).toBe("DB");
  });

  it.each([
    ["DE", "DL"],
    ["DT", "DL"],
    ["NT", "DL"],
    ["EDGE", "DL"],
    ["ILB", "LB"],
    ["OLB", "LB"],
    ["MLB", "LB"],
    ["CB", "DB"],
    ["S", "DB"],
    ["FS", "DB"],
    ["SS", "DB"],
  ])("folds a raw %s with no fantasy position to %s", (raw, expected) => {
    expect(pickPrimaryPosition(player({ position: raw }))).toBe(expected);
  });

  it("leaves offensive players and the team defense alone", () => {
    expect(pickPrimaryPosition(player({ position: "TE", fantasy_positions: ["TE", "QB"] }))).toBe("QB");
    expect(pickPrimaryPosition(player({ position: "DEF", fantasy_positions: ["DEF"] }))).toBe("DEF");
    expect(pickPrimaryPosition(player({ position: "OL" }))).toBe("OL");
  });

  it("folds a raw label in fantasy_positions for eligibility too", () => {
    expect(pickEligiblePositions(player({ fantasy_positions: ["DE", "OLB"] }), "DL")).toEqual(["DL", "LB"]);
  });
});

describe("pickEligiblePositions (IDP-111)", () => {
  it("keeps both halves of a dual-eligible defender, primary unchanged", () => {
    const p = player({ position: "DE", fantasy_positions: ["DL", "LB"] });
    expect(pickPrimaryPosition(p)).toBe("DL");
    expect(pickEligiblePositions(p, "DL")).toEqual(["DL", "LB"]);
  });

  it("drops labels no lineup slot takes", () => {
    expect(pickEligiblePositions(player({ fantasy_positions: ["LB", "LS"] }), "LB")).toEqual(["LB"]);
  });

  it("falls back to the primary when Sleeper lists nothing usable", () => {
    expect(pickEligiblePositions(player({ position: "LB" }), "LB")).toEqual(["LB"]);
    expect(pickEligiblePositions(player({ fantasy_positions: ["OL"] }), "OL")).toEqual(["OL"]);
  });

  it("upper-cases and de-duplicates", () => {
    expect(pickEligiblePositions(player({ fantasy_positions: ["db", "DB", "lb"] }), "DB")).toEqual(["DB", "LB"]);
  });
});

describe("a player who has left the league", () => {
  const gone = (id: string, extra: Partial<SleeperPlayer> = {}) =>
    player({ player_id: id, position: "WR", active: false, team: null, status: "Inactive", ...extra });

  /** Stored rows answer the first read; the upserted rows are collected. */
  async function sync(stored: Array<Record<string, unknown>>) {
    const written: Array<Record<string, unknown>> = [];
    const client = {
      from: () => {
        const q: Record<string, unknown> = {
          upsert: (rows: Array<Record<string, unknown>>) => (
            written.push(...rows), Promise.resolve({ error: null })
          ),
          then: (resolve: (v: unknown) => unknown) => resolve({ data: stored, error: null }),
        };
        for (const op of ["select", "order", "range", "in", "overrideTypes"]) q[op] = () => q;
        return q;
      },
    } as never;
    vi.spyOn(console, "log").mockImplementation(() => {});
    const result = await runSleeperPlayersSync(client);
    return { result, written };
  }

  const row = (id: string, extra: Record<string, unknown>) => ({
    sleeper_id: id,
    slug: `a-b-${id}`,
    team: null,
    status: "inactive",
    injury: null,
    ...extra,
  });

  it("clears a stored player's team, status and injury", async () => {
    dump.players = { "1": gone("1", { status: "Injured Reserve", injury_status: "IR" }) };
    const { result, written } = await sync([row("1", { team: "BUF", status: "ir", injury: "IR" })]);
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({ slug: "a-b-1", team: null, status: "inactive" });
    expect(written[0].metadata).toMatchObject({
      sleeper: { injury_status: null, injury_status_as_sent: "IR" },
    });
    expect(result).toMatchObject({ departed: 1, withInjuryDesignation: 0 });
  });

  it("writes nothing for one already cleared, or one never stored", async () => {
    dump.players = { "1": gone("1"), "2": gone("2"), "3": gone("3", { status: "Retired" }) };
    const { result, written } = await sync([row("1", {}), row("3", { status: "retired" })]);
    expect(written).toEqual([]);
    expect(result).toMatchObject({ departed: 0, skippedRetiredNoTeam: 3 });
  });
});
