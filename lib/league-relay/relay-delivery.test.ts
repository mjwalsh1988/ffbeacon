/**
 * What the relay does with the ledger: it reads the whole window, it marks a
 * move covered only when a finished row accounts for it, a long digest goes out
 * in parts, and a failed read never reads as "nothing to say".
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  wire: true,
  recap: false,
  threshold: 3,
  watermarkAt: "2026-01-01T00:00:00.000Z",
  kickoff: "",
  board: { weeks: [] as unknown[] },
  week: 3 as number | null,
  matchupSync: { ok: true } as { ok: boolean; error?: string },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/league-pulse", () => ({
  pulseLeagueCore: vi.fn(async () => ({ ok: true, leagueRowId: "lg" })),
  pulseLeagueDerived: vi.fn(async () => ({ transactions: 0, scoresFailed: false })),
}));
vi.mock("@/lib/league-matchups", () => ({
  syncLeagueMatchups: vi.fn(async () => state.matchupSync),
  resolveCurrentWeek: vi.fn(() => state.week),
}));
vi.mock("@/lib/sleeper", () => ({ getNflState: vi.fn(async () => ({})) }));
vi.mock("@/lib/league-schedule/data", () => ({
  loadScheduleBoard: vi.fn(async () => state.board),
  loadMatchupDetail: vi.fn(async () => ({ ok: false })),
}));
vi.mock("@/lib/league-signal-check", () => ({}));
vi.mock("./trade-impact", () => ({}));
vi.mock("@/lib/discord", () => ({ postWebhookMessage: vi.fn() }));
vi.mock("@/lib/nfl-week", () => ({
  readLastKickoffByWeek: vi.fn(async () => new Map([[2, state.kickoff]])),
}));
vi.mock("./select-matchup", () => ({
  orderRecaps: (week: { games: unknown[] }) => week.games,
  pickMatchups: () => [],
  recapKeyPart: () => "1-2",
}));
vi.mock("./settings", async () => {
  const { DEFAULT_LEAGUE_RELAY_SETTINGS: d } = await import("./default-settings");
  return {
    loadLeagueRelaySettings: vi.fn(async () => ({
      ...d,
      enabled: true,
      sync: { ...d.sync, max_messages_per_league_per_run: 4 },
      waivers: { ...d.waivers, digest_threshold: state.threshold },
      channels: {
        trade: { ...d.channels.trade, enabled: false },
        waiver: { ...d.channels.waiver, enabled: state.wire, webhook_id: "wh" },
        matchup_preview: { ...d.channels.matchup_preview, enabled: false },
        matchup_recap: { ...d.channels.matchup_recap, enabled: state.recap, webhook_id: "wh" },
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
    watermarkAt: state.watermarkAt,
    header: { leagueName: "League" },
    metadata: {},
  })),
  loadRelayTeams: vi.fn(async () => {
    const team = (id: number) => ({
      sleeperRosterId: id,
      name: `manager_with_a_long_name_${id}`,
      handle: null,
      teamName: null,
      record: { wins: 0, losses: 0, ties: 0 },
      pointsFor: 0,
      standingsRank: id,
    });
    return new Map(Array.from({ length: 12 }, (_, i) => [i + 1, team(i + 1)]));
  }),
  loadPulseRanks: vi.fn(async () => new Map()),
  resolveRelayContext: vi.fn(async () => ({})),
  loadWaiverPlayers: vi.fn(async (_a: unknown, q: { sleeperPlayerIds: string[] }) =>
    new Map(
      q.sleeperPlayerIds.map((id) => [
        id,
        {
          name: `Player With A Fairly Long Name ${id}`,
          position: "WR",
          nflTeam: "KC",
          injuryStatus: null,
          projectedPoints: 5,
          value: 100,
          change30dPct: null,
          positionRank: null,
        },
      ]),
    ),
  ),
  loadFaabMedian: vi.fn(async () => null),
  loadWireFitContext: vi.fn(async () => null),
  readFaabBudget: vi.fn(() => null),
  readFaabBid: vi.fn(() => null),
}));

import { postWebhookMessage } from "@/lib/discord";
import { runLeagueRelay } from "./relay";

const NOW = new Date("2026-09-22T15:00:00.000Z"); // A Tuesday, 11 AM Eastern.
const HOUR = 3_600_000;

type Row = Record<string, unknown>;
interface Fail {
  table: string;
  op: string;
  when?: (rows: Row[]) => boolean;
}

/** An in-memory database: enough of the query builder for the relay. */
function database(
  moves: Row[],
  ledger: Row[] = [],
  fail: Fail[] = [],
  beforeInsert: (row: Row) => void = () => {},
) {
  let ids = 0;
  ledger.forEach((r) => Object.assign(r, { league_id: "lg", created_at: NOW.toISOString(), ...r }));
  const tables: Record<string, Row[]> = {
    community_leagues: [{ id: "c", league_id: "lg", sleeper_league_id: "sl", watermark_at: "" }],
    league_transactions: moves,
    league_relay_posts: ledger,
    discord_webhooks: [{ id: "wh", url: "https://discord.com/api/webhooks/1/x", is_active: true }],
  };
  const inSizes: number[] = [];
  const ranges: Array<[string, number]> = [];

  function run(table: string, op: string, payload: unknown, filters: Array<(r: Row) => boolean>, range: [number, number] | null, single: boolean) {
    const rows = tables[table] ?? [];
    const matched = rows.filter((r) => filters.every((f) => f(r)));
    const added = (Array.isArray(payload) ? payload : [payload]) as Row[];
    if (fail.some((f) => f.table === table && f.op === op && (f.when?.(op === "select" ? matched : added) ?? true))) {
      return { data: null, error: { message: `${table} ${op} failed` } };
    }
    if (op === "insert") added.forEach(beforeInsert);
    if (op === "insert" || op === "upsert") {
      const inserted: Row[] = [];
      for (const row of added) {
        if (rows.some((r) => r.dedupe_key === row.dedupe_key)) {
          if (op === "insert") return { data: null, error: { message: "dup", code: "23505" } };
          continue;
        }
        const stored = {
          id: `n${++ids}`,
          payload: null,
          send_started_at: null,
          created_at: NOW.toISOString(),
          ...row,
        };
        rows.push(stored);
        inserted.push(stored);
      }
      return { data: single ? (inserted[0] ?? null) : inserted, error: null };
    }
    if (op === "update") matched.forEach((r) => Object.assign(r, payload as Row));
    if (op === "delete") tables[table] = rows.filter((r) => !matched.includes(r));
    if (op === "delete" && table === "league_relay_posts") ledger.splice(0, ledger.length, ...tables[table]);
    if (op === "delete" && table === "league_relay_posts") tables[table] = ledger;
    const out = range ? matched.slice(range[0], range[1] + 1) : matched.slice(0, 1000);
    return { data: single ? (out[0] ?? null) : out, error: null };
  }

  const admin = {
    from(table: string) {
      let op = "select";
      let payload: unknown = null;
      let range: [number, number] | null = null;
      const filters: Array<(r: Row) => boolean> = [];
      const q: Record<string, unknown> = {};
      const chain = (fn: (...a: never[]) => void) => (...a: never[]) => {
        fn(...a);
        return q;
      };
      Object.assign(q, {
        select: chain(() => {}),
        order: chain(() => {}),
        or: chain((expression: never) => {
          if (String(expression).startsWith("send_started_at")) {
            filters.push((r) => r.send_started_at != null || r.payload != null);
          }
        }),
        limit: chain(() => {}),
        lt: chain((col: never, v: never) =>
          filters.push((r) => String(r[col as string]) < String(v)),
        ),
        gte: chain((col: never, v: never) =>
          filters.push((r) => String(r[col as string]) >= String(v)),
        ),
        // Only the one pattern the relay uses: the key holds the middle part.
        like: chain((col: never, v: never) =>
          filters.push((r) => String(r[col as string]).includes(String(v).replaceAll("%", ""))),
        ),
        not: chain(() => {}),
        // releaseStaleClaims closes a claim whose send started.
        // (Only that one call uses it.)
        insert: chain((p: never) => ((op = "insert"), (payload = p))),
        upsert: chain((p: never) => ((op = "upsert"), (payload = p))),
        update: chain((p: never) => ((op = "update"), (payload = p))),
        delete: chain(() => (op = "delete")),
        eq: chain((col: never, v: never) => {
          if (table === "league_transactions" || table === "community_leagues") return;
          filters.push((r) => r[col as string] === v);
        }),
        is: chain((col: never, v: never) => filters.push((r) => (r[col as string] ?? null) === v)),
        in: chain((col: never, list: never) => {
          if (table === "league_relay_posts") inSizes.push((list as string[]).length);
          filters.push((r) => (list as string[]).includes(r[col as string] as string));
        }),
        range: chain((from: never, to: never) => {
          range = [from, to];
          ranges.push([table, from]);
        }),
        maybeSingle: async () => run(table, op, payload, filters, range, true),
        then: (ok: (v: unknown) => unknown, err: (e: unknown) => unknown) =>
          Promise.resolve(run(table, op, payload, filters, range, false)).then(ok, err),
      });
      return q;
    },
  };
  const row = (key: string) => ledger.find((r) => r.dedupe_key === key);
  return { admin: admin as never, ledger, row, inSizes, ranges };
}

/** A waiver claim; all of them processed in the same run. */
function move(n: number, minutesAgo = 60): Row {
  return {
    id: `id${String(n).padStart(5, "0")}`,
    sleeper_transaction_id: `t${String(n).padStart(5, "0")}`,
    type: "waiver",
    week: 3,
    season: 2026,
    adds: { [`a${n}`]: (n % 12) + 1 },
    drops: { [`d${n}`]: (n % 12) + 1 },
    metadata: { status_updated: NOW.getTime() - minutesAgo * 60_000 },
    created_at_sleeper: new Date(NOW.getTime() - 48 * HOUR).toISOString(),
  };
}
const moves = (count: number) => Array.from({ length: count }, (_, i) => move(i + 1));
const txid = (n: number) => `t${String(n).padStart(5, "0")}`;
const single = (n: number) => `waiver:lg:${txid(n)}`;
const digest = (n: number) => `waiver-digest:lg:${txid(n)}`;
const sends = () => vi.mocked(postWebhookMessage).mock.calls;
const relay = (db: ReturnType<typeof database>, now = NOW) => runLeagueRelay(db.admin, { now });

beforeEach(() => {
  state.wire = true;
  state.recap = false;
  state.threshold = 3;
  state.watermarkAt = "2026-01-01T00:00:00.000Z";
  state.week = 3;
  state.matchupSync = { ok: true };
  vi.mocked(postWebhookMessage).mockReset();
  vi.mocked(postWebhookMessage).mockResolvedValue({
    ok: true,
    id: "m",
    channelId: "c",
    pollAnswerIds: null,
  });
});

describe("the whole window is read", () => {
  it("finds a new move behind more than 1,000 handled ones", async () => {
    const all = moves(1201);
    const ledger = all.slice(0, 1200).map((m, i) => ({
      id: `h${i}`,
      dedupe_key: `waiver:lg:${m.sleeper_transaction_id as string}`,
      status: "posted",
    }));
    const db = database(all, ledger);
    const result = await relay(db);

    expect(result.posted).toBe(1);
    expect(db.row(single(1201))?.status).toBe("posted");
    expect(db.ranges).toContainEqual(["league_transactions", 1000]);
    expect(Math.max(...db.inSizes)).toBeLessThanOrEqual(100);
  });
});

describe("a digest's moves are covered only by a finished row", () => {
  it("marks them once it posts", async () => {
    const db = database(moves(8));
    await relay(db);
    expect(sends()).toHaveLength(1);
    expect(db.row(digest(1))?.status).toBe("posted");
    expect(db.row(single(8))?.status).toBe("skipped");
  });

  it("marks nothing when the claim itself fails, and sends it on the next run", async () => {
    const fail: Fail[] = [
      { table: "league_relay_posts", op: "insert", when: (rows) => rows[0].dedupe_key === digest(1) },
    ];
    const db = database(moves(8), [], fail);
    const result = await relay(db);
    expect(db.ledger).toEqual([]);
    expect(result.failedSteps).toHaveLength(1);

    fail.length = 0;
    await relay(db);
    expect(sends()).toHaveLength(1);
    expect(db.row(digest(1))?.status).toBe("posted");
  });

  it("neither sends nor marks while the row is still claimed", async () => {
    // Claimed just now, so the stale sweep leaves it alone.
    const created_at = new Date().toISOString();
    const db = database(moves(8), [
      { id: "x", dedupe_key: digest(1), status: "claimed", payload: {}, created_at },
    ]);
    await relay(db);
    expect(sends()).toHaveLength(0);
    expect(db.ledger).toHaveLength(1);
  });

  it("releases on a long 429 and marks nothing", async () => {
    vi.mocked(postWebhookMessage).mockResolvedValue({
      ok: false,
      status: 429,
      retryAfterMs: 60_000,
      error: "Discord post 429",
    });
    const db = database(moves(8));
    const result = await relay(db);
    expect(db.ledger).toEqual([]);
    expect(result.failedSteps).toEqual([]);
  });

  it("marks only the moves a finished part lists, and posts the rest", async () => {
    const listed = [1, 2, 3, 4].map(txid);
    const db = database(moves(8), [
      { id: "x", dedupe_key: digest(1), status: "posted", payload: { moves: listed } },
    ]);
    await relay(db);
    expect(db.row(single(4))?.status).toBe("skipped");
    expect(db.row(digest(5))?.status).toBe("posted");
    expect(sends()).toHaveLength(1);
  });

  it("splits a run too long for one message into parts that hold every move once", async () => {
    const db = database(moves(120));
    await relay(db);

    const text = sends().map(([, message]) => message.embeds![0]);
    expect(text.length).toBeGreaterThan(1);
    expect(text[0].title).toContain(`part 1 of ${text.length}`);
    const listed = text
      .map((e) => e.description!)
      .join("\n")
      .match(/Player With A Fairly Long Name a\d+\b/g)!;
    expect(new Set(listed).size).toBe(120);
    for (let n = 1; n <= 120; n += 1) {
      expect(db.ledger.some((r) => r.dedupe_key === single(n))).toBe(true);
    }
    expect(db.row(digest(1))?.status).toBe("posted");

    await relay(db);
    expect(sends()).toHaveLength(text.length);
  });

  it("keeps a later part's key when its claim fails, and does not resend the first", async () => {
    const fail: Fail[] = [
      {
        table: "league_relay_posts",
        op: "insert",
        when: (rows) =>
          String(rows[0].dedupe_key).includes("-digest:") && rows[0].dedupe_key !== digest(1),
      },
    ];
    const db = database(moves(120), [], fail);
    await relay(db);
    expect(sends()).toHaveLength(1);
    expect(db.row(single(120))).toBeUndefined();

    fail.length = 0;
    await relay(db);
    for (let n = 1; n <= 120; n += 1) {
      expect(db.row(single(n))?.status).toBe("skipped");
    }
    expect(db.row(digest(1))?.status).toBe("posted");
    const embeds = sends().map(([, message]) => message.embeds![0]);
    const posted = db.ledger.filter((r) => String(r.dedupe_key).includes("-digest:"));
    expect(embeds).toHaveLength(posted.length);
    // What is left over does not call itself the whole board.
    for (const embed of embeds.slice(1)) {
      expect(embed.title).toContain("more moves");
      expect(embed.description).not.toContain("whole board");
      expect(embed.description).toMatch(/[Mm]ore claims from the same run in week 3\./);
    }
  });

  it("marks only what another run's row lists when the claim collides", async () => {
    const ledger: Row[] = [];
    let raced = false;
    const db = database(moves(10), ledger, [], (row) => {
      if (raced || row.dedupe_key !== digest(1)) return;
      raced = true;
      ledger.push({
        id: "other",
        dedupe_key: digest(1),
        status: "posted",
        payload: { moves: [1, 2, 3, 4, 5, 6, 7, 8].map(txid) },
      });
    });
    await relay(db);
    expect(sends()).toHaveLength(0);
    expect(db.row(single(8))?.status).toBe("skipped");
    expect(db.row(single(9))).toBeUndefined();
    expect(db.row(single(10))).toBeUndefined();

    await relay(db);
    expect(db.row(single(9))).toBeDefined();
    expect(db.row(single(10))).toBeDefined();
  });

  it.each([["posted"], ["claimed"]])(
    "does not send %s moves again when an earlier one joins the run",
    async (status) => {
      // The digest keyed by move 2 went out and its moves were never marked.
      const db = database(moves(9), [
        {
          id: "x",
          dedupe_key: digest(2),
          status,
          send_started_at: NOW.toISOString(),
          payload: { moves: [2, 3, 4, 5, 6, 7, 8, 9].map(txid) },
          created_at: new Date().toISOString(),
        },
      ]);
      await relay(db);
      expect(sends()).toHaveLength(1);
      expect(db.row(single(1))?.status).toBe("posted");
      expect(db.row(digest(1))).toBeUndefined();
      expect(db.row(single(2))?.status).toBe(status === "posted" ? "skipped" : undefined);
    },
  );

  it("covers the listed moves of a claim the stale sweep closes", async () => {
    const db = database(moves(8), [
      {
        id: "x",
        dedupe_key: digest(1),
        status: "claimed",
        send_started_at: "2026-09-22T14:00:00.000Z",
        payload: { moves: [1, 2, 3, 4, 5, 6, 7, 8].map(txid) },
        created_at: "2026-09-22T14:00:00.000Z",
      },
    ]);
    await relay(db);
    expect(db.row(digest(1))?.status).toBe("error");
    expect(db.row(single(8))?.status).toBe("skipped");
    expect(sends()).toHaveLength(0);
  });

  it("stops on a 429 at part 2 and keeps part 1's moves covered", async () => {
    vi.mocked(postWebhookMessage)
      .mockResolvedValueOnce({ ok: true, id: "m", channelId: "c", pollAnswerIds: null })
      .mockResolvedValue({ ok: false, status: 429, retryAfterMs: 60_000, error: "Discord post 429" });
    const db = database(moves(120));
    const result = await relay(db);
    expect(sends()).toHaveLength(2);
    expect(db.row(single(1))?.status).toBe("skipped");
    expect(db.row(single(120))).toBeUndefined();
    expect(db.ledger.filter((r) => String(r.dedupe_key).includes("-digest:"))).toHaveLength(1);
    expect(result.failedSteps).toEqual([]);
  });

  it("sends nothing more after a long 429 on single claims", async () => {
    state.threshold = 25;
    vi.mocked(postWebhookMessage).mockResolvedValue({
      ok: false,
      status: 429,
      retryAfterMs: 60_000,
      error: "Discord post 429",
    });
    await relay(database(moves(3)));
    expect(sends()).toHaveLength(1);
  });

  it("writes nothing on a dry run", async () => {
    const ledger: Row[] = [
      { id: "x", dedupe_key: digest(1), status: "posted", payload: { moves: [txid(1)] } },
      { id: "y", dedupe_key: digest(2), status: "posted", payload: null },
    ];
    const db = database(moves(8), ledger);
    await runLeagueRelay(db.admin, { now: NOW, dryRun: true });
    expect(db.ledger).toHaveLength(2);
    expect(sends()).toHaveLength(0);
  });
});

describe("a failed read", () => {
  it.each([["league_transactions"], ["league_relay_posts"]])(
    "of %s sends nothing, records nothing and is reported",
    async (table) => {
      const db = database(moves(2), [], [{ table, op: "select" }]);
      const result = await relay(db);
      expect(sends()).toHaveLength(0);
      expect(db.ledger).toEqual([]);
      expect(result.errors).toBe(1);
      expect(result.failedSteps[0]).toContain("failed");
    },
  );
});

describe("a run that could not look", () => {
  it("is reported when the week is unknown", async () => {
    state.week = null;
    const result = await relay(database(moves(1)));
    expect(result.failedSteps[0]).toContain("what week it is");
    expect(sends()).toHaveLength(0);
  });

  it("is reported when the matchup sync fails, and posts no recap", async () => {
    state.wire = false;
    state.recap = true;
    state.matchupSync = { ok: false, error: "sleeper down" };
    const db = database([]);
    const result = await relay(db);
    expect(result.failedSteps[0]).toContain("matchup sync failed (sleeper down)");
    expect(db.ledger).toEqual([]);
  });
});

describe("recaps cover only the week just played", () => {
  beforeEach(() => {
    state.wire = false;
    state.recap = true;
    state.kickoff = "2026-09-22T00:15:00.000Z";
    state.board = {
      weeks: [{ week: 2, isFinal: true, isPlayoffWeek: false, games: [{ home: { sleeperRosterId: 1 } }] }],
    };
  });

  it("takes the week that ended the night before", async () => {
    const db = database([]);
    await relay(db);
    expect(db.row("recap:lg:2026:2:1-2")).toBeDefined();
  });

  it.each([
    ["weeks old", "2026-09-01T00:15:00.000Z", "2026-01-01T00:00:00.000Z"],
    ["the one before last week", "2026-09-15T00:15:00.000Z", "2026-01-01T00:00:00.000Z"],
    ["played before the watermark", "2026-09-22T00:15:00.000Z", "2026-09-22T10:00:00.000Z"],
    ["missing from the calendar", "", "2026-01-01T00:00:00.000Z"],
  ])("claims nothing for a week that is %s", async (_why, kickoff, watermarkAt) => {
    state.kickoff = kickoff;
    state.watermarkAt = watermarkAt;
    const db = database([]);
    await relay(db);
    expect(db.ledger).toEqual([]);
  });

  it("claims no hour when the ledger read fails", async () => {
    const db = database([], [], [{ table: "league_relay_posts", op: "select" }]);
    const result = await relay(db);
    expect(db.ledger).toEqual([]);
    expect(result.failedSteps).toHaveLength(1);
  });
});

describe("a player who is not on file", () => {
  const withoutFirstArrival = async () => {
    const { loadWaiverPlayers } = await import("./load");
    const real = vi.mocked(loadWaiverPlayers).getMockImplementation()!;
    vi.mocked(loadWaiverPlayers).mockImplementationOnce(async (...args) => {
      const players = await real(...args);
      players.delete("a1");
      return players;
    });
  };

  it("skips a single review and keeps the reason, never calling it a cut", async () => {
    await withoutFirstArrival();
    const db = database(moves(1));
    await relay(db);
    expect(sends()).toHaveLength(0);
    expect(db.row(single(1))).toMatchObject({
      status: "skipped",
      error: "A player in this move is not on file, so no review was written.",
    });
  });

  it("names the gap in a digest", async () => {
    await withoutFirstArrival();
    const db = database(moves(4));
    await relay(db);
    const text = (db.row(digest(1))?.payload as { text: string }).text;
    expect(text).toContain("get a player we do not have on file");
    expect(text).not.toMatch(/drop Player With A Fairly Long Name d1/);
  });
});
