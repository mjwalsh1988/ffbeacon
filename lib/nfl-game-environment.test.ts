/**
 * Coverage for lib/nfl-game-environment.ts.
 *
 * The two things worth holding: the AWAY side's spread is the negation of the
 * stored home spread (a sign error here shows a favorite as an underdog on
 * every road team in the league), and a team with no published line is
 * UNRANKED rather than ranked last.
 */

import { describe, it, expect, vi } from "vitest";
import {
  loadGameEnvironment,
  buildEnvironmentMap,
  describeEnvironment,
  describeSpread,
  environmentTier,
  linesAreStale,
  STALE_LINE_MS,
  weekAverageImpliedTotal,
  type OddsRow,
} from "./nfl-game-environment";

function row(overrides: Partial<OddsRow> = {}): OddsRow {
  return {
    home_team: "KC",
    away_team: "BUF",
    game_total: 48,
    home_spread: -3,
    home_implied_total: 25.5,
    away_implied_total: 22.5,
    kickoff_at: "2026-09-13T17:00:00.000Z",
    provider: "ESPN BET",
    ...overrides,
  };
}

describe("buildEnvironmentMap", () => {
  it("produces one entry per team from one row", () => {
    const map = buildEnvironmentMap([row()]);
    expect(map.size).toBe(2);
    expect(map.get("KC")?.opponent).toBe("BUF");
    expect(map.get("BUF")?.opponent).toBe("KC");
  });

  it("marks the home side home and the away side away", () => {
    const map = buildEnvironmentMap([row()]);
    expect(map.get("KC")?.isHome).toBe(true);
    expect(map.get("BUF")?.isHome).toBe(false);
  });

  it("negates the spread for the away side", () => {
    const map = buildEnvironmentMap([row({ home_spread: -3.5 })]);
    expect(map.get("KC")?.spread).toBe(-3.5);
    expect(map.get("BUF")?.spread).toBe(3.5);
  });

  it("keeps a null spread null on both sides rather than turning it into zero", () => {
    const map = buildEnvironmentMap([row({ home_spread: null })]);
    expect(map.get("KC")?.spread).toBeNull();
    expect(map.get("BUF")?.spread).toBeNull();
  });

  it("carries each side's own implied total", () => {
    const map = buildEnvironmentMap([row()]);
    expect(map.get("KC")?.impliedTotal).toBe(25.5);
    expect(map.get("BUF")?.impliedTotal).toBe(22.5);
  });

  it("uppercases and trims the stored codes", () => {
    const map = buildEnvironmentMap([row({ home_team: " kc ", away_team: "buf" })]);
    expect(map.has("KC")).toBe(true);
    expect(map.has("BUF")).toBe(true);
  });

  it("ranks by implied total, 1 being the highest", () => {
    const map = buildEnvironmentMap([
      row({ home_team: "KC", away_team: "BUF", home_implied_total: 25.5, away_implied_total: 22.5 }),
      row({ home_team: "SF", away_team: "SEA", home_implied_total: 28, away_implied_total: 17 }),
    ]);
    expect(map.get("SF")?.impliedRank).toBe(1);
    expect(map.get("KC")?.impliedRank).toBe(2);
    expect(map.get("BUF")?.impliedRank).toBe(3);
    expect(map.get("SEA")?.impliedRank).toBe(4);
    expect(map.get("SF")?.rankedTeams).toBe(4);
  });

  it("leaves a team with no implied total unranked rather than last", () => {
    const map = buildEnvironmentMap([
      row({ home_team: "KC", away_team: "BUF", home_implied_total: 25.5, away_implied_total: 22.5 }),
      row({
        home_team: "SF",
        away_team: "SEA",
        game_total: null,
        home_spread: null,
        home_implied_total: null,
        away_implied_total: null,
      }),
    ]);
    expect(map.get("SF")?.impliedRank).toBeNull();
    expect(map.get("SEA")?.impliedRank).toBeNull();
    // And the ranked count reports only the two that could be ranked.
    expect(map.get("KC")?.rankedTeams).toBe(2);
  });

  it("skips a row missing a team code instead of creating a blank entry", () => {
    const map = buildEnvironmentMap([row({ home_team: "", away_team: "BUF" })]);
    expect(map.size).toBe(0);
  });

  it("keeps the first row when a team somehow appears twice", () => {
    const map = buildEnvironmentMap([
      row({ home_team: "KC", away_team: "BUF", home_implied_total: 25.5 }),
      row({ home_team: "KC", away_team: "DEN", home_implied_total: 19 }),
    ]);
    expect(map.get("KC")?.opponent).toBe("BUF");
    expect(map.get("KC")?.impliedTotal).toBe(25.5);
  });
});

describe("weekAverageImpliedTotal", () => {
  it("averages only the teams that have a total", () => {
    const map = buildEnvironmentMap([
      row({ home_team: "KC", away_team: "BUF", home_implied_total: 26, away_implied_total: 22 }),
      row({
        home_team: "SF",
        away_team: "SEA",
        home_implied_total: null,
        away_implied_total: null,
      }),
    ]);
    expect(weekAverageImpliedTotal(map)).toBe(24);
  });

  it("returns null when nothing is published", () => {
    expect(weekAverageImpliedTotal(new Map())).toBeNull();
  });
});

describe("environmentTier", () => {
  it("reads high, neutral and low against the week's own average", () => {
    expect(environmentTier(27, 23)).toBe("high");
    expect(environmentTier(23, 23)).toBe("neutral");
    expect(environmentTier(19, 23)).toBe("low");
  });

  it("does not promote a difference inside the margin", () => {
    expect(environmentTier(25, 23)).toBe("neutral");
    expect(environmentTier(21, 23)).toBe("neutral");
  });

  it("has no opinion without a total or without an average", () => {
    expect(environmentTier(null, 23)).toBeNull();
    expect(environmentTier(25, null)).toBeNull();
  });
});

describe("describeSpread", () => {
  it("names the favorite, the underdog and the pick em", () => {
    expect(describeSpread(-3.5)).toBe("Favored by 3.5");
    expect(describeSpread(3.5)).toBe("Underdog by 3.5");
    expect(describeSpread(0)).toBe("Even game");
  });

  it("says nothing without a spread", () => {
    expect(describeSpread(null)).toBeNull();
  });
});

describe("describeEnvironment", () => {
  it("says the number and then what it means", () => {
    const map = buildEnvironmentMap([row()]);
    const text = describeEnvironment(map.get("KC") ?? null, 23);
    expect(text).toContain("25.5");
    expect(text).toContain("at home against BUF");
    expect(text).toContain("higher totals");
  });

  it("says the line is missing rather than inventing one", () => {
    const map = buildEnvironmentMap([
      row({ home_implied_total: null, away_implied_total: null, game_total: null }),
    ]);
    expect(describeEnvironment(map.get("BUF") ?? null, null)).toContain("No scoring line published");
  });

  it("does not say there is no game when it has no record of one", () => {
    expect(describeEnvironment(null, 23)).toBe("Expected score not available.");
  });
});

/**
 * A line is only as good as its age. The odds sync failed silently for two
 * weeks in September 2026 and every page kept quoting September 1 lines as if
 * they were current. The number is still shown, but it is said to be old.
 */
describe("linesAreStale", () => {
  const now = Date.parse("2026-09-15T12:00:00.000Z");

  it("is stale past the threshold and fresh inside it", () => {
    const fresh = buildEnvironmentMap([row({ fetched_at: "2026-09-14T13:15:00.000Z" })]).get("KC")!;
    const old = buildEnvironmentMap([row({ fetched_at: "2026-09-01T22:35:00.000Z" })]).get("KC")!;
    expect(linesAreStale(fresh, now)).toBe(false);
    expect(linesAreStale(old, now)).toBe(true);
    expect(now - Date.parse(old.linesAsOf!)).toBeGreaterThan(STALE_LINE_MS);
  });

  it("is never stale without a timestamp, so an older caller's rows are not flagged", () => {
    const env = buildEnvironmentMap([row()]).get("KC")!;
    expect(env.linesAsOf).toBeNull();
    expect(linesAreStale(env, now)).toBe(false);
    expect(linesAreStale(null, now)).toBe(false);
  });

  it("says the age in the description when the line is old, and nothing when it is not", () => {
    const old = buildEnvironmentMap([row({ fetched_at: "2026-09-01T22:35:00.000Z" })]).get("KC")!;
    expect(describeEnvironment(old, 23, now)).toContain("13 days old");
    const fresh = buildEnvironmentMap([row({ fetched_at: "2026-09-14T13:15:00.000Z" })]).get("KC")!;
    expect(describeEnvironment(fresh, 23, now)).not.toContain("days old");
  });
});

describe("loadGameEnvironment", () => {
  const client = (data: unknown, error: unknown) => {
    const chain: Record<string, unknown> = {
      then: (resolve: (value: unknown) => unknown) => resolve({ data, error }),
    };
    for (const method of ["from", "select", "eq"]) chain[method] = () => chain;
    return chain as never;
  };

  it("keeps a failed read apart from a week with no games", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    expect((await loadGameEnvironment(client(null, { message: "down" }), 2026, 16)).failed).toBe(true);
    expect((await loadGameEnvironment(client([], null), 2026, 16)).failed).toBeUndefined();
  });
});
