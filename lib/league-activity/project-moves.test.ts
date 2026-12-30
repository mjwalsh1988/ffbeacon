/**
 * The move half of the projection against a client that applies the window and
 * the 1000-row cap: a trade accepted long after it was offered is dated by the
 * offer, and the key read must not stop at one page.
 */
import { describe, it, expect, vi } from "vitest";
import { projectTransactionActivity } from "./project";

const DAY = 86_400_000;
const NEWEST = Date.parse("2026-10-20T12:00:00.000Z");
const daysBefore = (days: number) => new Date(NEWEST - days * DAY).toISOString();

const known = (id: string, at: string, kind = "waiver", n = 1) => ({
  id: n,
  dedupe_key: `lg:tx:${id}`,
  occurred_at: at,
  kind,
});

const move = (id: string, at: string, type = "waiver") => ({
  sleeper_transaction_id: id,
  type,
  status: "complete",
  week: 3,
  season: 2026,
  adds: { "100": 1 },
  drops: null,
  draft_picks: [],
  waiver_budget: [],
  roster_ids: [1],
  created_at_sleeper: at,
});

function fakeClient(args: {
  transactions: Array<ReturnType<typeof move>>;
  recorded: Array<{ id: number; dedupe_key: string; occurred_at: string; kind?: string }>;
  failKeys?: boolean;
}) {
  const written: Array<{ dedupe_key: string }> = [];
  const keyOrder: string[] = [];
  const client = {
    from(table: string) {
      const source: Array<Record<string, unknown>> =
        table === "league_activity" ? args.recorded : args.transactions;
      let since = "";
      let tradesToo = false;
      const builder = {
        select: () => builder,
        eq: () => builder,
        not: () => builder,
        order: (column: string) => {
          if (table === "league_activity") keyOrder.push(column);
          return builder;
        },
        // "type.eq.trade,created_at_sleeper.gte.X", or the recorded-key form.
        or: (filter: string) => {
          tradesToo = true;
          since = filter.split(".gte.")[1];
          return builder;
        },
        limit: () => builder,
        gte: (_column: string, value: string) => {
          since = value;
          return builder;
        },
        maybeSingle: async () => ({
          data: args.recorded.length ? { occurred_at: daysBefore(0) } : null,
          error: null,
        }),
        range: async (from: number, to: number) =>
          args.failKeys && table === "league_activity"
            ? { data: null, error: { message: "keys failed" } }
            : {
                data: source
                  .filter(
                    (r) =>
                      (tradesToo && (r.type ?? r.kind) === "trade") ||
                      String(r.occurred_at ?? r.created_at_sleeper) >= since,
                  )
                  .slice(from, Math.min(to + 1, from + 1000)),
                error: null,
              },
        upsert: (rows: Array<{ dedupe_key: string }>) => {
          written.push(...rows);
          return { select: async () => ({ data: rows, error: null }) };
        },
      };
      return builder;
    },
  };
  return { client: client as never, written, keyOrder };
}

describe("projectTransactionActivity", () => {
  it("records a trade offered 25 days before the newest recorded move", async () => {
    const { client, written } = fakeClient({
      transactions: [move("late", daysBefore(25), "trade"), move("old", daysBefore(0))],
      recorded: [{ id: 1, dedupe_key: "lg:tx:old", occurred_at: daysBefore(0) }],
    });
    expect(await projectTransactionActivity(client, "lg")).toBe(1);
    expect(written.map((r) => r.dedupe_key)).toEqual(["lg:tx:late"]);
  });

  it("records a trade offered 60 days before the newest move, and not an old waiver", async () => {
    const { client, written } = fakeClient({
      transactions: [
        move("late", daysBefore(60), "trade"),
        move("done", daysBefore(90), "trade"),
        move("waiver", daysBefore(60)),
        move("new", daysBefore(0)),
      ],
      recorded: [known("new", daysBefore(0)), known("done", daysBefore(90), "trade", 2)],
    });
    await projectTransactionActivity(client, "lg");
    expect(written.map((r) => r.dedupe_key)).toEqual(["lg:tx:late"]);
  });

  it("records an old waiver when forced", async () => {
    const { client, written } = fakeClient({
      transactions: [move("waiver", daysBefore(60)), move("new", daysBefore(0))],
      recorded: [known("new", daysBefore(0))],
    });
    await projectTransactionActivity(client, "lg", { force: true });
    expect(written.map((r) => r.dedupe_key)).toEqual(["lg:tx:waiver"]);
  });

  it("orders the key read, and a failed one still records the moves", async () => {
    const { client, written, keyOrder } = fakeClient({
      transactions: [move("a", daysBefore(1))],
      recorded: [known("a", daysBefore(1))],
      failKeys: true,
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await projectTransactionActivity(client, "lg");
    expect(keyOrder).toContain("id");
    // Sent again, and the unique key ignores the repeat.
    expect(written.map((r) => r.dedupe_key)).toEqual(["lg:tx:a"]);
  });

  it("reads more than 1000 known keys and writes nothing twice", async () => {
    const ids = Array.from({ length: 1200 }, (_, i) => `t${i}`);
    const { client, written } = fakeClient({
      transactions: ids.map((id) => move(id, daysBefore(1))),
      recorded: ids.map((id, i) => ({ id: i, dedupe_key: `lg:tx:${id}`, occurred_at: daysBefore(1) })),
    });
    expect(await projectTransactionActivity(client, "lg")).toBe(0);
    expect(written).toEqual([]);
  });
});
