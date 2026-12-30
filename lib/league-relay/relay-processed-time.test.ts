/**
 * The relay dates a move by when it went through: the read it asks the database
 * for, and what it then does with a move placed days before it was processed.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/league-pulse", () => ({
  pulseLeagueCore: vi.fn(async () => ({ ok: true, leagueRowId: "lg" })),
  pulseLeagueDerived: vi.fn(async () => ({ transactions: 0, scoresFailed: false })),
}));
vi.mock("@/lib/sleeper", () => ({
  getNflState: vi.fn(async () => ({ week: 3, season_type: "regular", season: "2026" })),
}));
vi.mock("@/lib/league-schedule/data", () => ({}));
vi.mock("@/lib/league-signal-check", () => ({}));
vi.mock("./trade-impact", () => ({}));
vi.mock("./settings", async () => {
  const { DEFAULT_LEAGUE_RELAY_SETTINGS: d } = await import("./default-settings");
  const on = (c: object) => ({ ...c, enabled: true });
  const off = (c: object) => ({ ...c, enabled: false });
  return {
    loadLeagueRelaySettings: vi.fn(async () => ({
      ...d,
      enabled: true,
      channels: {
        ...d.channels,
        trade: on(d.channels.trade),
        waiver: on(d.channels.waiver),
        matchup_preview: off(d.channels.matchup_preview),
        matchup_recap: off(d.channels.matchup_recap),
      },
    })),
  };
});
vi.mock("./load", () => ({
  loadRelayLeague: vi.fn(async () => ({
    id: "lg",
    name: "League",
    sleeperLeagueId: "sl",
    season: 2026,
    watermarkAt: "2026-01-01T00:00:00.000Z",
    metadata: {},
  })),
  loadRelayTeams: vi.fn(async () => new Map()),
  loadPulseRanks: vi.fn(async () => new Map()),
  resolveRelayContext: vi.fn(async () => ({})),
  loadWaiverPlayers: vi.fn(async () => new Map()),
  loadFaabMedian: vi.fn(async () => null),
  loadWireFitContext: vi.fn(async () => null),
  readFaabBudget: vi.fn(() => null),
  readFaabBid: vi.fn(() => null),
}));
vi.mock("./post", () => ({
  claimAndSend: vi.fn(async (_admin: unknown, args: { dedupeKey: string }) => ({
    status: "posted",
    dedupeKey: args.dedupeKey,
  })),
  claimHour: vi.fn(),
  readRetryAllowed: vi.fn(),
  releaseStaleClaims: vi.fn(async () => ({ released: 0, closed: 0 })),
}));

import { claimAndSend } from "./post";
import { runLeagueRelay } from "./relay";

const NOW = new Date("2026-09-23T12:00:00.000Z");
const HOUR = 3_600_000;

describe("runLeagueRelay: the time of a move", () => {
  it("asks for moves by processed time and sends one placed days ago", async () => {
    const calls: Array<[string, unknown[]]> = [];
    const move = {
      id: "row",
      sleeper_transaction_id: "t1",
      type: "free_agent",
      week: 3,
      season: 2026,
      metadata: { status_updated: NOW.getTime() - HOUR },
      created_at_sleeper: new Date(NOW.getTime() - 72 * HOUR).toISOString(),
    };
    const data: Record<string, unknown[]> = {
      community_leagues: [{ id: "c", league_id: "lg", sleeper_league_id: "sl", watermark_at: "" }],
      league_transactions: [move],
    };
    const admin = {
      from(table: string) {
        const builder: unknown = new Proxy(
          {},
          {
            get: (_target, name: string) =>
              name === "then"
                ? (resolve: (value: unknown) => unknown) =>
                    resolve({ data: data[table] ?? [], error: null })
                : (...args: unknown[]) => {
                    if (table === "league_transactions") calls.push([name, args]);
                    return builder;
                  },
          },
        );
        return builder;
      },
    };

    const result = await runLeagueRelay(admin as never, { now: NOW });

    const floor = new Date(NOW.getTime() - 24 * HOUR).toISOString();
    expect(calls.filter(([name]) => name === "or")).toEqual([
      [
        "or",
        [
          `metadata->status_updated.gt.${Date.parse(floor)},` +
            `and(metadata->>status_updated.is.null,created_at_sleeper.gt."${floor}")`,
        ],
      ],
    ]);
    expect(calls.filter(([name]) => name === "order").map(([, args]) => args[0])).toEqual([
      "metadata->status_updated",
      "created_at_sleeper",
      "id",
    ]);
    expect(calls.some(([name]) => name === "gt")).toBe(false);
    expect(vi.mocked(claimAndSend)).toHaveBeenCalledTimes(1);
    expect(result.posted).toBe(1);
  });
});
