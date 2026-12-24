/** The admin search says when its list was cut. */

import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { findSleeperAccounts, MAX_FOUND } from "./admin-accounts";

vi.mock("server-only", () => ({}));
vi.mock("./limit", () => ({ nextChangeAt: () => null }));
vi.mock("./resolve", () => ({ loadSavedUsernames: async () => new Map() }));

/** `matches` accounts match the email text. The search honors its limit. */
function client(matches: number) {
  const empty = Promise.resolve({ data: [], error: null });
  const query: Record<string, unknown> = { then: empty.then.bind(empty) };
  for (const step of ["select", "in", "order", "limit"]) query[step] = () => query;
  return {
    from: () => query,
    rpc: async (name: string, args: { p_limit?: number }) => ({
      data:
        name === "search_order_customers"
          ? Array.from({ length: Math.min(matches, args.p_limit ?? 20) }, (_, i) => ({ user_id: `u${i}` }))
          : [],
      error: null,
    }),
  } as unknown as SupabaseClient<Database>;
}

describe("findSleeperAccounts", () => {
  it("shows the first accounts and says there are more", async () => {
    const found = await findSleeperAccounts(client(MAX_FOUND + 5), "gmail");
    expect(found.entries).toHaveLength(MAX_FOUND);
    expect(found.more).toBe(true);
  });

  it("calls a list that fits exactly complete", async () => {
    const found = await findSleeperAccounts(client(MAX_FOUND), "gmail");
    expect(found.entries).toHaveLength(MAX_FOUND);
    expect(found.more).toBe(false);
  });
});
