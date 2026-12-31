import { describe, expect, it } from "vitest";
import { pruneVisitorHashes } from "./visitor-hash-retention";

type Call = [string, ...unknown[]];

function database(results: Record<string, { count?: number; error?: { message: string } }>) {
  const calls: Call[] = [];
  const from = (table: string) => {
    const chain = new Proxy(
      {},
      {
        get: (_, method: string) => {
          if (method === "then") {
            return (done: (value: unknown) => void) =>
              done({ count: results[table]?.count ?? 0, error: results[table]?.error ?? null });
          }
          return (...args: unknown[]) => {
            calls.push([`${table}.${method}`, ...args]);
            return chain;
          };
        },
      },
    );
    return chain;
  };
  return { admin: { from } as unknown as Parameters<typeof pruneVisitorHashes>[0], calls };
}

const NOW = new Date("2026-12-31T00:00:00Z");
const CUTOFF = "2026-12-01T00:00:00.000Z";

describe("pruneVisitorHashes", () => {
  it("blanks only the hash on old rounds and deletes old sync rows", async () => {
    const { admin, calls } = database({
      signal_scout_rounds: { count: 25 },
      league_sync_attempts: { count: 1117 },
    });
    expect(await pruneVisitorHashes(admin, NOW)).toBe(1142);
    expect(calls).toEqual([
      ["signal_scout_rounds.update", { ip_hash: null }, { count: "exact" }],
      ["signal_scout_rounds.not", "ip_hash", "is", null],
      ["signal_scout_rounds.lt", "started_at", CUTOFF],
      ["league_sync_attempts.delete", { count: "exact" }],
      ["league_sync_attempts.lt", "claimed_at", CUTOFF],
    ]);
  });

  it.each(["signal_scout_rounds", "league_sync_attempts"])("throws when %s fails", async (table) => {
    const { admin } = database({ [table]: { error: { message: "down" } } });
    await expect(pruneVisitorHashes(admin, NOW)).rejects.toThrow(`${table}: down`);
  });
});
