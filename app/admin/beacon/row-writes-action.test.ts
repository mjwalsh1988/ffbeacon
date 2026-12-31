import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

/** A write that changed nothing is not a success, and a second "set value" is said. */

let db = fakeDb();
const rpc = vi.fn(async () => ({ data: null, error: null as { message: string } | null }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({ from: (t: string) => db.client.from(t as never), rpc }),
}));

const actions = await import("./actions");

beforeEach(() => {
  db = fakeDb();
  rpc.mockClear();
});

describe("a row that is gone", () => {
  it.each([
    ["weight", () => actions.updateSignalWeight("x", { weight: "1", isEnabled: true })],
    ["source", () => actions.toggleSource("x", true)],
    ["format name", () => actions.updateFormatDisplayName("x", "Name")],
    ["manual signal", () => actions.setManualSignalActive("x", false)],
  ])("reports the %s as not changed", async (_name, call) => {
    expect((await call()).ok).toBe(false);
  });
});

describe("toggleSource", () => {
  it("changes nothing when the default check fails", async () => {
    db = fakeDb({ source_registry: [{ slug: "a", is_default: true, is_active: true }] });
    db.failNext("source_registry", "select");
    expect((await actions.toggleSource("a", false)).ok).toBe(false);
    expect(db.tables.source_registry[0].is_active).toBe(true);
  });
});

describe("moveSource", () => {
  it("moves through one database function and passes its error on", async () => {
    expect(await actions.moveSource("a", "up")).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("move_source", { target_slug: "a", move_up: true });
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Unknown source." } });
    expect(await actions.moveSource("a", "down")).toEqual({ ok: false, error: "Unknown source." });
  });
});

describe("createManualSignal", () => {
  const set = (formatConfigId: string | null, pickPositions: string[] | null = null) =>
    actions.createManualSignal({
      target: pickPositions ? "pick" : "player",
      playerId: pickPositions ? null : "p1",
      pickSeason: pickPositions ? 2027 : null,
      pickRound: pickPositions ? 1 : null,
      pickPositions,
      formatConfigId,
      adjustmentType: "set_value",
      magnitude: 100,
      silent: false,
      reason: "",
      decayDays: null,
    });
  const old = (row: Record<string, unknown>) =>
    fakeDb({
      beacon_manual_signals: [
        {
          is_active: true,
          adjustment_type: "set_value",
          target: "player",
          player_id: "p1",
          format_config_id: null,
          pick_position: null,
          expires_at: null,
          ...row,
        },
      ],
    });
  const warned = async (call: ReturnType<typeof set>) => {
    const result = await call;
    return result.ok && result.warning !== undefined;
  };

  it("warns when an all-formats signal covers the new one", async () => {
    db = old({});
    expect(await warned(set("f1"))).toBe(true);
  });

  it("does not warn for another format or an expired signal", async () => {
    db = old({ format_config_id: "f2" });
    expect(await warned(set("f1"))).toBe(false);
    db = old({ expires_at: "2000-01-01T00:00:00Z" });
    expect(await warned(set("f1"))).toBe(false);
  });

  it("warns for picks only where the slots meet", async () => {
    const pick = { target: "pick", pick_season: 2027, pick_round: 1, pick_position: "early" };
    db = old(pick);
    expect(await warned(set(null, ["early"]))).toBe(true);
    db = old(pick);
    expect(await warned(set(null, ["late"]))).toBe(false);
  });

  it("says when the check could not be read", async () => {
    db = old({});
    db.failNext("beacon_manual_signals", "select");
    expect(await warned(set(null))).toBe(true);
  });
});
