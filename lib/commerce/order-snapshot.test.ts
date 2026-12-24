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

const member = vi.hoisted(() => ({ value: { kind: "none" } as unknown }));
const customer = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/league-blueprint/choices-store", () => ({
  loadMemberChoices: async () => member.value,
  readCustomerChoices: customer.read,
  loadChoiceOptions: async () => ({
    isDynasty: true,
    players: [{ id: "a", label: "Ann (WR)", rosterId: 3, teamName: "Team" }],
    picks: [],
    teams: [],
    positions: [],
  }),
  loadLeftoverNames: async () => ({}),
}));

import { EMPTY_CHOICES } from "@/lib/league-blueprint/choices";
import { buildTeamReviewContext } from "./context";
import {
  loadOrderBlueprintView,
  loadOrderChoices,
  saveOrderBlueprintView,
  saveOrderChoices,
  saveOrderChoicesForCustomer,
} from "./order-snapshot";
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
  it("keeps the view and its status label off the context, and returns the view separately", async () => {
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

describe("saveOrderChoices", () => {
  const save = async (value: unknown, result: Result = { error: null }) => {
    member.value = value;
    const { client, writes } = fakeClient(result);
    await saveOrderChoices(client, "order-1", { id: "row" } as never, 3);
    return writes;
  };
  const choices = { ...EMPTY_CHOICES, neverTradePlayerIds: ["a"], direction: "rebuild" };

  it("keeps the customer's choices in words, and leaves the plan copy alone", async () => {
    expect(await save({ kind: "ready", userId: "u", choices, passedKeys: [] })).toEqual([
      {
        table: "order_admin_snapshots",
        row: {
          order_id: "order-1",
          game_plan_choices: [
            { title: "Players I will not trade", items: ["Ann (WR)"] },
            { title: "My direction", items: ["I am rebuilding"] },
          ],
        },
      },
    ]);
  });

  it("writes nothing for a team that is not theirs, or with nothing set", async () => {
    expect(await save({ kind: "none" })).toEqual([]);
    expect(await save({ kind: "ready", userId: "u", choices: EMPTY_CHOICES, passedKeys: [] })).toEqual([]);
  });

  it("notes a failure for the admin only, without throwing", async () => {
    for (const writes of [
      await save({ kind: "failed", userId: "u" }),
      await save({ kind: "ready", userId: "u", choices, passedKeys: [] }, { error: { message: "no" } }),
    ]) {
      expect(writes.at(-1)).toMatchObject({ table: "order_events", row: { visible_to_customer: false } });
    }
  });

  it("keeps the named customer's choices on an order the admin sets up", async () => {
    // The admin's own session would answer this; it must not be asked.
    member.value = { kind: "ready", userId: "admin", choices: { ...EMPTY_CHOICES, wantPositions: ["QB"] }, passedKeys: [] };
    const run = async () => {
      const { client, writes } = fakeClient({ error: null });
      await saveOrderChoicesForCustomer(client, "order-1", { id: "row" } as never, 3, "customer-1");
      return writes;
    };
    customer.read.mockResolvedValue({ choices, passes: 0 });
    expect((await run())[0].row.game_plan_choices).toEqual([
      { title: "Players I will not trade", items: ["Ann (WR)"] },
      { title: "My direction", items: ["I am rebuilding"] },
    ]);
    expect(customer.read).toHaveBeenCalledWith(expect.anything(), { id: "row" }, 3, "customer-1");
    customer.read.mockResolvedValue(null);
    expect(await run()).toEqual([]);
    customer.read.mockRejectedValue(new Error("down"));
    expect((await run())[0]).toMatchObject({ table: "order_events", row: { visible_to_customer: false } });
  });

  it("reads back what was stored, and tells a failed read from none", async () => {
    const stored = [{ title: "My direction", items: ["I am competing"] }];
    expect(await loadOrderChoices(fakeClient({ data: { game_plan_choices: stored }, error: null }).client, "o")).toEqual(stored);
    expect(await loadOrderChoices(fakeClient({ data: null, error: null }).client, "o")).toBeNull();
    expect(await loadOrderChoices(fakeClient({ error: { message: "no" } }).client, "o")).toBe("unavailable");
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

  it("tells a failed read from no copy, and still uses the legacy field", async () => {
    const { client } = fakeClient({ error: { message: "down" } });
    expect(await loadOrderBlueprintView(client, "order-1")).toBe("unavailable");
    expect(await loadOrderBlueprintView(client, "order-1", legacy)).toBe(legacy);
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
