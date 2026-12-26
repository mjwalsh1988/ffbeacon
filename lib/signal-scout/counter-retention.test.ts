import { describe, expect, it } from "vitest";
import {
  pruneScoutActivityCounters,
  SCOUT_COUNTER_BATCH,
  SCOUT_COUNTER_RETENTION_DAYS,
} from "./counter-retention";

type Row = { game_date: string; identity_key: string; action: string };
type Filter = (row: Row) => boolean;

/** An in-memory table: filters, key order, range with the 1000 row cap, delete. */
function makeAdmin(initial: Row[], options: { failDelete?: boolean; failAfter?: number } = {}) {
  let rows = [...initial];
  const deletes: number[] = [];
  const cutoffs: string[] = [];
  const builder = (kind: "select" | "delete") => {
    const filters: Filter[] = [];
    let range: [number, number] | null = null;
    const run = () => {
      const hit = rows.filter((r) => filters.every((f) => f(r)));
      if (kind === "delete") {
        if (options.failDelete || deletes.length === options.failAfter) return { count: null, error: { message: "boom" } };
        rows = rows.filter((r) => !hit.includes(r));
        deletes.push(hit.length);
        return { count: hit.length, error: null };
      }
      const key = (r: Row) => `${r.game_date}|${r.identity_key}|${r.action}`;
      hit.sort((a, b) => (key(a) < key(b) ? -1 : 1));
      const [from, to] = range ?? [0, 999];
      return { data: hit.slice(from, Math.min(to + 1, from + 1000)), error: null };
    };
    const chain = {
      lt: (col: keyof Row, v: string) => {
        cutoffs.push(v);
        filters.push((r) => r[col] < v);
        return chain;
      },
      lte: (col: keyof Row, v: string) => (filters.push((r) => r[col] <= v), chain),
      eq: (col: keyof Row, v: string) => (filters.push((r) => r[col] === v), chain),
      order: () => chain,
      range: (from: number, to: number) => ((range = [from, to]), chain),
      then: (resolve: (value: ReturnType<typeof run>) => unknown) => resolve(run()),
    };
    return chain;
  };
  const admin = {
    from: () => ({ select: () => builder("select"), delete: () => builder("delete") }),
  } as unknown as Parameters<typeof pruneScoutActivityCounters>[0];
  return { admin, deletes, cutoffs, remaining: () => rows };
}

const rowsFor = (date: string, n: number): Row[] =>
  Array.from({ length: n }, (_, i) => ({
    game_date: date,
    identity_key: `guest:${String(i).padStart(6, "0")}`,
    action: "search",
  }));

// 02:00 UTC on Dec 26 is still Dec 25 in New York, so the cutoff is Dec 17.
const now = new Date("2026-12-26T02:00:00Z");
const later = () => Date.now() + 60_000;

describe("pruneScoutActivityCounters", () => {
  it("deletes only rows older than 8 Eastern days", async () => {
    const t = makeAdmin([...rowsFor("2026-12-16", 4), ...rowsFor("2026-12-17", 2)]);
    expect(await pruneScoutActivityCounters(t.admin, { deadlineMs: later(), now })).toEqual({
      deleted: 4,
      finished: true,
    });
    expect(t.cutoffs).toContain("2026-12-17");
    expect(t.remaining()).toHaveLength(2);
  });

  it("works through a large backlog in bounded batches", async () => {
    const t = makeAdmin([...rowsFor("2026-12-01", 3000), ...rowsFor("2026-12-02", 9000)]);
    const result = await pruneScoutActivityCounters(t.admin, { deadlineMs: later(), now });
    expect(result).toEqual({ deleted: 12_000, finished: true });
    expect(Math.max(...t.deletes)).toBeLessThanOrEqual(SCOUT_COUNTER_BATCH);
    expect(t.remaining()).toHaveLength(0);
  });

  it("stops at the deadline and leaves the rest for the next run", async () => {
    const t = makeAdmin(rowsFor("2026-12-01", 10));
    expect(await pruneScoutActivityCounters(t.admin, { deadlineMs: Date.now() - 1, now })).toEqual({
      deleted: 0,
      finished: false,
    });
    expect(t.remaining()).toHaveLength(10);
  });

  it("keeps more days than the admin integrity page reads", () => {
    expect(SCOUT_COUNTER_RETENTION_DAYS).toBeGreaterThan(7);
  });

  it("says how many rows went before a later batch failed", async () => {
    // Two deletes per batch, so the third one opens the second batch.
    const t = makeAdmin(rowsFor("2026-12-01", 12_000), { failAfter: 2 });
    await expect(pruneScoutActivityCounters(t.admin, { deadlineMs: later(), now })).rejects.toThrow(
      "boom (after 5000 rows deleted)",
    );
  });

  it("throws on a failed delete", async () => {
    const t = makeAdmin(rowsFor("2026-12-01", 1), { failDelete: true });
    await expect(pruneScoutActivityCounters(t.admin, { deadlineMs: later() })).rejects.toThrow("boom");
  });
});
