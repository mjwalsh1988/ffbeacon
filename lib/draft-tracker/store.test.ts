/**
 * A read that failed is not "no drafts", "no picks" or "not found".
 */
import { describe, expect, it, vi } from "vitest";
import { listTrackers, loadTracker } from "./store";

const ID = "11111111-1111-4111-8111-111111111111";
const ROW = {
  id: ID,
  name: "Kitchen table",
  format_config_id: "f1",
  order_by: "value",
  tracking_mode: "mine",
  team_count: 12,
  my_team_slot: 0,
  team_names: [],
  status: "active",
  created_at: "2026-12-26T00:00:00Z",
  updated_at: "2026-12-26T00:00:00Z",
  format_configs: { slug: "redraft-ppr", display_name: "Redraft PPR" },
};

type Failing = "user_draft_trackers" | "user_draft_tracker_picks" | "user_draft_tracker_pick_counts";

function client(failing: Failing | null, found = true) {
  return {
    from(table: string) {
      const answer = (single: boolean) => {
        if (table === failing) return { data: null, error: { message: "down" } };
        if (table === "user_draft_trackers") {
          return { data: single ? (found ? ROW : null) : [ROW], error: null };
        }
        return { data: [], error: null };
      };
      const query: Record<string, unknown> = {
        maybeSingle: async () => answer(true),
        then: (done: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
          Promise.resolve(answer(false)).then(done, fail),
      };
      for (const key of ["select", "eq", "order", "range"]) query[key] = () => query;
      return query;
    },
  } as never;
}

vi.spyOn(console, "error").mockImplementation(() => {});

describe("draft tracker reads", () => {
  it("throws when the draft cannot be read", async () => {
    await expect(loadTracker(client("user_draft_trackers"), ID)).rejects.toThrow("down");
  });

  it("throws when the picks cannot be read", async () => {
    await expect(loadTracker(client("user_draft_tracker_picks"), ID)).rejects.toThrow("down");
  });

  it("still answers null for a draft that is not there or an id that is not one", async () => {
    expect(await loadTracker(client(null, false), ID)).toBeNull();
    expect(await loadTracker(client("user_draft_trackers"), "nope")).toBeNull();
  });

  it("throws when the list cannot be read", async () => {
    await expect(listTrackers(client("user_draft_trackers"), "u1")).rejects.toThrow("down");
  });

  it("gives null counts, not zero, when only the counts fail", async () => {
    const [draft] = await listTrackers(client("user_draft_tracker_pick_counts"), "u1");
    expect(draft.pickCount).toBeNull();
    expect(draft.myPickCount).toBeNull();
  });

  it("gives zero for a draft with no picks when the counts were read", async () => {
    const [draft] = await listTrackers(client(null), "u1");
    expect(draft.pickCount).toBe(0);
  });
});
