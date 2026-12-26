/**
 * The shared trade preparation: draft picks outside dynasty (audit 15) and a
 * team defense, whose Sleeper id is its team code.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveSleeperPlayers = vi.hoisted(() => vi.fn());
const loadStartupPickIndex = vi.hoisted(() => vi.fn());
const resolvePickPosition = vi.hoisted(() => vi.fn(() => null));

vi.mock("@/lib/sleeper-player-lookup", () => ({ resolveSleeperPlayers }));
vi.mock("@/lib/league-startup-picks", () => ({
  loadStartupPickIndex,
  collectStartupPickQueries: () => [],
}));
vi.mock("@/lib/league-pick-position", () => ({
  buildPickPositionResolver: async () => ({ resolve: resolvePickPosition }),
}));
vi.mock("@/lib/on-the-clock/board-loader", () => ({ loadRankedBoardCached: vi.fn() }));

import { loadLeagueTradeReads, prepareLeagueTrade, type LeagueTradeInput } from "./league-signal-check";

const format = (allowsPicks: boolean) => ({
  slug: allowsPicks ? "dynasty-ppr-std" : "redraft-ppr-std",
  display: "F",
  configId: "f",
  leagueType: allowsPicks ? "dynasty" : "redraft",
  allowsPicks,
});

async function prepare(trade: LeagueTradeInput, allowsPicks: boolean) {
  const reads = await loadLeagueTradeReads({} as never, {
    trades: [trade],
    format: format(allowsPicks),
    exactSlug: null,
    leagueRowId: "L",
  });
  return prepareLeagueTrade(trade, reads);
}

const trade = (adds: Record<string, number>, draftPicks: unknown[] = []): LeagueTradeInput => ({
  sleeperTransactionId: "t",
  adds,
  draftPicks,
});

const PICK = { season: 2027, round: 1, owner_id: 2, roster_id: 1 };

beforeEach(() => {
  resolveSleeperPlayers.mockReset();
  resolveSleeperPlayers.mockImplementation(async (_db: unknown, ids: string[]) =>
    Object.fromEntries(ids.map((id) => [id, { id: `player-${id}` }])),
  );
  loadStartupPickIndex.mockReset();
  loadStartupPickIndex.mockResolvedValue(null);
});

describe("draft picks outside dynasty", () => {
  it("refuses a player for a pick, which would leave one side empty", async () => {
    expect(await prepare(trade({ "11": 1 }, [PICK]), false)).toEqual({
      ok: false,
      refusal: { reason: "picks_not_valued" },
    });
  });

  it("refuses when both sides hold players and a pick rides along", async () => {
    expect(await prepare(trade({ "11": 1, "12": 2 }, [PICK]), false)).toEqual({
      ok: false,
      refusal: { reason: "picks_not_valued" },
    });
  });

  it("grades players only, and keeps the pick in dynasty", async () => {
    expect((await prepare(trade({ "11": 1, "12": 2 }), false)).ok).toBe(true);
    const dynasty = await prepare(trade({ "11": 1 }, [PICK]), true);
    expect(dynasty.ok && dynasty.trade.input.sides.b).toEqual([
      { kind: "pick", season: 2027, round: 1 },
    ]);
  });
});

describe("a team defense", () => {
  it("is looked up by its team code and graded", async () => {
    const result = await prepare(trade({ ATL: 1, "12": 2 }), false);
    expect(resolveSleeperPlayers).toHaveBeenCalledWith({}, ["12", "ATL"], { throwOnError: true });
    expect(result.ok && result.trade.input.sides.a).toEqual([
      { kind: "player", playerId: "player-ATL" },
    ]);
  });

  it("leaves a code that is no team unmatched", async () => {
    expect(await prepare(trade({ ZZZ: 1, "12": 2 }), false)).toEqual({
      ok: false,
      refusal: { reason: "unmatched_player", unmatchedCount: 1 },
    });
  });
});

describe("a startup pick", () => {
  it("that cannot be resolved refuses the whole trade", async () => {
    loadStartupPickIndex.mockResolvedValue({
      resolve: () => ({ substitution: { kind: "unresolved", reason: "not-captured" } }),
      timingFor: () => "unknown",
    });
    expect(await prepare(trade({ "11": 1 }, [PICK]), true)).toEqual({
      ok: false,
      refusal: { reason: "startup_unresolved" },
    });
  });
});

describe("a pick with no roster_id", () => {
  it("is placed from the previous owner", async () => {
    await prepare(
      trade({ "11": 1 }, [{ season: 2027, round: 1, owner_id: 2, previous_owner_id: 1 }]),
      true,
    );
    expect(resolvePickPosition).toHaveBeenLastCalledWith(1, 2027);
  });
});

describe("a drafted player traded with the pick that took him", () => {
  it("is counted once", async () => {
    loadStartupPickIndex.mockResolvedValue({
      resolve: () => ({
        substitution: { kind: "player", playerId: "player-11", simulated: false },
        label: "1.01",
      }),
      timingFor: () => "unknown",
    });
    const result = await prepare(trade({ "11": 2, "12": 1 }, [PICK]), true);
    expect(result.ok && result.trade.input.sides.b).toEqual([
      { kind: "player", playerId: "player-11" },
    ]);
  });
});
