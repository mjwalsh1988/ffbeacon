import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteSource } from "./actions";

const SOURCE = "11111111-1111-4111-8111-111111111111";

const db = vi.hoisted(() => ({
  counted: { count: 0, error: null } as {
    count: number | null;
    error: { message: string } | null;
  },
  read: vi.fn(),
  filter: vi.fn(),
  remove: vi.fn(),
  removeError: null as { message: string } | null,
  requireAdmin: vi.fn(async () => ({ userId: "admin" })),
}));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: db.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select: (columns: string, options: unknown) => {
        db.read(table, columns, options);
        return {
          eq: async (column: string, id: string) => {
            db.filter(column, id);
            return db.counted;
          },
        };
      },
      delete: () => ({
        eq: async (column: string, id: string) => {
          db.remove(table, column, id);
          return { error: db.removeError };
        },
      }),
    }),
  }),
}));

const UNCHECKED =
  "Could not check whether this source has Relays, so it was not deleted. Try again.";

describe("deleteSource", () => {
  beforeEach(() => {
    db.counted = { count: 0, error: null };
    db.removeError = null;
    db.read.mockClear();
    db.filter.mockClear();
    db.remove.mockClear();
    db.requireAdmin.mockClear();
  });

  it("deletes a source with exactly zero Relays", async () => {
    expect(await deleteSource(SOURCE)).toEqual({ ok: true });
    expect(db.requireAdmin).toHaveBeenCalledTimes(1);
    expect(db.read).toHaveBeenCalledWith(
      "relays",
      "id, news_ingestions!relays_ingestion_id_fkey!inner(source_id)",
      { count: "exact", head: true },
    );
    expect(db.filter).toHaveBeenCalledWith("news_ingestions.source_id", SOURCE);
    expect(db.remove).toHaveBeenCalledWith("news_sources", "id", SOURCE);
  });

  it.each([
    [1, "1 Relay came from it, and deleting it would remove that published page."],
    [12, "12 Relays came from it, and deleting it would remove those published pages."],
  ])("refuses a source with %i Relays", async (count, sentence) => {
    db.counted = { count, error: null };
    expect(await deleteSource(SOURCE)).toEqual({
      ok: false,
      error: `This source was not deleted. ${sentence} Use Deactivate instead.`,
    });
    expect(db.remove).not.toHaveBeenCalled();
  });

  it("refuses when the count read fails", async () => {
    db.counted = { count: 0, error: { message: "timeout" } };
    expect(await deleteSource(SOURCE)).toEqual({ ok: false, error: UNCHECKED });
    expect(db.remove).not.toHaveBeenCalled();
  });

  it("refuses when the count is missing", async () => {
    db.counted = { count: null, error: null };
    expect(await deleteSource(SOURCE)).toEqual({ ok: false, error: UNCHECKED });
    expect(db.remove).not.toHaveBeenCalled();
  });

  it("says a failed delete in plain words and logs the database message", async () => {
    db.removeError = { message: "violates constraint" };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await deleteSource(SOURCE)).toEqual({
      ok: false,
      error: "The source could not be deleted. Try again.",
    });
    expect(log).toHaveBeenCalledWith("deleteSource failed:", "violates constraint");
    log.mockRestore();
  });

  it("refuses an id that is not a uuid before any query", async () => {
    expect(await deleteSource("nope")).toEqual({
      ok: false,
      error: "That source was not found.",
    });
    expect(db.read).not.toHaveBeenCalled();
    expect(db.remove).not.toHaveBeenCalled();
  });
});
