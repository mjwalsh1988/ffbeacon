/**
 * An in-memory stand-in for the parts of the Supabase client the membership
 * code uses, for tests only. It keeps rows per table, applies filters, holds the
 * unique columns named below and can be told to fail a table's next operation.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

type Row = Record<string, unknown>;
type Failure = { code?: string; message: string };
export type Op = "select" | "insert" | "update" | "upsert";

const UNIQUE: Record<string, string[]> = {
  membership_periods: ["order_id"],
  coupons: ["code", "source_order_id"],
  orders: ["stripe_invoice_id"],
  membership_subscriptions: ["origin_order_id", "stripe_subscription_id"],
};

/** Unique only while the row's status is live, as the partial index has it. */
const LIVE_UNIQUE: Record<string, string> = { membership_subscriptions: "user_id" };
const LIVE = ["pending", "active", "past_due"];

const COMPOSITE: Record<string, string[]> = { stripe_customers: ["user_id", "livemode"] };

/** `a`, or `a->>b` into a json column. */
function read(row: Row, column: string): unknown {
  const [head, key] = column.split("->>");
  if (!key) return row[head];
  return (row[head] as Row | null | undefined)?.[key];
}

export function fakeDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = structuredClone(seed);
  const failures: Array<{ table: string; op: Op; error: Failure }> = [];
  const log: Array<{ table: string; op: Op; value?: Row }> = [];
  let ids = 0;

  function from(table: string) {
    const rows = (tables[table] ??= []);
    const filters: Array<(row: Row) => boolean> = [];
    let op: Op = "select";
    let value: Row = {};
    let head = false;
    let limit = Infinity;
    let start = 0;

    const run = (): { data: Row[]; error: Failure | null; count: number } => {
      log.push({ table, op, value: op === "select" ? undefined : value });
      const at = failures.findIndex((f) => f.table === table && f.op === op);
      if (at >= 0) {
        const [{ error }] = failures.splice(at, 1);
        return { data: [], error, count: 0 };
      }
      if (op === "insert" || op === "upsert") {
        const live = LIVE_UNIQUE[table];
        const both = COMPOSITE[table];
        const clash =
          (UNIQUE[table] ?? []).some(
            (c) => value[c] != null && rows.some((r) => r[c] === value[c]),
          ) ||
          (live !== undefined &&
            LIVE.includes(value.status as string) &&
            rows.some((r) => r[live] === value[live] && LIVE.includes(r.status as string))) ||
          (both !== undefined && rows.some((r) => both.every((c) => r[c] === value[c])));
        if (clash) return { data: [], error: { code: "23505", message: "duplicate" }, count: 0 };
        const row = { id: `${table}-${(ids += 1)}`, revoked_at: null, ...value };
        rows.push(row);
        return { data: [row], error: null, count: 1 };
      }
      const hit = rows.filter((row) => filters.every((f) => f(row)));
      if (op === "update") hit.forEach((row) => Object.assign(row, value));
      const data = hit.slice(start, start + limit).map((row) => ({ ...row }));
      return { data: head ? [] : data, error: null, count: hit.length };
    };
    const one = (required: boolean) => {
      const { data, error } = run();
      if (error) return { data: null, error };
      if (required && !data[0]) return { data: null, error: { message: "no row" } };
      return { data: data[0] ?? null, error: null };
    };
    const where = (f: (row: Row) => boolean) => {
      filters.push(f);
      return builder;
    };

    const builder = {
      select: (_columns?: string, options?: { head?: boolean }) => {
        head = options?.head ?? head;
        return builder;
      },
      insert: (v: Row) => ((op = "insert"), (value = v), builder),
      upsert: (v: Row) => ((op = "upsert"), (value = v), builder),
      update: (v: Row) => ((op = "update"), (value = v), builder),
      eq: (c: string, v: unknown) => where((r) => read(r, c) === v),
      neq: (c: string, v: unknown) => where((r) => read(r, c) !== v),
      is: (c: string, v: unknown) => where((r) => (read(r, c) ?? null) === v),
      in: (c: string, v: unknown[]) => where((r) => v.includes(read(r, c))),
      not: (c: string, _operator: string, v: unknown) => where((r) => (read(r, c) ?? null) !== v),
      or: () => builder,
      gt: () => builder,
      order: () => builder,
      limit: (n: number) => ((limit = n), builder),
      range: (a: number, b: number) => ((start = a), (limit = b - a + 1), builder),
      maybeSingle: async () => one(false),
      single: async () => one(true),
      then: (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return builder;
  }

  return {
    client: { from } as unknown as SupabaseClient<Database>,
    tables,
    log,
    failNext: (table: string, op: Op, error: Failure = { message: "boom" }) =>
      failures.push({ table, op, error }),
  };
}
