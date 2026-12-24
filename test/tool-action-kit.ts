/**
 * Shared stand-ins for the characterization tests of the tool server actions
 * (FAAB, Who Should I Start, the trade calculator import).
 *
 * The tests mock at module boundaries (the Supabase clients, next/headers, the
 * rate-limit actor, Sleeper, the saved handle resolver, the on-demand sync) and
 * run the real action functions. Everything a mock is asked to do lands in one
 * ordered `events` list, which is how the order of validate, claim and work is
 * pinned.
 *
 * A vi.mock factory cannot see imports of its test file, so each factory loads
 * this module with a dynamic import and hands back one of the `mocks` below.
 */
import { vi, type Mock } from "vitest";

export type RecordedQuery = {
  table: string;
  select: string;
  filters: Array<[string, string, unknown]>;
  order: [string, unknown] | null;
  range: [number, number] | null;
};

type Row = Record<string, unknown>;

const impls = new Map<string, Mock>();

/** The configurable half of a named step: set its return value per test. */
export function fn(name: string): Mock {
  let impl = impls.get(name);
  if (!impl) {
    impl = vi.fn();
    impls.set(name, impl);
  }
  return impl;
}

/** The callable half: records the step name in `events`, then runs `fn(name)`. */
export function step(name: string) {
  const impl = fn(name);
  return (...args: unknown[]) => {
    kit.events.push(name);
    return impl(...args);
  };
}

function applyFilters(rows: Row[], q: RecordedQuery): Row[] {
  return rows.filter((row) =>
    q.filters.every(([op, column, value]) => {
      if (!(column in row)) return true;
      if (op === "eq") return row[column] === value;
      return (value as unknown[]).includes(row[column]);
    }),
  );
}

function from(table: string) {
  const q: RecordedQuery = {
    table,
    select: "",
    filters: [],
    order: null,
    range: null,
  };
  kit.queries.push(q);
  kit.events.push(`db:${table}`);
  const result = () => {
    const source = kit.tables[table];
    if (source instanceof Error) {
      return { data: null, error: { message: source.message } };
    }
    return { data: applyFilters(source ?? [], q), error: null };
  };
  const builder = {
    select(columns: string) {
      q.select = columns;
      return builder;
    },
    eq(column: string, value: unknown) {
      q.filters.push(["eq", column, value]);
      return builder;
    },
    in(column: string, value: unknown[]) {
      q.filters.push(["in", column, value]);
      return builder;
    },
    order(column: string, options: unknown) {
      q.order = [column, options];
      return builder;
    },
    range(start: number, end: number) {
      q.range = [start, end];
      return builder;
    },
    async maybeSingle() {
      const r = result();
      return { data: r.data?.[0] ?? null, error: r.error };
    },
    then<A, B>(
      resolve: (value: ReturnType<typeof result>) => A,
      reject?: (reason: unknown) => B,
    ) {
      return Promise.resolve(result()).then(resolve, reject);
    },
  };
  return builder;
}

const admin = {
  from,
  async rpc(name: string, args: Row) {
    kit.events.push(`rpc:${String(args.p_bucket)}`);
    kit.rpcCalls.push({ name, args });
    return kit.rpc;
  },
};

export const ACTOR_KEY = "user:member-1";

export const kit = {
  events: [] as string[],
  rpcCalls: [] as Array<{ name: string; args: Row }>,
  /** The URL of every Request handed to the rate-limit actor resolver. */
  actorUrls: [] as string[],
  queries: [] as RecordedQuery[],
  /** Rows per table, or an Error to make every read of that table fail. */
  tables: {} as Record<string, Row[] | Error>,
  /** What the rate-limit RPC answers. data true grants, false refuses. */
  rpc: { data: true as unknown, error: null as { message: string } | null },
  actorThrows: false,
  /** The signed-in account the session client reports, or null. */
  user: { id: "account-1" } as { id: string } | null,
  admin,
  reset() {
    kit.events.length = 0;
    kit.rpcCalls.length = 0;
    kit.actorUrls.length = 0;
    kit.queries.length = 0;
    kit.tables = {};
    kit.rpc = { data: true, error: null };
    kit.actorThrows = false;
    kit.user = { id: "account-1" };
    for (const impl of impls.values()) impl.mockReset();
  },
  /** The one claim made, as the RPC saw it. Fails when there was not exactly one. */
  onlyClaim() {
    if (kit.rpcCalls.length !== 1) {
      throw new Error(`expected one claim, saw ${kit.rpcCalls.length}`);
    }
    return kit.rpcCalls[0];
  },
  queriesOf(table: string) {
    return kit.queries.filter((q) => q.table === table);
  },
};

/** What the RPC must have been asked for a bucket at a limit, per 60 seconds. */
export function claimOf(bucket: string, max: number) {
  return {
    name: "try_claim_rate_limit",
    args: {
      p_bucket: bucket,
      p_key: ACTOR_KEY,
      p_max_requests: max,
      p_window_seconds: 60,
    },
  };
}

const sessionClient = {
  auth: {
    async getUser() {
      kit.events.push("session");
      return { data: { user: kit.user } };
    },
  },
};

export const mocks = {
  nextHeaders: {
    headers: async () => new Headers({ "x-real-ip": "203.0.113.9" }),
  },
  supabaseServer: {
    createAdminClient: () => admin,
    createClient: async () => sessionClient,
  },
  rateLimitActor: {
    resolveRateLimitActorKey: async (req: Request) => {
      kit.actorUrls.push(req.url);
      if (kit.actorThrows) throw new Error("no salt configured");
      return ACTOR_KEY;
    },
  },
  sleeper: {
    getSleeperUser: step("getSleeperUser"),
    getSleeperLeaguesOrNull: step("getSleeperLeaguesOrNull"),
    currentNflSeason: () => "2026",
  },
  handleResolve: {
    loadSavedSleeperHandle: step("loadSavedSleeperHandle"),
    ensureSleeperUserId: step("ensureSleeperUserId"),
  },
  onDemandSync: {
    syncLeagueOnDemand: step("syncLeagueOnDemand"),
    refreshStaleLeagues: step("refreshStaleLeagues"),
  },
  leagueCategory: {
    categorizeLeague: (league: { league_id: string }) =>
      `category-of-${league.league_id}`,
  },
};

/** A Sleeper league as the list call returns it, as far as the actions read. */
export function sleeperLeague(
  league_id: string,
  name: string,
  extra: Row = {},
) {
  return {
    league_id,
    name,
    season: "2026",
    avatar: null,
    total_rosters: 12,
    ...extra,
  };
}
