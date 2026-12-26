/** A failed preference read is not "bar on" (audit 261). */
import { describe, expect, it, vi } from "vitest";
import { getNavViewer } from "@/lib/nav-viewer";

let prefs: { data: { bookmarks_bar_enabled: boolean } | null; error: { message: string } | null };
const query = { select: () => query, eq: () => query, maybeSingle: async () => prefs };

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => query,
  }),
}));
vi.mock("@/lib/account-tracking/suspension", () => ({ isAccountSuspended: async () => false }));
vi.mock("next/server", () => ({ after: () => {} }));

describe("the bookmark bar preference", () => {
  it.each([
    ["a failed read", { data: null, error: { message: "timeout" } }, null],
    ["no row yet", { data: null, error: null }, true],
    ["a saved off", { data: { bookmarks_bar_enabled: false }, error: null }, false],
  ])("after %s", async (_, answer, expected) => {
    prefs = answer;
    expect((await getNavViewer()).bookmarksBarEnabled).toBe(expected);
  });
});
