import { beforeEach, describe, expect, it, vi } from "vitest";

/** Clearing a version deletes by the version, and only after a real read of the live one. */

const read = vi.hoisted(() => vi.fn());
const deletes = vi.hoisted(() => [] as Array<[string, string, string]>);
const failing = vi.hoisted(() => new Set<string>());
const revalidate = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: revalidate }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/manager-pulse/settings", () => ({ readManagerPulseSettingsForEdit: read }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      delete: () => ({
        eq: async (column: string, value: string) => {
          deletes.push([table, column, value]);
          if (failing.has(table)) return { error: { message: "timeout" }, count: null };
          return { error: null, count: 2500 };
        },
      }),
    }),
  }),
}));

const { invalidateModelVersionCacheAction } = await import("./actions");

beforeEach(() => {
  deletes.length = 0;
  failing.clear();
  revalidate.mockClear();
  read.mockResolvedValue({ ok: true, settings: { modelVersion: "v2" } });
});

describe("invalidateModelVersionCacheAction", () => {
  it("deletes every row of the version and counts past 1,000", async () => {
    expect(await invalidateModelVersionCacheAction("v1")).toEqual({
      ok: true,
      reportsDeleted: 2500,
      tendenciesDeleted: 2500,
    });
    expect(deletes).toEqual([
      ["manager_pulse_cache", "model_version", "v1"],
      ["manager_pulse_tendencies", "model_version", "v1"],
    ]);
  });

  it("says what was cleared when the second delete fails", async () => {
    failing.add("manager_pulse_tendencies");
    expect(await invalidateModelVersionCacheAction("v1")).toEqual({
      ok: false,
      error: "2500 report rows were cleared, but the tendency rows were not. Try again.",
    });
    expect(revalidate).toHaveBeenCalledWith("/admin/manager-pulse/cache");
  });

  it("refuses the live version", async () => {
    expect((await invalidateModelVersionCacheAction("v2")).ok).toBe(false);
    expect(deletes).toEqual([]);
  });

  it("deletes nothing when the live version cannot be read", async () => {
    read.mockResolvedValue({ ok: false });
    expect((await invalidateModelVersionCacheAction("v1")).ok).toBe(false);
    expect(deletes).toEqual([]);
  });
});
