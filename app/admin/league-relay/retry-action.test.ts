import { describe, it, expect, vi, beforeEach } from "vitest";

const calls: Array<{ op: string; filters: Array<[string, unknown]> }> = [];
let row: Record<string, unknown> | null = null;

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: vi.fn(async () => ({ userId: "u" })) }));
vi.mock("@/lib/sleeper", () => ({}));
vi.mock("@/lib/league-pulse", () => ({}));
vi.mock("@/lib/league-relay/preview", () => ({}));
vi.mock("@/lib/league-relay/relay", () => ({}));
vi.mock("@/lib/league-relay/settings", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => {
      const call = { op: "select", filters: [] as Array<[string, unknown]> };
      const query: unknown = new Proxy(
        {},
        {
          get: (_target, name: string) => {
            if (name === "then") {
              return (ok: (v: unknown) => unknown) => Promise.resolve({ error: null }).then(ok);
            }
            if (name === "maybeSingle") return async () => ({ data: row, error: null });
            return (...args: unknown[]) => {
              if (name === "delete") {
                call.op = "delete";
                calls.push(call);
              }
              if (name === "eq") call.filters.push([args[0] as string, args[1]]);
              return query;
            };
          },
        },
      );
      return query;
    },
  }),
}));

import { requireAdmin } from "@/lib/admin-auth";
import { retryRelayPostAction } from "./actions";

const ID = "11111111-1111-1111-1111-111111111111";

beforeEach(() => {
  calls.length = 0;
});

describe("retryRelayPostAction", () => {
  it("deletes a digest's covered rows before the failed digest row", async () => {
    row = { id: ID, league_id: "lg", dedupe_key: "waiver-digest:lg:t1", status: "error" };
    expect((await retryRelayPostAction(ID)).ok).toBe(true);
    expect(requireAdmin).toHaveBeenCalled();
    expect(calls.map((c) => c.filters)).toEqual([
      [
        ["league_id", "lg"],
        ["status", "skipped"],
        ["error", "Covered by the run digest (waiver-digest:lg:t1)."],
      ],
      [
        ["id", ID],
        ["status", "error"],
      ],
    ]);
  });

  it("refuses a row that did not fail", async () => {
    row = { id: ID, league_id: "lg", dedupe_key: "trade:lg:t1", status: "posted" };
    expect((await retryRelayPostAction(ID)).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });
});
