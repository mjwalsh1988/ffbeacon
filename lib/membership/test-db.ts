/**
 * An in-memory stand-in for the parts of the Supabase client the membership
 * code uses, for tests only. It keeps rows per table, applies filters, holds the
 * unique columns named below and can be told to fail a table's next operation.
 * `rpc` imitates grant_membership_period (migration 0401) and grant_comp_period
 * (migration 0402); each fails as a whole, writing nothing, when told to fail
 * itself or the insert into the periods.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

type Row = Record<string, unknown>;
type Failure = { code?: string; message: string };
export type Op = "select" | "insert" | "update" | "upsert" | "rpc";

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

/** Missing values sort last, as the database sorts them ascending. */
const compare = (sorts: Array<[string, boolean]>) => (a: Row, b: Row) => {
  for (const [column, ascending] of sorts) {
    const [x, y] = [read(a, column), read(b, column)] as Array<string | null | undefined>;
    if (x === y) continue;
    const order = x == null ? 1 : y == null ? -1 : x < y ? -1 : 1;
    return ascending ? order : -order;
  }
  return 0;
};

export function fakeDb(seed: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = structuredClone(seed);
  const failures: Array<{ table: string; op: Op; error: Failure }> = [];
  const log: Array<{ table: string; op: Op; value?: Row }> = [];
  let ids = 0;
  let writes = 0;

  /** The updated_at trigger, for the one table whose code reads it. */
  const stamp = (table: string): Row =>
    table === "membership_periods"
      ? { updated_at: new Date(Date.UTC(2100, 0, 1) + (writes += 1)).toISOString() }
      : {};
  const takeFailure = (table: string, op: Op): Failure | null => {
    const at = failures.findIndex((f) => f.table === table && f.op === op);
    return at >= 0 ? failures.splice(at, 1)[0].error : null;
  };

  function grantComp(rows: Row[], args: Row) {
    const at = (value: unknown) => Date.parse(value as string);
    const clash = rows.find(
      (r) =>
        r.user_id === args.p_user_id &&
        r.revoked_at == null &&
        at(r.starts_at) < at(args.p_ends_at) &&
        at(r.ends_at) > at(args.p_starts_at),
    );
    if (clash) return { data: { status: "overlap", period: { ...clash } }, error: null };
    const period: Row = {
      id: `membership_periods-${(ids += 1)}`,
      user_id: args.p_user_id,
      plan: "comp",
      starts_at: args.p_starts_at,
      ends_at: args.p_ends_at,
      season_year: args.p_season_year,
      source: "admin",
      order_id: null,
      subscription_id: null,
      revoked_at: null,
      revoked_reason: null,
      replaced_by_order_id: null,
      ...stamp("membership_periods"),
    };
    rows.push(period);
    return { data: { status: "granted", period: { ...period } }, error: null };
  }

  async function rpc(name: string, args: Row) {
    log.push({ table: name, op: "rpc", value: args });
    if (name !== "grant_membership_period" && name !== "grant_comp_period") {
      return { data: null, error: { message: `no function ${name}` } };
    }
    const error = takeFailure(name, "rpc") ?? takeFailure("membership_periods", "insert");
    if (error) return { data: null, error };

    const rows = (tables.membership_periods ??= []);
    if (name === "grant_comp_period") return grantComp(rows, args);
    const existing = rows.find((r) => r.order_id === args.p_order_id);
    if (existing) return { data: { status: "existing", period: { ...existing } }, error: null };

    const mine = rows.filter((r) => r.user_id === args.p_user_id);
    const updated = mine.flatMap((r) => (r.updated_at ? [r.updated_at as string] : [])).sort();
    if (mine.length !== args.p_basis_count || (updated.at(-1) ?? null) !== args.p_basis_updated_at) {
      return { data: { status: "stale" }, error: null };
    }

    const replaced = mine.filter((r) => (args.p_replaces as unknown[]).includes(r.id));
    const gone = replaced.filter(
      (r) => r.revoked_at != null && r.replaced_by_order_id !== args.p_order_id,
    );
    if (gone.length > 0) {
      const periodIds = gone.map((r) => r.id);
      return { data: { status: "replaced_elsewhere", periodIds }, error: null };
    }
    for (const row of replaced.filter((r) => r.revoked_at == null)) {
      Object.assign(row, stamp("membership_periods"), {
        revoked_at: args.p_revoked_at,
        revoked_reason: "upgrade",
        replaced_by_order_id: args.p_order_id,
      });
    }
    const period: Row = {
      id: `membership_periods-${(ids += 1)}`,
      user_id: args.p_user_id,
      plan: args.p_plan,
      starts_at: args.p_starts_at,
      ends_at: args.p_ends_at,
      season_year: args.p_season_year,
      source: "order",
      order_id: args.p_order_id,
      subscription_id: args.p_subscription_id,
      revoked_at: null,
      revoked_reason: null,
      replaced_by_order_id: null,
      ...stamp("membership_periods"),
    };
    rows.push(period);
    return { data: { status: "granted", period: { ...period } }, error: null };
  }

  function from(table: string) {
    const rows = (tables[table] ??= []);
    const filters: Array<(row: Row) => boolean> = [];
    let op: Op = "select";
    let value: Row = {};
    let head = false;
    let limit = Infinity;
    let start = 0;
    const sorts: Array<[string, boolean]> = [];

    const run = (): { data: Row[]; error: Failure | null; count: number } => {
      log.push({ table, op, value: op === "select" ? undefined : value });
      const failure = takeFailure(table, op);
      if (failure) return { data: [], error: failure, count: 0 };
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
        const row = { id: `${table}-${(ids += 1)}`, revoked_at: null, ...stamp(table), ...value };
        rows.push(row);
        return { data: [row], error: null, count: 1 };
      }
      const hit = rows.filter((row) => filters.every((f) => f(row)));
      if (op === "update") hit.forEach((row) => Object.assign(row, value, stamp(table)));
      const sorted = sorts.length ? [...hit].sort(compare(sorts)) : hit;
      const data = sorted.slice(start, start + limit).map((row) => ({ ...row }));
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
      gt: (c: string, v: string) => where((r) => read(r, c) != null && (read(r, c) as string) > v),
      gte: (c: string, v: string) => where((r) => read(r, c) != null && (read(r, c) as string) >= v),
      lte: (c: string, v: string) => where((r) => read(r, c) != null && (read(r, c) as string) <= v),
      order: (c: string, options?: { ascending?: boolean }) => (
        sorts.push([c, options?.ascending ?? true]),
        builder
      ),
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
    client: { from, rpc } as unknown as SupabaseClient<Database>,
    tables,
    log,
    failNext: (table: string, op: Op, error: Failure = { message: "boom" }) =>
      failures.push({ table, op, error }),
  };
}
