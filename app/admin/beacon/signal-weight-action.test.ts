import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

let db = fakeDb();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db.client }));

const { updateSignalWeight } = await import("./actions");

const save = (weight: string) => updateSignalWeight("w1", { weight, isEnabled: false });

beforeEach(() => {
  db = fakeDb({ beacon_signal_weights: [{ id: "w1", weight: 1.5, is_enabled: true }] });
});

describe("updateSignalWeight", () => {
  it.each(["", "   "])("refuses a blank weight %j and saves nothing", async (weight) => {
    expect(await save(weight)).toEqual({ ok: false, error: "Enter a weight." });
    expect(db.tables.beacon_signal_weights[0]).toMatchObject({ weight: 1.5, is_enabled: true });
  });

  it.each(["abc", "-1", "Infinity"])("refuses %j and saves nothing", async (weight) => {
    expect(await save(weight)).toEqual({
      ok: false,
      error: "The weight must be a number, 0 or higher.",
    });
    expect(db.tables.beacon_signal_weights[0]).toMatchObject({ weight: 1.5, is_enabled: true });
  });

  it.each([["0", 0], ["2.25", 2.25]])("saves a typed %j as a number", async (weight, stored) => {
    expect(await save(weight)).toEqual({ ok: true });
    expect(db.tables.beacon_signal_weights[0]).toMatchObject({ weight: stored, is_enabled: false });
  });
});
