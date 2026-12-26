/** A failed bookmark read is kept apart from an empty list (audit 261). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadBookmarkState, readBookmarks, readBookmarksStrict } from "@/lib/bookmarks/load";

let answer: { data: unknown[] | null; error: { message: string } | null };
let user: { id: string } | null;
const query = {
  select: () => query,
  eq: () => query,
  order: () => query,
  limit: async () => answer,
};

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }) },
    from: () => query,
  }),
}));
let refusal: string | null;
vi.mock("@/lib/account-tracking/reader-access", () => ({ suspendedRefusal: async () => refusal }));
let barPreference: boolean | null;
vi.mock("@/lib/nav-viewer", () => ({
  getNavViewer: async () => ({ isAuthenticated: true, bookmarksBarEnabled: barPreference }),
}));
vi.mock("@/lib/device", () => ({ isHandheldRequest: async () => false }));

beforeEach(() => {
  user = { id: "u1" };
  refusal = null;
  barPreference = true;
  answer = { data: null, error: { message: "timeout" } };
});

describe("a failed read", () => {
  it("is null to the strict reader and empty to the quiet one", async () => {
    expect(await readBookmarksStrict()).toBeNull();
    expect(await readBookmarks()).toEqual([]);
  });

  it("is null when the reader cannot be identified", async () => {
    user = null;
    expect(await readBookmarksStrict()).toBeNull();
  });

  it("leaves the page state not loaded, so the browser asks again", async () => {
    expect((await loadBookmarkState()).bookmarks).toBeNull();
  });
});

it("a suspended account is not told it has none saved", async () => {
  refusal = "This account is suspended.";
  expect(await readBookmarksStrict()).toBeNull();
});

it("an unread bar preference draws no bar", async () => {
  barPreference = null;
  expect((await loadBookmarkState()).barEnabled).toBe(false);
});

it("an empty list is still an empty list", async () => {
  answer = { data: [], error: null };
  expect(await readBookmarksStrict()).toEqual([]);
});
