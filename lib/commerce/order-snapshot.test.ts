import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const VIEW = vi.hoisted(() => ({
  standing: { overall: 6.4, status: { label: "Contender" } },
  header: { record: { wins: 5, losses: 2, ties: 0 } },
}));

vi.mock("@/lib/power-pulse/load", () => ({
  loadRosters: async () => [{ sleeperRosterId: 3, teamName: "Team", ownerHandle: "owner" }],
}));
vi.mock("@/lib/league-format-resolution", () => ({
  resolveLeagueContext: async () => ({
    coverage: "full",
    formatSlug: "dynasty-sf",
    formatDisplay: "Dynasty SF",
    sourceSlug: "ffbeacon",
    sourceDisplay: "FF Beacon",
  }),
}));
vi.mock("@/lib/league-blueprint/cache", () => ({
  readCachedBlueprint: async () => ({
    generatedAt: "2026-12-01T00:00:00Z",
    modelVersion: 4,
    view: VIEW,
  }),
}));

import { buildTeamReviewContext } from "./context";
import { loadOrderBlueprintView, saveOrderBlueprintView } from "./order-snapshot";
import { splitBlueprintView } from "./split-context";
import type { BlueprintView } from "@/lib/league-blueprint/types";
import type { LeagueCoreRow } from "@/lib/league-pulse";

const view = VIEW as unknown as BlueprintView;
const legacy = { legacy: true } as unknown as BlueprintView;

type Result = { data?: unknown; error: { message: string } | null };

function fakeClient(result: Result) {
  const writes: { table: string; row: Record<string, unknown> }[] = [];
  const client = {
    from: (table: string) => ({
      upsert: async (row: Record<string, unknown>) => {
        writes.push({ table, row });
        return result;
      },
      insert: async (row: Record<string, unknown>) => {
        writes.push({ table, row });
        return { error: null };
      },
      select: () => ({ eq: () => ({ maybeSingle: async () => result }) }),
    }),
  };
  return { writes, client: client as unknown as Parameters<typeof saveOrderBlueprintView>[0] };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("buildTeamReviewContext", () => {
  it("keeps the view off the context and returns it separately", async () => {
    const league = { id: "row", sleeper_league_id: "1", name: "L", season: 2026, total_rosters: 12 };
    const built = await buildTeamReviewContext(
      fakeClient({ error: null }).client,
      league as unknown as LeagueCoreRow,
      3,
      "ffbeacon",
    );
    expect(built?.blueprintView).toBe(view);
    expect(built?.context.blueprint).toEqual({
      generatedAt: "2026-12-01T00:00:00Z",
      overall: 6.4,
      statusLabel: "Contender",
      modelVersion: 4,
    });
  });
});

describe("saveOrderBlueprintView", () => {
  it("writes the view for the order", async () => {
    const { client, writes } = fakeClient({ error: null });
    await saveOrderBlueprintView(client, "order-1", view);
    expect(writes).toEqual([
      { table: "order_admin_snapshots", row: { order_id: "order-1", blueprint_view: view } },
    ]);
  });

  it("writes nothing when there was no Game Plan", async () => {
    const { client, writes } = fakeClient({ error: null });
    await saveOrderBlueprintView(client, "order-1", null);
    expect(writes).toEqual([]);
  });

  it("notes a failed write for the admin only, without throwing", async () => {
    const { client, writes } = fakeClient({ error: { message: "no" } });
    await saveOrderBlueprintView(client, "order-1", view);
    expect(writes[1]).toMatchObject({
      table: "order_events",
      row: { order_id: "order-1", visible_to_customer: false },
    });
  });

  it("is called by both order actions", () => {
    const app = path.join(__dirname, "..", "..", "app");
    for (const file of [["actions", "commerce.ts"], ["admin", "orders", "actions.ts"]]) {
      const src = readFileSync(path.join(app, ...file), "utf8");
      expect(src).toContain("await saveOrderBlueprintView(admin, order.id, blueprintView);");
    }
  });
});

describe("loadOrderBlueprintView", () => {
  it("prefers the stored copy", async () => {
    const { client } = fakeClient({ data: { blueprint_view: view }, error: null });
    expect(await loadOrderBlueprintView(client, "order-1", legacy)).toBe(view);
  });

  it("falls back to the legacy field, then null", async () => {
    const { client } = fakeClient({ data: null, error: null });
    expect(await loadOrderBlueprintView(client, "order-1", legacy)).toBe(legacy);
    expect(await loadOrderBlueprintView(client, "order-1")).toBeNull();
  });
});

describe("splitBlueprintView", () => {
  const context = { teamName: "Team", blueprint: { overall: 6.4, view: { a: 1 } } };

  it("removes only the view", () => {
    expect(splitBlueprintView(context)).toEqual({
      context: { teamName: "Team", blueprint: { overall: 6.4 } },
      view: { a: 1 },
    });
  });

  it("finds nothing to move the second time, or on other orders", () => {
    expect(splitBlueprintView(splitBlueprintView(context)?.context)).toBeNull();
    expect(splitBlueprintView({ blueprint: null })).toBeNull();
    expect(splitBlueprintView({ kind: "trade-review" })).toBeNull();
    expect(splitBlueprintView(null)).toBeNull();
  });
});
