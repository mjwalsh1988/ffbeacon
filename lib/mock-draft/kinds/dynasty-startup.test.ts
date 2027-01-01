import { describe, expect, it } from "vitest";
import { buildRookiePickEntries } from "../rookie-picks";
import {
  playerEntryId,
  poolEntryKey,
  type FormatRow,
  type PlayerEntry,
  type PoolInput,
} from "../types";
import { dynastyDefaultLineup } from "./dynasty-startup";
import { getKind } from "./index";

function row(slug: string, extra: Partial<FormatRow> = {}): FormatRow {
  return {
    slug,
    displayName: slug,
    leagueType: "dynasty",
    scoringType: "ppr",
    isActive: true,
    isSuperflex: slug.includes("sflex"),
    tePremiumBonus: slug.includes("tep") ? 0.5 : 0,
    displayOrder: null,
    ...extra,
  };
}

function player(id: string, position: PlayerEntry["position"], overallRank: number): PlayerEntry {
  return {
    kind: "player",
    entryId: playerEntryId(id),
    playerId: id,
    sleeperId: null,
    name: id,
    sortName: id,
    position,
    nflTeam: null,
    ageDecimal: null,
    isRookie: false,
    value: null,
    overallRank,
    positionRank: 1,
    tier: 1,
    adp: null,
    production: null,
    stats: null,
    injury: null,
  };
}

const now = new Date("2026-12-30T12:00:00Z");

const input: PoolInput = {
  formatSlug: "dynasty-ppr-sflex",
  teams: 12,
  lineup: dynastyDefaultLineup({ isSuperflex: true }),
  rookiePicks: true,
  rookieRounds: 4,
  rookieClassYear: 2027,
  projectionSource: "sleeper",
};

describe("registry", () => {
  it("knows the dynasty startup kind, and answers null for a slug it does not have", () => {
    expect(getKind("dynasty-startup")?.slug).toBe("dynasty-startup");
    expect(getKind("redraft")).toBeNull();
    expect(getKind("toString")).toBeNull();
  });
});

describe("dynasty startup kind", () => {
  const kind = getKind("dynasty-startup")!;

  it("offers active, supported dynasty formats without best ball", async () => {
    const formats = await kind.formats({
      loadFormatRows: async () => [
        row("dynasty-ppr-tep", { displayOrder: 2 }),
        row("dynasty-ppr-sflex", { displayOrder: 1 }),
        row("bestball-dynasty-ppr-sflex"),
        row("redraft-ppr-std", { leagueType: "redraft" }),
        row("dynasty-half-std"),
        row("dynasty-ppr-std", { isActive: false }),
      ],
      loadSupportedFormatSlugs: async () => [
        "dynasty-ppr-tep",
        "dynasty-ppr-sflex",
        "bestball-dynasty-ppr-sflex",
        "redraft-ppr-std",
        "dynasty-ppr-std",
      ],
    });
    expect(formats.map((f) => [f.slug, f.isSuperflex, f.isTePremium, f.tePremiumBonus])).toEqual([
      ["dynasty-ppr-sflex", true, false, 0],
      ["dynasty-ppr-tep", false, true, 0.5],
    ]);
  });

  it("adds a superflex spot by the format's flag, not its slug", async () => {
    const [format] = await kind.formats({
      loadFormatRows: async () => [row("dynasty-ppr-2qb", { isSuperflex: true })],
      loadSupportedFormatSlugs: async () => null,
    });
    expect(kind.defaultLineup(format).SUPER_FLEX).toBe(1);
    expect(kind.defaultLineup({ ...format, isSuperflex: false }).SUPER_FLEX).toBe(0);
  });

  it("orders players by rank, drops unused kickers and adds rookie picks", async () => {
    const { entries, ...details } = await kind.buildPool(
      input,
      {
        loadPlayers: async () => ({
          players: [player("b", "WR", 2), player("k", "K", 1), player("a", "QB", 1)],
          adpAsOf: "2026-12-29",
        }),
        loadRookiePicks: async () => buildRookiePickEntries(2027, 12, 4, () => null),
      },
      now,
    );
    expect(details).toEqual({
      formatSlug: "dynasty-ppr-sflex",
      projectionSource: "sleeper",
      adpAsOf: "2026-12-29",
      capturedAt: "2026-12-30T12:00:00.000Z",
    });
    // Two players, then 48 rookie picks.
    expect(entries).toHaveLength(50);
    expect(entries.slice(0, 3).map(poolEntryKey)).toEqual(["p:a", "p:b", "r:2027:1:1"]);
  });

  it("does not load rookie picks when they are off", async () => {
    const pool = await kind.buildPool(
      { ...input, rookiePicks: false },
      {
        loadPlayers: async () => ({ players: [player("a", "QB", 1)], adpAsOf: null }),
        loadRookiePicks: async () => {
          throw new Error("should not be called");
        },
      },
      now,
    );
    expect(pool.entries).toHaveLength(1);
    expect(pool.adpAsOf).toBeNull();
  });
});
