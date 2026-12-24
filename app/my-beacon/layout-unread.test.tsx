/** The layout tells the rail when the saved Sleeper account could not be read. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ fails: false }));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/account-tracking/reader-access", () => ({ readerAccess: async () => ({ state: "active", userId: "u1" }) }));
vi.mock("@/lib/source", () => ({ getActiveFormats: async () => [], getAvailableSources: async () => [] }));
vi.mock("@/lib/preferences", () => ({
  resolveFormatSlug: async () => ({ slug: null }),
  resolveSourceSlug: async () => ({ slug: null }),
}));
vi.mock("@/lib/supabase/server", () => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null }), count: 0 };
  return { createClient: async () => ({ from: () => q, auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) } }) };
});
vi.mock("@/lib/sleeper-handle/resolve", () => ({
  loadSavedSleeperHandle: async (_client: unknown, options?: { onReadFailed: () => void }) => {
    if (m.fails) options?.onReadFailed();
    return null;
  },
}));

import Layout from "./layout";

const tree = async () => JSON.stringify(await Layout({ children: null }));

beforeEach(() => {
  m.fails = false;
});

describe("the My Beacon account summary", () => {
  it("carries a failed read, and only then", async () => {
    expect(await tree()).not.toContain("sleeperUnread");
    m.fails = true;
    expect(await tree()).toContain('"sleeperUnread":true');
  });
});
