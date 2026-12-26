/**
 * Reordering a full bookmark list (audit 346): the 40 limit is a before insert
 * trigger, which an upsert fires, so positions are written with plain updates.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/lib/bookmarks/types";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
let bookmarks: Bookmark[];
const updates: { id: unknown; userId: unknown; position: number }[] = [];
let failUpdate = false;
const upsert = vi.fn(async () => ({ error: { message: "bookmark limit reached" } }));

const client = {
  auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
  from: (table: string) => {
    if (table === "user_preferences") {
      return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) };
    }
    return {
      upsert,
      delete: () => ({
        eq: () => ({ eq: () => ({ select: async () => ({ data: [{}], error: null }) }) }),
      }),
      update: (patch: { sort_order: number }) => ({
        eq: (_: string, rowId: unknown) => ({
          eq: async (__: string, userId: unknown) => {
            if (failUpdate) return { error: { message: "no" } };
            updates.push({ id: rowId, userId, position: patch.sort_order });
            return { error: null };
          },
        }),
      }),
    };
  },
};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => client }));
vi.mock("@/lib/bookmarks/load", () => ({ readBookmarksStrict: async () => bookmarks }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));

import { deleteBookmark, moveBookmark } from "./bookmarks";

beforeEach(() => {
  failUpdate = false;
  updates.length = 0;
  upsert.mockClear();
  bookmarks = Array.from({ length: 40 }, (_, i) => ({
    id: id(i + 1),
    path: `/p${i}`,
    label: `P${i}`,
    sortOrder: i,
  })) as Bookmark[];
});

describe("moving a bookmark in a full list", () => {
  it("updates the two that swapped and never inserts", async () => {
    expect(await moveBookmark(id(2), "earlier")).toMatchObject({ ok: true });
    expect(updates).toEqual([
      { id: id(2), userId: "me", position: 0 },
      { id: id(1), userId: "me", position: 1 },
    ]);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("says so when an update fails", async () => {
    failUpdate = true;
    expect(await moveBookmark(id(2), "earlier")).toEqual({
      ok: false,
      error: "Could not reorder your bookmarks. Please try again.",
    });
  });
});

describe("removing the first of a full list", () => {
  it("moves every later bookmark up, past one batch", async () => {
    bookmarks = bookmarks.slice(1);
    expect(await deleteBookmark(id(1))).toMatchObject({ ok: true });
    expect(updates).toHaveLength(39);
    expect(updates.map((u) => u.position)).toEqual(Array.from({ length: 39 }, (_, i) => i));
  });
});
