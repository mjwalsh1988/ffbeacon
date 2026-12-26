import { describe, expect, it, vi } from "vitest";
import { SnapshotReadError } from "./snapshot-read-error";

/** A failed read behind a permanent snapshot is an error, never "no rows". */

vi.mock("server-only", () => ({}));

import { pickValueFormatWithData, resolveAdpSnapshot, resolveHistoricalBoard } from "./history-lookup";

const failed = { data: null, error: { message: "timeout" } };
const format = { data: { id: "f1", slug: "ppr", display_name: "PPR" }, error: null };
const valueRows = {
  data: [{ player_id: "p1", value: 1, captured_at: "2026-09-01T00:00:00Z", players: { id: "p1", position: "QB", first_name: "A", last_name: "B", team: null, external_ids: null, draft_year: null, years_experience: null, birth_date: null } }],
  error: null,
};

function admin(results: Record<string, unknown>) {
  return {
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const name of ["select", "eq", "lte", "gt", "order", "limit", "range", "not"]) builder[name] = () => builder;
      builder.maybeSingle = async () => results[table];
      builder.then = (resolve: (v: unknown) => unknown) => resolve(results[table]);
      return builder;
    },
  } as unknown as Parameters<typeof resolveHistoricalBoard>[0];
}

const boardParams = { formatSlug: "ppr", targetIso: null, draftStartAtMs: null, rookieSeason: "2026" };

describe("history lookup reads", () => {
  it("throws on a failed format read", async () => {
    await expect(resolveHistoricalBoard(admin({ format_configs: failed }), boardParams)).rejects.toBeInstanceOf(SnapshotReadError);
  });

  it("throws on a failed pick value read", async () => {
    const db = admin({ format_configs: format, player_value_history: valueRows, draft_pick_values: failed });
    await expect(resolveHistoricalBoard(db, boardParams)).rejects.toBeInstanceOf(SnapshotReadError);
  });

  it("throws on a failed ADP date read", async () => {
    await expect(
      resolveAdpSnapshot(admin({ player_market_snapshots: failed }), { keyCandidates: ["ppr"], targetDate: "2026-09-01", completedAtMs: null, draftStartAtMs: null }),
    ).rejects.toBeInstanceOf(SnapshotReadError);
  });

  it("throws on a failed format list read", async () => {
    await expect(pickValueFormatWithData(admin({ format_configs: failed }), "ppr")).rejects.toBeInstanceOf(SnapshotReadError);
  });
});
