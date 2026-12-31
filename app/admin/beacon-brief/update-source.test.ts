import { beforeEach, describe, expect, it, vi } from "vitest";
import { updateSource } from "./actions";

// Saving a source clears its bookmark only when the handle changes.

const db = vi.hoisted(() => ({
  current: { data: { handle: "AdamSchefter" }, error: null } as {
    data: { handle: string } | null;
    error: { message: string } | null;
  },
  updates: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => db.current }) }),
      update: (values: Record<string, unknown>) => ({
        eq: async () => {
          db.updates.push(values);
          return { error: null };
        },
      }),
    }),
  }),
}));

beforeEach(() => {
  db.current = { data: { handle: "AdamSchefter" }, error: null };
  db.updates = [];
});

describe("updateSource", () => {
  it.each(["AdamSchefter", "@adamschefter"])("keeps the bookmark for the same handle, %s", async (handle) => {
    expect(await updateSource("s", "New label", handle)).toEqual({ ok: true });
    expect(db.updates[0]).not.toHaveProperty("last_cursor");
    expect(db.updates[0]).not.toHaveProperty("external_account_id");
  });

  it("clears the bookmark and account id for a new handle", async () => {
    await updateSource("s", "Label", "RapSheet");
    expect(db.updates[0]).toMatchObject({ handle: "RapSheet", last_cursor: null, external_account_id: null });
  });

  it.each([
    ["the read fails", { data: null, error: { message: "timeout" } }],
    ["the source is gone", { data: null, error: null }],
  ])("saves nothing when %s", async (_name, current) => {
    db.current = current;
    expect(await updateSource("s", "Label", "RapSheet")).toMatchObject({ ok: false });
    expect(db.updates).toEqual([]);
  });
});
