/**
 * A list that cannot be read is not an empty list (audit 261), and a write that
 * succeeded is never reported as failed because the follow-up read did.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Bookmark } from "@/lib/bookmarks/types";

const ID = "00000000-0000-4000-8000-000000000001";
const row: Bookmark = { id: ID, path: "/tools/faab", label: "FAAB", sortOrder: 0, imageUrl: null };

/** What each read answers, in order; the last one repeats. */
let reads: (Bookmark[] | null)[] = [];
let preferenceError = false;
const upsert = vi.fn(async () => ({ error: null }));
const updates = vi.fn();

const scoped = () => ({ eq: () => ({ eq: () => ({ select: async () => ({ data: [{}], error: null }) }) }) });
const client = {
  auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
  from: (table: string) => {
    if (table === "user_preferences") {
      return {
        upsert,
        select: () => ({
          eq: () => ({
            maybeSingle: async () =>
              preferenceError
                ? { data: null, error: { message: "no" } }
                : { data: { bookmarks_bar_enabled: false }, error: null },
          }),
        }),
      };
    }
    return {
      upsert,
      delete: scoped,
      update: (patch: unknown) => {
        updates(patch);
        return scoped();
      },
    };
  },
};

vi.mock("@/lib/supabase/server", () => ({ createClient: async () => client }));
vi.mock("@/lib/bookmarks/load", () => ({
  readBookmarksStrict: async () => (reads.length > 1 ? reads.shift() : reads[0]),
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => null }));

import {
  addBookmark,
  deleteBookmark,
  listBookmarks,
  moveBookmark,
  renameBookmark,
  setBookmarkBarEnabled,
} from "./bookmarks";

beforeEach(() => {
  reads = [null];
  preferenceError = false;
  upsert.mockClear();
  updates.mockClear();
});

describe("when the list cannot be read", () => {
  it("listing says it could not be loaded", async () => {
    expect(await listBookmarks()).toEqual({
      ok: false,
      error: "Your bookmarks could not be loaded. Please try again.",
    });
  });

  it("adding writes nothing", async () => {
    expect(await addBookmark("/tools/faab", "FAAB")).toEqual({
      ok: false,
      error: "Could not save that bookmark. Please try again.",
    });
    expect(upsert).not.toHaveBeenCalled();
  });

  it("moving does not say the bookmark is gone", async () => {
    expect(await moveBookmark(ID, "later")).toEqual({
      ok: false,
      error: "Could not reorder your bookmarks. Please try again.",
    });
  });
});

describe("when only the follow-up read fails", () => {
  it("a removal is still a removal, with no positions rewritten", async () => {
    expect(await deleteBookmark(ID)).toEqual({ ok: true, bookmarks: null, barEnabled: false });
    expect(updates).not.toHaveBeenCalled();
  });

  it("a rename is still a rename", async () => {
    expect(await renameBookmark(ID, "Bids")).toEqual({ ok: true, bookmarks: null, barEnabled: false });
  });

  it("an add is still an add", async () => {
    reads = [[], null];
    expect(await addBookmark("/tools/faab", "FAAB")).toEqual({
      ok: true,
      bookmarks: null,
      barEnabled: false,
      created: true,
    });
  });

  it("the bar setting is what was just saved", async () => {
    preferenceError = true;
    expect(await setBookmarkBarEnabled(false)).toEqual({ ok: true, bookmarks: null, barEnabled: false });
  });
});

it("an unread bar preference is not reported as on", async () => {
  reads = [[row]];
  preferenceError = true;
  expect(await listBookmarks()).toEqual({ ok: true, bookmarks: [row], barEnabled: null });
});
