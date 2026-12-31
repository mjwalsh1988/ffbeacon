import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { resolveHistoricalBoard } from "./history-lookup";

const TARGET = "2026-05-01T00:00:00.000Z";

type Pick = { season: number; round: number; pick_position: string; value: number; captured_at: string };
const pick = (value: number, captured_at: string): Pick => ({
  season: 2027,
  round: 1,
  pick_position: "mid",
  value,
  captured_at,
});

/** A draft_pick_values fake that applies the date filters and the order. */
function admin(picks: Pick[], failFirstPickRead = false) {
  let pickReads = 0;
  return {
    from(table: string) {
      let lte: string | null = null;
      let gt: string | null = null;
      let ascending = true;
      let ordered = false;
      const chain: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "limit", "range", "lt", "gte", "not"]) {
        chain[m] = () => chain;
      }
      chain.lte = (column: string, v: string) => {
        if (column === "captured_at") lte = v;
        return chain;
      };
      chain.gt = (column: string, v: string) => {
        if (column === "captured_at") gt = v;
        return chain;
      };
      chain.order = (column: string, o?: { ascending?: boolean }) => {
        if (column === "captured_at" && !ordered) {
          ordered = true;
          ascending = o?.ascending !== false;
        }
        return chain;
      };
      const answer = () => {
        if (table === "format_configs") {
          return { data: { id: "f1", slug: "dynasty-ppr-sflex", display_name: "Dynasty SF" }, error: null };
        }
        if (table === "draft_pick_values") {
          pickReads += 1;
          if (failFirstPickRead && pickReads === 1) return { data: null, error: { message: "down" } };
          const rows = picks
            .filter((p) => (lte === null || p.captured_at <= lte) && (gt === null || p.captured_at > gt))
            .sort((a, b) =>
              ascending
                ? a.captured_at.localeCompare(b.captured_at)
                : b.captured_at.localeCompare(a.captured_at),
            );
          return { data: rows, error: null };
        }
        return {
          data: [
            {
              player_id: "p1",
              value: 100,
              captured_at: "2026-06-13T00:00:00.000Z",
              players: {
                id: "p1",
                first_name: "A",
                last_name: "B",
                position: "WR",
                team: null,
                external_ids: {},
                years_experience: 1,
                draft_year: 2025,
                birth_date: null,
              },
            },
          ],
          error: null,
        };
      };
      chain.maybeSingle = async () => answer();
      chain.then = (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) =>
        Promise.resolve(answer()).then(ok, no);
      return chain;
    },
  } as never;
}

const run = (client: never) =>
  resolveHistoricalBoard(client, {
    formatSlug: "dynasty-ppr-sflex",
    targetIso: TARGET,
    draftStartAtMs: null,
    rookieSeason: "2026",
  });

const value = async (picks: Pick[]) =>
  JSON.stringify((await run(admin(picks)))?.pickValues);

describe("resolveHistoricalBoard pick values", () => {
  const june = pick(5629, "2026-06-13T00:00:00.000Z");
  const december = pick(4644, "2026-12-24T00:00:00.000Z");

  it("takes the earliest capture after a draft that predates every capture", async () => {
    const out = await value([december, june]);
    expect(out).toContain("5629");
    expect(out).not.toContain("4644");
  });

  it("still takes the latest capture at or before the draft", async () => {
    const out = await value([pick(1111, "2026-03-01T00:00:00.000Z"), pick(2222, "2026-04-01T00:00:00.000Z"), june]);
    expect(out).toContain("2222");
    expect(out).not.toContain("5629");
  });

  it("throws when the first pick read fails", async () => {
    await expect(run(admin([june], true))).rejects.toThrow();
  });
});
