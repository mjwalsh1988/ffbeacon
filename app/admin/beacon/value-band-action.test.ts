import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "@/lib/membership/test-db";

let db = fakeDb();

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => db.client }));

const { upsertValueBand } = await import("./actions");

const save = (floor: string, ceiling: string) =>
  upsertValueBand({ position: "WR", formatConfigId: null, floor, ceiling });

beforeEach(() => {
  db = fakeDb();
});

describe("upsertValueBand", () => {
  it.each([
    ["", ""],
    [" ", "100"],
    ["1", ""],
    ["a", "100"],
    ["0", "0"],
    ["100", "50"],
    ["1", "10"],
    ["-1", "0"],
    ["0", "249"],
    ["0.5", "10000"],
    ["0", "10001"],
    ["0", "1e9"],
  ])("refuses floor %j and ceiling %j", async (floor, ceiling) => {
    expect((await save(floor, ceiling)).ok).toBe(false);
    expect(db.log).toEqual([]);
  });

  it("refuses a position that has no band", async () => {
    const result = await upsertValueBand({ position: "XX", formatConfigId: null, floor: "0", ceiling: "10000" });
    expect(result.ok).toBe(false);
    expect(db.log).toEqual([]);
  });

  it("accepts every width that is live", async () => {
    for (const [floor, ceiling] of [["0", "250"], ["0", "1500"], ["1", "10000"]]) {
      expect(await save(floor, ceiling)).toEqual({ ok: true });
    }
  });

  describe("a floor the nightly run would refuse", () => {
    const seeded = (atFloor: number) => {
      const ids = Array.from({ length: 40 }, (_, i) => `p${i}`);
      return fakeDb({
        source_registry: [{ slug: "ffbeacon", supported_format_slugs: ["dynasty-ppr-std", "dynasty-ppr-tep"] }],
        format_configs: [
          { id: "base", slug: "dynasty-ppr-std" },
          { id: "copy", slug: "dynasty-ppr-tep" },
        ],
        players: ids.map((id) => ({ id, position: "WR" })),
        player_value_history: ids.map((id, i) => ({
          player_id: id,
          source: "ffbeacon",
          format_config_id: "base",
          captured_at: "2026-12-25T09:30:00Z",
          value: i < atFloor ? 100 : 5000,
        })),
      });
    };

    it("is refused with the board and the count", async () => {
      db = seeded(30);
      const result = await save("114", "10000");
      expect(result).toMatchObject({
        ok: false,
        error: expect.stringContaining("dynasty-ppr-std WR (30 of 40)"),
      });
      expect(db.tables.beacon_value_bands).toEqual([]);
    });

    it("is saved when half or fewer would be there, or on a copied board", async () => {
      db = seeded(20);
      expect(await save("114", "10000")).toEqual({ ok: true });
      db = seeded(30);
      expect(
        await upsertValueBand({ position: "WR", formatConfigId: "copy", floor: "114", ceiling: "10000" }),
      ).toEqual({ ok: true });
    });

    it("saves nothing when the values cannot be read", async () => {
      db = seeded(0);
      db.failNext("player_value_history", "select");
      expect(await save("114", "10000")).toMatchObject({ ok: false });
      expect(db.tables.beacon_value_bands).toEqual([]);
    });
  });

  it("stores a real band as numbers", async () => {
    expect(await save("1", "10000")).toEqual({ ok: true });
    expect(db.tables.beacon_value_bands[0]).toMatchObject({ floor: 1, ceiling: 10000 });
  });
});
