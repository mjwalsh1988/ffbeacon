/**
 * A failed ownership read is not "that draft is not yours".
 */
import { describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ answer: { data: null as unknown, error: null as unknown } }));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));
vi.mock("@/lib/source", () => ({ getActiveFormats: async () => [] }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => {
      const query: Record<string, unknown> = { maybeSingle: async () => db.answer };
      for (const key of ["select", "eq"]) query[key] = () => query;
      return query;
    },
  }),
}));

import { deleteTracker, recordPick } from "./actions";

const ID = "11111111-1111-4111-8111-111111111111";

describe("draft tracker actions", () => {
  it("says the write did not save when the draft cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.answer = { data: null, error: { message: "down" } };

    const failed = { ok: false, error: "That did not save. Try again." };
    expect(await recordPick(ID, ID, null)).toEqual(failed);
    expect(await deleteTracker(ID)).toEqual(failed);
  });

  it("keeps the refusal for a draft that is not the reader's", async () => {
    db.answer = { data: null, error: null };

    expect(await recordPick(ID, ID, null)).toEqual({
      ok: false,
      error: "That draft is not yours to change.",
    });
    expect(await deleteTracker(ID)).toEqual({
      ok: false,
      error: "That draft is not yours to delete.",
    });
  });
});
