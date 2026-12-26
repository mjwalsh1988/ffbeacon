/**
 * The share image must say what the transactions page says about the trade:
 * the Signal Check card when it grades it, the plain analyzer row when not.
 */

import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const TX = "1187654321098765432";
const analyzeLeagueTrades = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ failPicks: false, formatSlug: "dynasty-ppr-sflex", reads: 0 }));
const claimRateLimitSlot = vi.hoisted(() => vi.fn());
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot }));

vi.mock("next/og", () => ({
  ImageResponse: class {
    element: ReactNode;
    status: number;
    headers: Headers;
    constructor(element: ReactNode, init: { status?: number; headers?: Record<string, string> }) {
      this.element = element;
      this.status = init.status ?? 200;
      this.headers = new Headers(init.headers);
    }
  },
}));
vi.mock("@/lib/og/assets", () => ({ OG_FONT_FAMILY: "x", OG_FONTS: [] }));
vi.mock("@/lib/og/brand", () => ({
  OgBrandMark: () => null,
  OG_COLORS: {},
  OG_DISPLAY_STYLE: {},
  OG_MONO_STYLE: {},
}));
vi.mock("@/lib/league-signal-check", () => ({ analyzeLeagueTrades }));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({
    coverage: "full",
    formatConfigId: "f",
    formatSlug: state.formatSlug,
    formatDisplay: "Dynasty PPR Superflex",
    sourceSlug: "ffbeacon",
    sourceDisplay: "FF Beacon",
    pickBackup: null,
  }),
}));
vi.mock("@/lib/league-pick-slots", () => ({
  loadLeagueDraftSlots: async () => ({
    labelFor: () => null,
    slotFor: () => null,
    rosterToSlotBySeason: new Map(),
  }),
}));
vi.mock("@/lib/league-startup-picks", () => ({
  loadStartupPickIndex: async () => null,
  collectStartupPickQueries: () => [],
}));
vi.mock("@/lib/league-pick-position", () => ({
  positionFromDraftSlot: () => null,
  buildPickPositionResolver: async () => ({
    ready: true,
    resolve: (rosterId: number) => ({
      position: rosterId === 1 ? "early" : "late",
      estimated: true,
    }),
  }),
}));

const PICKS = [
  { season: 2027, round: 1, owner_id: 2, roster_id: 1 },
  { season: 2027, round: 1, owner_id: 1, roster_id: 2 },
];

const TABLES: Record<string, unknown> = {
  league_transactions: {
    sleeper_transaction_id: TX,
    type: "trade",
    adds: null,
    draft_picks: PICKS,
    league_id: "L",
    created_at_sleeper: null,
  },
  leagues: { id: "L", name: "League", season: 2026, metadata: {} },
  rosters: [],
  league_users: [],
  draft_pick_values: [
    ["early", 6000],
    ["late", 4000],
  ].map(([pick_position, value]) => ({
    season: 2027,
    round: 1,
    pick_position,
    value,
    captured_at: "2026-09-24T09:30:00.000Z",
  })),
};

const client = {
  from: (table: string) => {
    state.reads += 1;
    const result = () =>
      state.failPicks && table === "draft_pick_values"
        ? { data: null, error: { message: "boom" } }
        : { data: TABLES[table], error: null };
    const chain: Record<string, unknown> = {
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(resolve(result())),
      maybeSingle: async () => result(),
    };
    for (const op of ["select", "eq", "in", "or", "gte", "order", "limit", "range"]) {
      chain[op] = () => chain;
    }
    return chain;
  },
};
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => client,
  createClient: async () => client,
  createCachedReadClient: () => client,
}));

import { GET } from "./route";
import { loadTradeAnalyses } from "@/lib/league-transactions-data";

/** Every string the image draws, one per element that holds text. */
function textOf(node: ReactNode): string[] {
  if (Array.isArray(node)) {
    if (node.every((n) => typeof n === "string" || typeof n === "number")) return [node.join("")];
    return node.flatMap(textOf);
  }
  if (typeof node === "string" || typeof node === "number") return [String(node)];
  if (!isValidElement(node)) return [];
  if (typeof node.type === "function") {
    return textOf((node.type as (p: unknown) => ReactNode)(node.props));
  }
  return textOf((node.props as { children?: ReactNode }).children);
}

async function image(id = TX) {
  const res = (await GET(new Request(`https://x.test/api/og/trade/${id}`), {
    params: Promise.resolve({ transaction_id: id }),
  })) as unknown as { element: ReactNode; status: number; headers: Headers };
  return { res, text: textOf(res.element) };
}

beforeEach(() => {
  state.failPicks = false;
  state.reads = 0;
  claimRateLimitSlot.mockReset();
  claimRateLimitSlot.mockResolvedValue(true);
  state.formatSlug = "dynasty-ppr-sflex";
  analyzeLeagueTrades.mockReset();
  analyzeLeagueTrades.mockResolvedValue({ results: new Map() });
});

describe("GET /api/og/trade", () => {
  it.each(["tx", "12a", "-1", " 12", "1".repeat(65), ""])(
    "refuses the id %j before it spends a slot or a read",
    async (id) => {
      const res = await GET(new Request("https://x.test/"), {
        params: Promise.resolve({ transaction_id: id }),
      });
      expect(res.status).toBe(400);
      expect(claimRateLimitSlot).not.toHaveBeenCalled();
      expect(state.reads).toBe(0);
    },
  );

  it("answers 429 with nothing read, and nothing to cache, over the limit", async () => {
    claimRateLimitSlot.mockResolvedValue(false);
    const { res } = await image();
    expect(claimRateLimitSlot).toHaveBeenCalledWith({ bucket: "og_trade", max: 60, windowSeconds: 60 });
    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("retry-after")).toBe("60");
    expect(state.reads).toBe(0);
    expect(analyzeLeagueTrades).not.toHaveBeenCalled();
  });

  it("asks the grader to throw on a failed read", async () => {
    await GET(new Request("https://x.test/"), { params: Promise.resolve({ transaction_id: TX }) });
    expect(analyzeLeagueTrades.mock.calls[0]![1]).toMatchObject({ throwOnReadError: true });
  });

  it("draws the page's Signal Check totals and winner for a graded trade", async () => {
    const view = {
      graded: true,
      verdictLabel: "Slight Edge",
      winnerSide: "b",
      marginPct: 12,
      formatDisplay: "Dynasty PPR Superflex",
      partial: false,
      unpricedCount: 0,
      adjustmentLabel: null,
      sides: [
        { side: "a", teamLabel: "Team A", total: 4321, adjustment: null, adjustmentPct: null, assets: [] },
        {
          side: "b",
          teamLabel: "Team B",
          total: 5432,
          adjustment: null,
          adjustmentPct: null,
          assets: [{ name: "2029 4th", detail: "Draft pick (mid, projected)", value: 0, noValue: true }],
        },
      ],
    };
    analyzeLeagueTrades.mockResolvedValue({ results: new Map([[TX, { view }]]) });
    const { text } = await image();
    expect(text).toContain("Slight Edge: Team B");
    expect(text).toContain((4321).toLocaleString());
    expect(text).toContain((5432).toLocaleString());
    expect(text).toContain("No market value");
    expect(text).toContain("projected");
  });

  it.each([
    ["Side B wins by 12% of total trade value.", "Team B", "Side B wins by 12% of total trade value: Team B"],
    ["Slight Edge", "Team B", "Slight Edge: Team B"],
    ["Big win!", "Team B", "Big win: Team B"],
    [
      "Side B wins.",
      "The Extraordinarily Long Team Name (@somebody)",
      "Side B wins: The Extraordinarily Long Team...",
    ],
  ])("punctuates the headline for %s", async (verdictLabel, teamLabel, expected) => {
    const view = {
      graded: true,
      verdictLabel,
      winnerSide: "b",
      marginPct: 12,
      formatDisplay: "F",
      partial: false,
      unpricedCount: 0,
      adjustmentLabel: null,
      sides: [{ side: "b", teamLabel, total: null, adjustment: null, adjustmentPct: null, assets: [] }],
    };
    analyzeLeagueTrades.mockResolvedValue({ results: new Map([[TX, { view }]]) });
    expect((await image()).text).toContain(expected);
  });

  it("matches the page's analyzer totals and winner for an ungraded trade", async () => {
    const page = (
      await loadTradeAnalyses(
        client as never,
        "L",
        {
          formatConfigId: "f",
          formatSlug: "dynasty-ppr-sflex",
          formatDisplay: "Dynasty PPR Superflex",
          sourceSlug: "ffbeacon",
          sourceDisplay: "FF Beacon",
          pickBackup: null,
        } as never,
        [{ sleeperTransactionId: TX, type: "trade", adds: null, draftPicks: PICKS } as never],
        {
          rosterIdentities: {},
          slotIndex: { labelFor: () => null, slotFor: () => null, rosterToSlotBySeason: new Map() },
        },
      )
    ).get(TX)!;
    // Roster 1's own pick is placed early, so roster 2 received the better one.
    expect(page.sides.map((s) => [s.rosterId, s.totalValue])).toEqual([
      [2, 6000],
      [1, 4000],
    ]);
    const { text } = await image();
    for (const side of page.sides) expect(text).toContain(side.totalValue.toLocaleString());
    expect(text).toContain("No verdict");
    expect(text).toContain("Signal Check could not grade this trade, so no winner is named.");
    expect(text.some((t) => /won the trade|edge to|Even trade/i.test(t))).toBe(false);
  });

  it.each([3, 4])("shows all %i teams of a multi-team trade, and no verdict", async (teams) => {
    const picks = Array.from({ length: teams }, (_, i) => ({
      season: 2027,
      round: 1,
      owner_id: i + 1,
      roster_id: ((i + 1) % teams) + 1,
    }));
    const row = TABLES.league_transactions as { draft_picks: unknown[] };
    row.draft_picks = picks;
    const { text } = await image();
    row.draft_picks = PICKS;
    for (let i = 1; i <= teams; i++) {
      expect(text.some((t) => t.includes(`Team ${i}`))).toBe(true);
    }
    expect(text).toContain("No verdict");
    expect(text).toContain("Trades with three or more teams are not graded.");
  });

  it("says why a player for pick trade outside dynasty has no winner", async () => {
    const saved = { ...TABLES };
    state.formatSlug = "redraft-ppr-std";
    TABLES.league_transactions = {
      ...(saved.league_transactions as object),
      adds: { "11": 1 },
      draft_picks: [PICKS[0]],
    };
    TABLES.draft_pick_values = [];
    TABLES.players = [
      {
        id: "p",
        slug: "a-player-11",
        full_name: "A Player",
        position: "WR",
        team: "DET",
        external_ids: { sleeper: "11" },
      },
    ];
    TABLES.player_value_trends = [{ player_id: "p", current_value: 3210 }];
    const { text } = await image();
    Object.assign(TABLES, saved);
    expect(text).toContain(
      "Draft picks have no market value outside dynasty leagues, so no winner is named.",
    );
    expect(text).toContain((3210).toLocaleString());
    // The pick's side total and the pick row.
    expect(text.filter((t) => t === "No market value")).toHaveLength(2);
    expect(text).not.toContain("0");
  });

  it("calls a one-sided trade what it is, not an even trade", async () => {
    const row = TABLES.league_transactions as { draft_picks: unknown[] };
    row.draft_picks = [PICKS[0]];
    const { text } = await image();
    row.draft_picks = PICKS;
    expect(text).toContain("Only one team received players or picks, so there is nothing to compare.");
    expect(text).not.toContain("Even trade");
  });

  it("does not draw a trade whose grade threw", async () => {
    analyzeLeagueTrades.mockRejectedValue(new Error("players read: boom"));
    const { res } = await image();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("says values could not be loaded, and does not cache it, on a failed read", async () => {
    state.failPicks = true;
    const { res, text } = await image();
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(text).toContain("Trade values could not be loaded. Try again soon.");
  });
});
