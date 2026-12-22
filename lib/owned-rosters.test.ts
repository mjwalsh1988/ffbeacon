import { describe, expect, it } from "vitest";
import { fetchOwnedRosters } from "@/lib/owned-rosters";

type Row = {
  id: string;
  league_id: string;
  sleeper_roster_id: number;
  owner_user_id: string | null;
  co_owners: string[];
};

const PAGE_CAP = 1000;

/** A rosters table that filters, orders by id and caps every page like PostgREST. */
function client(rows: Row[], opts: { fail?: "owner" | "co-owner" } = {}) {
  const containsArgs: unknown[] = [];
  const supabase = {
    from: () => {
      const tests: ((r: Row) => boolean)[] = [];
      let mode: "owner" | "co-owner" = "owner";
      let from = 0;
      let to = Number.MAX_SAFE_INTEGER;
      const chain = {
        select: () => chain,
        order: () => chain,
        eq: (_c: string, v: string) => (tests.push((r) => r.owner_user_id === v), chain),
        contains: (_c: string, v: unknown) => {
          containsArgs.push(v);
          mode = "co-owner";
          const ids = JSON.parse(String(v)) as string[];
          tests.push((r) => ids.every((id) => r.co_owners.includes(id)));
          return chain;
        },
        in: (_c: string, v: string[]) => (tests.push((r) => v.includes(r.league_id)), chain),
        range: (a: number, b: number) => ((from = a), (to = b), chain),
        then: (resolve: (value: unknown) => unknown) => {
          if (opts.fail === mode) return resolve({ data: null, error: { message: "down" } });
          const data = rows
            .filter((r) => tests.every((t) => t(r)))
            .sort((a, b) => a.id.localeCompare(b.id))
            .slice(from, Math.min(to + 1, from + PAGE_CAP));
          return resolve({ data, error: null });
        },
      };
      return chain;
    },
  } as unknown as Parameters<typeof fetchOwnedRosters>[0];
  return { supabase, containsArgs };
}

const roster = (
  id: string,
  league: string,
  owner: string | null,
  co: string[] = [],
  slot = 1,
): Row => ({
  id,
  league_id: league,
  sleeper_roster_id: slot,
  owner_user_id: owner,
  co_owners: co,
});

const ids = (rows: { id: string }[]) => rows.map((r) => r.id).sort();

describe("fetchOwnedRosters", () => {
  it("returns owned and co-owned rosters, each once", async () => {
    const { supabase, containsArgs } = client([
      roster("a", "L1", "me"),
      roster("b", "L2", "other", ["me"]),
      roster("c", "L3", "me", ["me"]),
      roster("d", "L4", "other", ["someone"]),
    ]);
    const out = await fetchOwnedRosters(supabase, { sleeperUserId: "me", label: "t" });
    expect(ids(out)).toEqual(["a", "b", "c"]);
    // A JS array here would be sent as a Postgres array literal and rejected.
    expect(containsArgs).toEqual(['["me"]']);
  });

  it("keeps one roster per league, the owned one first", async () => {
    const { supabase } = client([
      roster("a", "L1", "other", ["me"], 1),
      roster("b", "L1", "me", [], 8),
    ]);
    const out = await fetchOwnedRosters(supabase, { sleeperUserId: "me", label: "t" });
    expect(ids(out)).toEqual(["b"]);
  });

  it("stays within the leagues given", async () => {
    const { supabase } = client([roster("a", "L1", "me"), roster("b", "L2", "x", ["me"])]);
    const out = await fetchOwnedRosters(supabase, {
      sleeperUserId: "me",
      leagueRowIds: ["L2"],
      label: "t",
    });
    expect(ids(out)).toEqual(["b"]);
  });

  it("reads past the 1,000 row cap on both reads", async () => {
    const rows = [
      ...Array.from({ length: 1100 }, (_, i) => roster(`o${i}`, `LO${i}`, "me")),
      ...Array.from({ length: 1050 }, (_, i) => roster(`c${i}`, `LC${i}`, "x", ["me"])),
    ];
    const { supabase } = client(rows);
    const out = await fetchOwnedRosters(supabase, { sleeperUserId: "me", label: "t" });
    expect(out).toHaveLength(2150);
  });

  it.each(["owner", "co-owner"] as const)("throws when the %s read fails", async (fail) => {
    const { supabase } = client([roster("a", "L1", "me")], { fail });
    await expect(fetchOwnedRosters(supabase, { sleeperUserId: "me", label: "t" })).rejects.toThrow(
      "down",
    );
  });

  it("reads nothing for an empty id", async () => {
    const { supabase } = client([roster("a", "L1", "")]);
    expect(await fetchOwnedRosters(supabase, { sleeperUserId: "", label: "t" })).toEqual([]);
  });
});
