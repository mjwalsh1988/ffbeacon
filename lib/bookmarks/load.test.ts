import { describe, expect, it, vi } from "vitest";
import { readBookmarks } from "@/lib/bookmarks/load";

const from = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from,
  }),
}));
vi.mock("@/lib/account-tracking/reader-access", () => ({
  suspendedRefusal: async () => "This account is suspended.",
}));

describe("readBookmarks", () => {
  it("is empty for a suspended account, with no read", async () => {
    expect(await readBookmarks()).toEqual([]);
    expect(from).not.toHaveBeenCalled();
  });
});
