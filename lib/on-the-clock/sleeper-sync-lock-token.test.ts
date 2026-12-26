import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The 15 second sync lock can run out under a slow Sleeper read, so a second run
 * starts. The older run must then write nothing: it may not delete the newer
 * run's picks, lower the pick count, start the cooldown or free the newer lock.
 */

vi.mock("server-only", () => ({}));

const sleeper = vi.hoisted(() => ({
  getSleeperDraft: vi.fn(),
  getSleeperDraftAutopickers: vi.fn(async () => null),
  getSleeperDraftPicksOrNull: vi.fn(),
  lookupSleeperLeague: vi.fn(),
  getSleeperLeagueUsersOrNull: vi.fn(),
  getSleeperRostersOrNull: vi.fn(),
  getSleeperTradedPicksOrNull: vi.fn(),
}));
vi.mock("@/lib/sleeper", () => sleeper);
vi.mock("@/lib/players/sleeper-map", () => ({ mapSleeperToPlayerIds: vi.fn(async () => new Map()) }));
const ledger = vi.hoisted(() => ({ recordDraftSelections: vi.fn(async () => undefined) }));
vi.mock("@/lib/draft-selections", () => ledger);
vi.mock("./pick-observations", () => ({ recordPickObservations: vi.fn(async () => undefined) }));
vi.mock("./format-detect", () => ({
  ffbeaconFormatCandidates: vi.fn(async () => []),
  detectLeagueFormat: vi.fn(() => null),
}));

import { performDraftSync } from "./sleeper-sync";

/**
 * The two tables and four functions of migration 0422, in memory. `token` null
 * stands for a database without that migration.
 */
function database(withToken: boolean) {
  const state = {
    claims: 0,
    token: null as string | null,
    locked: false,
    cooldownStarted: false,
    pickCount: 0,
    picks: new Set<number>(),
    released: 0,
  };
  const current = (token: unknown) => token === undefined || token === state.token;

  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === "claim_on_the_clock_sync") {
      state.claims += 1;
      state.locked = true;
      state.token = withToken ? `token-${state.claims}` : null;
      const row = { claimed: true, last_synced_at: null, cooldown_remaining_seconds: 0, locked_by_other: false };
      return { data: [withToken ? { ...row, lock_token: state.token } : row], error: null };
    }
    if (name === "write_on_the_clock_picks") {
      if (args.p_token !== state.token) return { data: false, error: null };
      for (const p of args.p_picks as { pick_no: number }[]) state.picks.add(p.pick_no);
      for (const n of [...state.picks]) if (n > (args.p_highest_pick_no as number)) state.picks.delete(n);
      return { data: true, error: null };
    }
    if (name === "complete_on_the_clock_sync" && current(args.p_token)) {
      state.locked = false;
      state.cooldownStarted = true;
      state.pickCount = args.p_pick_count as number;
    }
    if (name === "release_on_the_clock_sync" && current(args.p_token)) {
      state.locked = false;
      state.released += 1;
    }
    return { data: null, error: null };
  });

  const from = (table: string) => ({
    // Both the prior pick count and the cache read at the end.
    select: () => ({
      eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
    }),
    upsert: async (row: unknown) => {
      if (table === "on_the_clock_pick_cache") {
        for (const p of row as { pick_no: number }[]) state.picks.add(p.pick_no);
      } else {
        state.pickCount = (row as { pick_count: number }).pick_count;
      }
      return { error: null };
    },
    delete: () => ({
      eq: () => ({
        gt: async (_column: string, highest: number) => {
          for (const n of [...state.picks]) if (n > highest) state.picks.delete(n);
          return { error: null };
        },
      }),
    }),
    update: (row: { pick_count: number }) => ({
      eq: () => ({
        filter: (_column: string, _op: string, token: string) => ({
          select: async () => {
            if (token !== state.token) return { data: [], error: null };
            state.pickCount = row.pick_count;
            return { data: [{ sleeper_draft_id: "123456" }], error: null };
          },
        }),
      }),
    }),
  });

  return { state, rpc, admin: { rpc, from } as unknown as Parameters<typeof performDraftSync>[0] };
}

const params = { draftId: "123456", leagueId: "999", season: "2026", cooldownSeconds: 30, lockSeconds: 15 };

const board = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ pick_no: i + 1, player_id: String(100 + i) }));

beforeEach(() => {
  vi.clearAllMocks();
  sleeper.getSleeperDraft.mockResolvedValue({
    draft_id: "123456",
    league_id: "999",
    season: "2026",
    status: "drafting",
  });
  sleeper.lookupSleeperLeague.mockResolvedValue({ status: "found", league: { league_id: "999" } });
  sleeper.getSleeperLeagueUsersOrNull.mockResolvedValue([]);
  sleeper.getSleeperRostersOrNull.mockResolvedValue([]);
  sleeper.getSleeperTradedPicksOrNull.mockResolvedValue([]);
});

/** Starts a run with a 3 pick board, then lets a second run save 5 before it answers. */
async function overtaken(db: ReturnType<typeof database>, olderAnswer: unknown) {
  let answerOlder!: (value: unknown) => void;
  sleeper.getSleeperDraftPicksOrNull
    .mockImplementationOnce(() => new Promise((resolve) => (answerOlder = resolve)))
    .mockResolvedValueOnce(board(5));
  const older = performDraftSync(db.admin, params);
  await vi.waitFor(() => expect(sleeper.getSleeperDraftPicksOrNull).toHaveBeenCalledTimes(1));
  const newer = await performDraftSync(db.admin, params);
  ledger.recordDraftSelections.mockClear();
  db.rpc.mockClear();
  answerOlder(olderAnswer);
  return { newer, older: await older };
}

describe("performDraftSync, a run whose lock was claimed again", () => {
  it("leaves the newer run's picks and pick count alone", async () => {
    const db = database(true);
    const { newer, older } = await overtaken(db, board(3));
    expect(newer.status).toBe("synced");
    expect(older.status).toBe("synced-by-other");
    expect([...db.state.picks]).toEqual([1, 2, 3, 4, 5]);
    expect(db.state.pickCount).toBe(5);
    expect(ledger.recordDraftSelections).not.toHaveBeenCalled();
    expect(db.rpc.mock.calls.map((c) => c[0])).not.toContain("complete_on_the_clock_sync");
  });

  it("does not free the newer run's lock when the older run fails", async () => {
    const db = database(true);
    let answerNewer!: (value: unknown) => void;
    let answerOlder!: (value: unknown) => void;
    sleeper.getSleeperDraftPicksOrNull
      .mockImplementationOnce(() => new Promise((resolve) => (answerOlder = resolve)))
      .mockImplementationOnce(() => new Promise((resolve) => (answerNewer = resolve)));
    const older = performDraftSync(db.admin, params);
    await vi.waitFor(() => expect(sleeper.getSleeperDraftPicksOrNull).toHaveBeenCalledTimes(1));
    const newer = performDraftSync(db.admin, params);
    await vi.waitFor(() => expect(sleeper.getSleeperDraftPicksOrNull).toHaveBeenCalledTimes(2));
    answerOlder(null);
    expect((await older).status).toBe("error");
    expect(db.state.locked).toBe(true);
    expect(db.state.released).toBe(0);
    answerNewer(board(2));
    expect((await newer).status).toBe("synced");
    expect(db.state.locked).toBe(false);
  });

  it("saves and completes a run that still holds the lock, reverted picks included", async () => {
    const db = database(true);
    db.state.picks = new Set([1, 2, 3, 4]);
    sleeper.getSleeperDraftPicksOrNull.mockResolvedValue(board(2));
    expect((await performDraftSync(db.admin, params)).status).toBe("synced");
    expect([...db.state.picks]).toEqual([1, 2]);
    expect(db.state.pickCount).toBe(2);
    expect(db.state.cooldownStarted).toBe(true);
  });

  it("still syncs against a database that has no token yet, sending no new arguments", async () => {
    const db = database(false);
    sleeper.getSleeperDraftPicksOrNull.mockResolvedValue(board(2));
    expect((await performDraftSync(db.admin, params)).status).toBe("synced");
    expect([...db.state.picks]).toEqual([1, 2]);
    expect(db.state.pickCount).toBe(2);
    const names = db.rpc.mock.calls.map((c) => c[0]);
    expect(names).not.toContain("write_on_the_clock_picks");
    for (const [, args] of db.rpc.mock.calls) expect(args).not.toHaveProperty("p_token");
  });
});

describe("migration 0422", () => {
  const sql = readFileSync(join(process.cwd(), "supabase/migrations/0422_on_the_clock_sync_lock_token.sql"), "utf8");

  it("checks the token under a row lock before writing picks", () => {
    const body = sql.slice(sql.indexOf("function public.write_on_the_clock_picks("));
    const check = body.indexOf("and sync_token = p_token\n      for update;");
    expect(check).toBeGreaterThan(0);
    expect(check).toBeLessThan(body.indexOf("insert into public.on_the_clock_pick_cache"));
    expect(check).toBeLessThan(body.indexOf("delete from public.on_the_clock_pick_cache"));
  });

  it.each(["complete_on_the_clock_sync", "release_on_the_clock_sync"])("guards %s by the token", (name) => {
    const body = sql.slice(sql.indexOf(`create function public.${name}(`));
    expect(body.slice(0, body.indexOf("$$;"))).toContain("(p_token is null or sync_token = p_token)");
  });

  it("leaves every function to the service role", () => {
    for (const signature of [
      "claim_on_the_clock_sync(text, text, text, int, int)",
      "write_on_the_clock_picks(text, uuid, jsonb, int)",
      "complete_on_the_clock_sync(text, int, text, uuid)",
      "release_on_the_clock_sync(text, uuid)",
    ]) {
      expect(sql).toContain(`revoke all on function public.${signature} from public, anon, authenticated;`);
      expect(sql).toContain(`grant execute on function public.${signature} to service_role;`);
    }
  });
});
