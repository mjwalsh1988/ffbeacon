import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  depthRoomFor,
  groupAuctions,
  loadGameLogs,
  loadLeagueMoney,
  loadEliteValue,
  loadLeagueValueContext,
  loadPlayerValues,
  loadSeasonAverages,
  type AuctionTransactionRow,
} from "./league-load";
import { loadAliveRosterIds, loadSeasonPoints } from "./league-chopped";

const { resolveMock } = vi.hoisted(() => ({ resolveMock: vi.fn() }));

vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: resolveMock,
}));

function resolved(coverage: "exact" | "fallback", formatConfigId: string) {
  return {
    formatSlug: "fmt-slug",
    formatDisplay: "Format Name",
    formatConfigId,
    sourceSlug: "src",
    sourceDisplay: "Source Name",
    coverage,
    fallback: null,
  };
}

beforeEach(() => {
  resolveMock.mockReset();
  resolveMock.mockResolvedValue(resolved("exact", "fmt"));
});

function waiverRow(
  over: Partial<AuctionTransactionRow> & { player?: string; roster?: number; bid?: number },
): AuctionTransactionRow {
  const { player = "4034", roster = 1, bid = 10, ...rest } = over;
  return {
    season: 2025,
    week: 3,
    type: "waiver",
    status: "complete",
    adds: { [player]: roster },
    roster_ids: [roster],
    metadata: { settings: { waiver_bid: bid } },
    ...rest,
  };
}

function lostRow(player: string, roster: number, bid: number): AuctionTransactionRow {
  return {
    season: 2025,
    week: 3,
    type: "waiver",
    status: "failed",
    adds: { [player]: roster },
    roster_ids: [roster],
    metadata: {
      settings: { waiver_bid: bid },
      metadata: { notes: "This player was claimed by another owner." },
    },
  };
}

describe("groupAuctions", () => {
  it("puts the winner and every losing bid in one auction, high to low", () => {
    const out = groupAuctions([
      waiverRow({ player: "4034", roster: 1, bid: 42 }),
      lostRow("4034", 2, 21),
      lostRow("4034", 3, 9),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].playerSleeperId).toBe("4034");
    expect(out[0].bids.map((b) => b.amount)).toEqual([42, 21, 9]);
    expect(out[0].bids.filter((b) => b.won)).toHaveLength(1);
    expect(out[0].bids[0].rosterId).toBe(1);
  });

  it("keeps a zero-dollar win, because a zero bid is a real bid", () => {
    const out = groupAuctions([waiverRow({ bid: 0 })]);
    expect(out).toHaveLength(1);
    expect(out[0].bids[0].amount).toBe(0);
  });

  it("drops failures that were never in the auction", () => {
    const rosterFull: AuctionTransactionRow = {
      ...lostRow("4034", 2, 30),
      metadata: {
        settings: { waiver_bid: 30 },
        metadata: { notes: "Unfortunately, your roster will have too many players." },
      },
    };
    const out = groupAuctions([waiverRow({ player: "4034", roster: 1, bid: 5 }), rosterFull]);
    expect(out[0].bids).toHaveLength(1);
  });

  it("ignores a group with no winner", () => {
    expect(groupAuctions([lostRow("4034", 2, 30), lostRow("4034", 3, 10)])).toEqual([]);
  });

  it("ignores a group with two winners, rather than guessing which one priced it", () => {
    const out = groupAuctions([
      waiverRow({ player: "4034", roster: 1, bid: 12 }),
      waiverRow({ player: "4034", roster: 2, bid: 8 }),
    ]);
    expect(out).toEqual([]);
  });

  it("skips transactions that add more than one player", () => {
    const multi: AuctionTransactionRow = {
      ...waiverRow({}),
      adds: { "4034": 1, "5000": 1 },
    };
    expect(groupAuctions([multi])).toEqual([]);
  });

  it("separates the same player in different weeks and seasons", () => {
    const out = groupAuctions([
      waiverRow({ week: 3, bid: 10 }),
      waiverRow({ week: 4, bid: 20 }),
      waiverRow({ season: 2024, week: 3, bid: 30 }),
    ]);
    expect(out).toHaveLength(3);
    expect(out.map((a) => a.season)).toEqual([2024, 2025, 2025]);
  });

  it("ignores non-waiver transactions", () => {
    expect(groupAuctions([{ ...waiverRow({}), type: "free_agent" }])).toEqual([]);
  });
});

type LeagueRow = {
  format_config_id: string | null;
  metadata: unknown;
  format_configs: { league_type?: string | null } | null;
};

function clientReturning(row: LeagueRow | null) {
  return {
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                maybeSingle: async () => ({ data: row }),
              };
            },
          };
        },
      };
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function leagueRow(sleeperType: number | null, leagueType: string | null = null): LeagueRow {
  return {
    format_config_id: "fmt",
    metadata: sleeperType === null ? {} : { settings: { type: sleeperType } },
    format_configs: leagueType ? { league_type: leagueType } : null,
  };
}

describe("loadLeagueValueContext keeper detection", () => {
  it("reads redraft as not keeper", async () => {
    const out = await loadLeagueValueContext(clientReturning(leagueRow(0)), "l1");
    expect(out.isKeeperLeague).toBe(false);
  });

  it("reads keeper and dynasty as keeper", async () => {
    expect((await loadLeagueValueContext(clientReturning(leagueRow(1)), "l1")).isKeeperLeague).toBe(
      true,
    );
    expect((await loadLeagueValueContext(clientReturning(leagueRow(2)), "l1")).isKeeperLeague).toBe(
      true,
    );
  });

  it("reads chopped as NOT keeper: nobody keeps anybody in a one-season elimination league", async () => {
    const out = await loadLeagueValueContext(clientReturning(leagueRow(3)), "l1");
    expect(out.isKeeperLeague).toBe(false);
  });

  it("lets a derived dynasty format win over a missing Sleeper type", async () => {
    const out = await loadLeagueValueContext(clientReturning(leagueRow(null, "dynasty")), "l1");
    expect(out.isKeeperLeague).toBe(true);
  });

  it("returns no format when the league is missing", async () => {
    const out = await loadLeagueValueContext(clientReturning(null), "l1");
    expect(out).toEqual({
      formatConfigId: null,
      isKeeperLeague: false,
      valueSourceSlug: null,
      formatDisplay: null,
      sourceDisplay: null,
      closestMatch: false,
    });
  });
});

describe("loadLeagueValueContext format resolution", () => {
  it("returns the resolved format, not the stored column, when they differ", async () => {
    resolveMock.mockResolvedValueOnce(resolved("exact", "resolved-fmt"));
    const out = await loadLeagueValueContext(clientReturning(leagueRow(2)), "l1");
    expect(out.formatConfigId).toBe("resolved-fmt");
    expect(out.valueSourceSlug).toBe("src");
    expect(out.closestMatch).toBe(false);
  });

  it("passes the reader's source through to the resolver", async () => {
    await loadLeagueValueContext(clientReturning(leagueRow(2)), "l1", "readers-source");
    expect(resolveMock.mock.calls[0]?.[2]).toBe("readers-source");
    resolveMock.mockClear();
    await loadLeagueValueContext(clientReturning(leagueRow(2)), "l1");
    expect(resolveMock.mock.calls[0]?.[2]).toBeNull();
  });

  it("gives no format and no closest match when the resolver finds no board", async () => {
    resolveMock.mockResolvedValueOnce({
      formatSlug: null,
      formatConfigId: null,
      sourceSlug: "src",
      sourceDisplay: "Source",
      coverage: "none",
    });
    const out = await loadLeagueValueContext(clientReturning(leagueRow(2)), "l1");
    expect(out.formatConfigId).toBeNull();
    expect(out.valueSourceSlug).toBeNull();
    expect(out.closestMatch).toBe(false);
  });

  it("keeperOnly returns the keeper flag without calling the resolver", async () => {
    resolveMock.mockClear();
    const out = await loadLeagueValueContext(clientReturning(leagueRow(2)), "l1", undefined, {
      keeperOnly: true,
    });
    expect(resolveMock).not.toHaveBeenCalled();
    expect(out).toEqual({
      formatConfigId: null,
      isKeeperLeague: true,
      valueSourceSlug: null,
      formatDisplay: null,
      sourceDisplay: null,
      closestMatch: false,
    });
  });

  it("marks a closest-match board and carries the display names", async () => {
    resolveMock.mockResolvedValueOnce(resolved("fallback", "near-fmt"));
    const out = await loadLeagueValueContext(clientReturning(leagueRow(2)), "l1");
    expect(out.closestMatch).toBe(true);
    expect(out.formatDisplay).toBe("Format Name");
    expect(out.sourceDisplay).toBe("Source Name");
    expect(out.formatConfigId).toBe("near-fmt");
  });
});

describe("depthRoomFor (a defender's depth is counted within his sub-position)", () => {
  const depth = [
    { playerId: "a", name: "A", depthOrder: 1, injuryStatus: "Out", subPosition: "LILB" },
    { playerId: "b", name: "B", depthOrder: 1, injuryStatus: null, subPosition: "RILB" },
    { playerId: "c", name: "C", depthOrder: 2, injuryStatus: null, subPosition: "RILB" },
    { playerId: "d", name: "D", depthOrder: 2, injuryStatus: null, subPosition: null },
  ];

  it("keeps the whole position for an offensive player", () => {
    expect(depthRoomFor(depth, "c", false)).toHaveLength(4);
  });

  it("keeps only the defender's own spot, so the other side's starter is not 'ahead' of him", () => {
    expect(depthRoomFor(depth, "c", true).map((d) => d.playerId)).toEqual(["b", "c"]);
  });

  it("gives a defender with no recorded spot no room rather than a wrong one", () => {
    expect(depthRoomFor(depth, "d", true)).toEqual([]);
  });
});

describe("loadGameLogs for a defender", () => {
  function fakeClient(rows: Array<Record<string, unknown>>) {
    const chain = {
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      limit: async () => ({ data: rows, error: null }),
    };
    return { from: () => chain } as unknown as Parameters<typeof loadGameLogs>[0];
  }

  const row = {
    season: 2026,
    week: 2,
    gp: 1,
    snap_pct: null,
    off_snp: null,
    tm_off_snp: null,
    rec_tgt: null,
    rush_att: null,
    def_snap_pct: 0.92,
    def_snp: 60,
    tm_def_snp: 65,
  };

  it("reads his defensive snap share and no touches", async () => {
    const [log] = await loadGameLogs(fakeClient([row]), "p", 2026, 8, { defender: true });
    expect(log).toMatchObject({ snapPct: 0.92, teamSnaps: 65, touches: null });
  });

  it("caps a share stored a little over 1 instead of reading it as a percentage", async () => {
    const [log] = await loadGameLogs(fakeClient([{ ...row, def_snap_pct: 1.05 }]), "p", 2026, 8, {
      defender: true,
    });
    expect(log.snapPct).toBe(1);
  });

  it("reads the offensive share, as before, when he is not a defender", async () => {
    const [log] = await loadGameLogs(fakeClient([row]), "p", 2026);
    expect(log.snapPct).toBeNull();
  });
});

describe("a failed read behind a league bid", () => {
  /** Every query on this client answers with an error. */
  const broken = () => {
    const chain: Record<string, unknown> = {};
    for (const name of ["select", "eq"]) chain[name] = () => chain;
    const failed = { data: null, error: { message: "down" } };
    chain.maybeSingle = async () => failed;
    chain.then = (done: (value: unknown) => unknown) => Promise.resolve(failed).then(done);
    return { from: () => chain } as never;
  };

  it.each([
    ["money", () => loadLeagueMoney(broken(), "l1")],
    ["value context", () => loadLeagueValueContext(broken(), "l1", undefined, { keeperOnly: true })],
    ["alive rosters", () => loadAliveRosterIds(broken(), "l1")],
    ["season points", () => loadSeasonPoints(broken(), "l1")],
  ])("throws for %s instead of answering empty", async (_name, read) => {
    await expect(read()).rejects.toThrow("down");
  });
});

describe("loadSeasonAverages", () => {
  const client = (data: unknown, error: { message: string } | null = null) => {
    const chain: Record<string, unknown> = {};
    for (const name of ["select", "eq", "in", "order"]) chain[name] = () => chain;
    chain.range = async () => ({ data, error });
    return { from: () => chain } as never;
  };
  const stat = (player_id: string, gp: number, stats: Record<string, number>) => ({
    player_id,
    gp,
    stats,
  });
  const scoring = { rec_yd: 0.1, rec_td: 6, idp_tkl_solo: 2 };

  it("averages games played, scoring a defender from his stat line", async () => {
    const out = await loadSeasonAverages(
      client([
        stat("wr", 1, { rec_yd: 100 }),
        stat("wr", 1, { rec_yd: 50 }),
        stat("wr", 0, {}),
        stat("lb", 1, { idp_tkl_solo: 6, pts_ppr: 99 }),
      ]),
      [
        { playerId: "wr", position: "WR" },
        { playerId: "lb", position: "LB" },
        { playerId: "none", position: "RB" },
      ],
      2026,
      scoring,
    );
    expect([...out]).toEqual([["wr", 7.5], ["lb", 12]]);
  });

  it("throws on a failed read", async () => {
    await expect(
      loadSeasonAverages(client(null, { message: "down" }), [{ playerId: "wr", position: "WR" }], 2026, scoring),
    ).rejects.toThrow("down");
  });
});

describe("a failed value read", () => {
  /** Every query on `failing` errors; the others come back empty. */
  function client(failing: string) {
    const from = (table: string) => {
      const answer =
        table === failing ? { data: null, error: { message: "down" } } : { data: [], error: null };
      const query: Record<string, unknown> = {
        then: (resolve: (value: unknown) => unknown) => resolve(answer),
      };
      for (const step of ["select", "eq", "in", "order", "range"]) query[step] = () => query;
      return query;
    };
    return { from } as never;
  }

  it.each(["source_registry", "player_value_trends"])("throws when %s fails", async (table) => {
    await expect(loadPlayerValues(client(table), "f", ["p"])).rejects.toThrow("values read failed");
  });

  it("throws instead of answering with no elite value", async () => {
    await expect(loadEliteValue(client("player_value_trends"), "f", 12)).rejects.toThrow(
      "elite value read failed",
    );
  });
});
