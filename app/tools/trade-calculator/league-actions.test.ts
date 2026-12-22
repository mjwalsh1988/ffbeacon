/** Order, ownership and message strings of runLeagueSignalCheck. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const log: string[] = [];
let refused: string | null = null;
let league: unknown = null;
let loadFails = false;
const analyzed = vi.fn();
let actorKey = "ip:hash";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/rate-limit-actor", () => ({ resolveRateLimitActorKey: async () => actorKey }));

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/trade-builder/load-calculator-league", () => ({
  loadCalculatorLeague: async (id: string) => {
    log.push(`load ${id}`);
    if (loadFails) throw new Error("timed out");
    return league;
  },
}));
vi.mock("@/lib/rate-limit-claim", () => ({
  claimRateLimitSlot: async ({ bucket, max, windowSeconds, sharedKey }: Record<string, unknown>) => {
    log.push(`claim ${bucket} ${max}/${windowSeconds}${sharedKey ? ` ${sharedKey}` : ""}`);
    return bucket !== refused;
  },
}));
vi.mock("@/lib/trade-builder/analyze-league-trade", () => ({
  analyzeLeagueTrade: async (...args: unknown[]) => {
    log.push("analyze");
    return analyzed(...args);
  },
}));

import { runLeagueSignalCheck, type LeagueSignalCheckInput } from "./league-actions";

const id = (n: number) => `${n}${n}${n}${n}${n}${n}${n}${n}-1111-4111-8111-aaaaaaaaaaaa`;
const player = (n: number) => ({ kind: "player" as const, playerId: id(n) });
const held = (n: number) => ({ playerId: id(n), sleeperId: `s${n}`, name: `P${n}`, value: 100 });
const pick = (originalRosterId: number) => ({
  kind: "pick" as const,
  season: 2027,
  round: 1,
  originalRosterId,
});

const TRADE: LeagueSignalCheckInput = {
  sleeperLeagueId: "900",
  myRosterId: 1,
  theirRosterId: 2,
  outgoing: [player(1), pick(3)],
  incoming: [player(2)],
};
const STALE = {
  ok: false,
  error: "That trade no longer matches the league's rosters. Reload the page and rebuild it.",
};
const UNREADABLE = {
  ok: false,
  error: "That trade could not be read. Please rebuild it and try again.",
};
const ENTRY = "claim signal-check-league-entry 60/60";
const CLAIM = "claim signal-check-run 30/60";
const LEAGUE = "claim signal-check-league-load 120/60 league:900";

beforeEach(() => {
  log.length = 0;
  refused = null;
  loadFails = false;
  actorKey = "ip:hash";
  analyzed.mockReset();
  analyzed.mockResolvedValue({
    ok: true,
    view: { sides: [{ side: "a", teamLabel: null }, { side: "b", teamLabel: null }] },
    shareId: null,
    shareUrl: null,
  });
  league = {
    format: { slug: "dynasty-ppr-sflex" },
    teams: [
      {
        rosterId: 1,
        teamName: "Alphas",
        players: [held(1)],
        picks: [
          { ...pick(1), pickPosition: "early", positionEstimated: true },
          { ...pick(3), pickPosition: "late", positionEstimated: false },
        ],
      },
      { rosterId: 2, teamName: "Betas", players: [held(2)], picks: [] },
      { rosterId: 3, teamName: "Gammas", players: [held(4)], picks: [] },
    ],
  };
});

describe("runLeagueSignalCheck", () => {
  it("claims entry and league, loads, claims the run, then analyzes the stored trade in the league's format", async () => {
    const result = await runLeagueSignalCheck(TRADE);
    expect(log).toEqual([ENTRY, LEAGUE, "load 900", CLAIM, "analyze"]);
    expect(analyzed).toHaveBeenCalledWith({
      formatSlug: "dynasty-ppr-sflex",
      sides: {
        a: [{ kind: "player", playerId: id(2) }],
        b: [
          { kind: "player", playerId: id(1) },
          { kind: "pick", season: 2027, round: 1, pickPosition: "late", slotEstimated: false },
        ],
      },
    });
    expect(result).toEqual({
      ok: true,
      view: { sides: [{ side: "a", teamLabel: null }, { side: "b", teamLabel: null }] },
      shareId: null,
      shareUrl: null,
      assetMeta: {
        a: [{ kind: "player", sleeperId: "s2", round: null }],
        b: [
          { kind: "player", sleeperId: "s1", round: null },
          { kind: "pick", sleeperId: null, round: 1 },
        ],
      },
      teamNames: { a: "Alphas", b: "Betas" },
    });
  });

  // Signal Check reads a side as what it receives. Flipped, the verdict names the wrong winner.
  it("puts what I receive on side A under my name, and what I send on side B", async () => {
    const stud = { playerId: id(5), sleeperId: "s5", name: "Stud", value: 9000 };
    const scraps = [6, 7].map(held);
    league = {
      format: { slug: "x" },
      teams: [
        { rosterId: 1, teamName: "Mine", players: scraps, picks: [] },
        { rosterId: 2, teamName: "Theirs", players: [stud], picks: [] },
      ],
    };
    const result = await runLeagueSignalCheck({
      ...TRADE,
      outgoing: [player(6), player(7)],
      incoming: [player(5)],
    });
    const { sides } = analyzed.mock.calls[0][0];
    expect(sides.a).toEqual([{ kind: "player", playerId: id(5) }]);
    expect(sides.b).toEqual([
      { kind: "player", playerId: id(6) },
      { kind: "player", playerId: id(7) },
    ]);
    expect(result).toMatchObject({ teamNames: { a: "Mine", b: "Theirs" } });
  });

  it("ignores a pick slot in the request", async () => {
    await runLeagueSignalCheck({ ...TRADE, outgoing: [{ ...pick(3), pickPosition: "early" }] });
    expect(analyzed.mock.calls[0][0].sides.b[0]).toMatchObject({ pickPosition: "late" });
  });

  it.each([
    ["a format of its own", { formatSlug: "redraft-ppr" }],
    ["a value on an asset", { incoming: [{ ...player(2), value: 1 }] }],
    ["the same roster twice", { theirRosterId: 1 }],
    ["an empty side to send", { outgoing: [] }],
    ["an empty side to receive", { incoming: [] }],
    ["seven assets on a side", { incoming: Array.from({ length: 7 }, () => player(2)) }],
    ["a pick with no original owner", { outgoing: [{ kind: "pick", season: 2027, round: 1 }] }],
    ["a league id that is not a number", { sleeperLeagueId: "9,0" }],
  ])("reads and claims nothing for %s", async (_name, change) => {
    const raw = { ...TRADE, ...change } as LeagueSignalCheckInput;
    expect(await runLeagueSignalCheck(raw)).toEqual(UNREADABLE);
    expect(log).toEqual([]);
  });

  it("takes six assets on a side", async () => {
    const six = [1, 2, 3, 4, 5, 6];
    league = {
      format: { slug: "x" },
      teams: [
        { rosterId: 1, teamName: "A", players: six.map(held), picks: [] },
        { rosterId: 2, teamName: "B", players: [held(7)], picks: [] },
      ],
    };
    const trade = { ...TRADE, outgoing: six.map(player), incoming: [player(7)] };
    expect((await runLeagueSignalCheck(trade)).ok).toBe(true);
  });

  it.each([
    ["a player from a third roster", { incoming: [player(4)] }],
    ["my own player on their side", { incoming: [player(1)] }],
    ["a pick I do not hold", { outgoing: [pick(2)] }],
    ["their side offering my pick", { incoming: [pick(1)] }],
    ["one player twice", { incoming: [player(2), player(2)] }],
    ["one pick twice", { outgoing: [pick(3), pick(3)] }],
    ["a roster that is not in the league", { theirRosterId: 9 }],
  ])("spends no run slot for %s", async (_name, change) => {
    expect(await runLeagueSignalCheck({ ...TRADE, ...change })).toEqual(STALE);
    expect(log).toEqual([ENTRY, LEAGUE, "load 900"]);
  });

  it("spends no run slot for a league that is not stored or has no format", async () => {
    league = { format: null, teams: [] };
    expect(await runLeagueSignalCheck(TRADE)).toEqual({
      ok: false,
      error: "FF Beacon does not publish values for this league's format yet.",
    });
    league = null;
    expect(await runLeagueSignalCheck(TRADE)).toEqual(STALE);
    expect(log).toEqual([ENTRY, LEAGUE, "load 900", ENTRY, LEAGUE, "load 900"]);
  });

  it("does not analyze when the run slot is refused", async () => {
    refused = "signal-check-run";
    expect(await runLeagueSignalCheck(TRADE)).toEqual({
      ok: false,
      error: "Slow down a moment and try that again.",
    });
    expect(log).toEqual([ENTRY, LEAGUE, "load 900", CLAIM]);
  });

  it("reads nothing when the entry slot is refused", async () => {
    refused = "signal-check-league-entry";
    expect(await runLeagueSignalCheck(TRADE)).toEqual({
      ok: false,
      error: "Slow down a moment and try that again.",
    });
    expect(log).toEqual([ENTRY]);
  });

  it("lets a signed-in caller on when the league's own budget is spent", async () => {
    refused = "signal-check-league-load";
    actorKey = "user:abc";
    expect((await runLeagueSignalCheck(TRADE)).ok).toBe(true);
    expect(log).toEqual([ENTRY, LEAGUE, "load 900", CLAIM, "analyze"]);
  });

  it("reads nothing for a guest when the league's own budget is spent", async () => {
    refused = "signal-check-league-load";
    expect(await runLeagueSignalCheck(TRADE)).toEqual({
      ok: false,
      error: "Slow down a moment and try that again.",
    });
    expect(log).toEqual([ENTRY, LEAGUE]);
  });

  it("says so in words when the stored league cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    loadFails = true;
    expect(await runLeagueSignalCheck(TRADE)).toEqual({
      ok: false,
      error: "Something went wrong analyzing that trade. Please try again.",
    });
    expect(log).toEqual([ENTRY, LEAGUE, "load 900"]);
  });

  it("passes the pipeline's own refusal through", async () => {
    analyzed.mockResolvedValue({ ok: false, error: "Signal Check is currently unavailable." });
    expect(await runLeagueSignalCheck(TRADE)).toEqual({
      ok: false,
      error: "Signal Check is currently unavailable.",
    });
  });
});
