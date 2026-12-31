import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { gradeMock } = vi.hoisted(() => ({ gradeMock: vi.fn() }));

vi.mock("./grade", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./grade")>()),
  gradeLeagueTrades: gradeMock,
}));

import { growPool, scheduledTopUp, TOP_UP_DEADLINE_MS } from "./pool";
import { DEFAULT_WOULD_YOU_RATHER_SETTINGS as SETTINGS } from "./default-settings";

/** 5 AM Eastern, a top-up hour. */
const TOP_UP_TIME = new Date("2026-12-30T10:00:00.000Z");

function trade(id: string) {
  return {
    id,
    league_id: "league-1",
    sleeper_transaction_id: `sleeper-${id}`,
    adds: { "100": 1, "200": 2 },
    draft_picks: [],
    season: 2026,
    week: 12,
    created_at_sleeper: "2026-12-20T00:00:00.000Z",
  };
}

/** `recent` answers reads filtered by date, `all` answers the rest. */
function client(opts: {
  recent?: string[];
  all?: string[];
  pooled?: string[];
  countError?: string;
}) {
  const since: string[] = [];
  const from = vi.fn((table: string) => {
    let filtered = false;
    let head = false;
    const rows = () =>
      (filtered ? (opts.recent ?? []) : (opts.all ?? [])).map(trade);
    const builder: Record<string, unknown> = {
      select: (_cols: string, options?: { head?: boolean }) => {
        head = Boolean(options?.head);
        return builder;
      },
      eq: () => builder,
      order: () => builder,
      gte: (_col: string, value: string) => {
        filtered = true;
        since.push(value);
        return builder;
      },
      range: async () => ({ data: rows(), error: null }),
      in: async () =>
        table === "would_you_rather_trades"
          ? {
              data: (opts.pooled ?? []).map((id) => ({ transaction_id: id })),
              error: null,
            }
          : { data: [], error: null },
      maybeSingle: async () => ({
        data: { id: "league-1", name: "League", metadata: null },
        error: null,
      }),
      upsert: () => ({
        select: async () => ({ data: [{ id: "row" }], error: null }),
      }),
      then: (resolve: (value: unknown) => void) =>
        resolve(
          head && opts.countError
            ? { count: null, error: { message: opts.countError } }
            : { count: rows().length, error: null },
        ),
    };
    return builder;
  });
  return {
    admin: { from } as unknown as Parameters<typeof growPool>[0],
    from,
    since,
  };
}

/** The sleeper transaction ids handed to the grader, across all passes. */
function gradedIds(): string[] {
  return gradeMock.mock.calls.flatMap((call) =>
    (call[2] as Array<{ sleeperTransactionId: string }>).map(
      (t) => t.sleeperTransactionId,
    ),
  );
}

/** A grader answer that admits the named trades and refuses the rest. */
function admits(...ids: string[]) {
  const passing = {
    startup: null,
    assetMeta: { a: [{ kind: "player" }], b: [] },
    view: { hasMissingValues: false, partial: false, graded: true, sides: [] },
  };
  return {
    enabled: true,
    results: new Map(ids.map((id) => [`sleeper-${id}`, passing])),
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(TOP_UP_TIME);
  gradeMock.mockReset();
  gradeMock.mockResolvedValue({ enabled: true, results: new Map() });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("growPool sampling", () => {
  it("grades trades from the last 30 days ahead of older ones", async () => {
    gradeMock.mockResolvedValue(admits("new"));
    const { admin, since } = client({ recent: ["new"], all: ["old"] });
    await growPool(admin, SETTINGS);
    expect(gradedIds()).toEqual(["sleeper-new"]);
    expect(since[0]).toBe("2026-11-30T10:00:00.000Z");
  });

  it("falls back to all trades when every recent one is already pooled", async () => {
    const { admin } = client({
      recent: ["new"],
      all: ["new", "old"],
      pooled: ["new"],
    });
    await growPool(admin, SETTINGS);
    expect(gradedIds()).toEqual(["sleeper-old"]);
  });

  it("tries all trades in the same pass when the recent ones are refused", async () => {
    gradeMock.mockResolvedValue(admits("old"));
    const { admin } = client({ recent: ["new"], all: ["old"] });
    const result = await growPool(admin, SETTINGS);
    expect(gradedIds()).toEqual(["sleeper-new", "sleeper-old"]);
    expect(result).toMatchObject({ considered: 2, inserted: 1, note: null });
  });

  it("reports a failed read as a failure and grades nothing", async () => {
    const { admin } = client({ countError: "boom" });
    const result = await growPool(admin, SETTINGS);
    expect(result).toMatchObject({ failed: true, note: "boom", inserted: 0 });
    expect(gradeMock).not.toHaveBeenCalled();
  });
});

describe("scheduledTopUp", () => {
  it("runs two passes on a top-up hour", async () => {
    const { admin } = client({ recent: ["new"] });
    const result = await scheduledTopUp(
      admin,
      SETTINGS,
      TOP_UP_TIME,
      Date.now(),
    );
    expect(gradeMock).toHaveBeenCalledTimes(2);
    expect(result?.considered).toBe(2);
  });

  it("reports the failed pass's note ahead of an earlier one", async () => {
    gradeMock
      .mockResolvedValueOnce(admits())
      .mockRejectedValueOnce(new Error("boom"));
    const { admin } = client({ recent: ["new"] });
    const result = await scheduledTopUp(
      admin,
      SETTINGS,
      TOP_UP_TIME,
      Date.now(),
    );
    expect(result).toMatchObject({ failed: true, note: "boom" });
  });

  it("does nothing outside those hours or with the game off", async () => {
    const { admin, from } = client({ recent: ["new"] });
    const otherHour = new Date("2026-12-30T11:00:00.000Z");
    expect(
      await scheduledTopUp(admin, SETTINGS, otherHour, Date.now()),
    ).toBeNull();
    const off = { ...SETTINGS, game_enabled: false };
    expect(
      await scheduledTopUp(admin, off, TOP_UP_TIME, Date.now()),
    ).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it("starts no pass once the job has used its time", async () => {
    const { admin, from } = client({ recent: ["new"] });
    const startedAt = Date.now() - TOP_UP_DEADLINE_MS;
    expect(
      await scheduledTopUp(admin, SETTINGS, TOP_UP_TIME, startedAt),
    ).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });
});
