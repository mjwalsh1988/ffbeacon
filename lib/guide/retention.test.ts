/** Only closed questions and messages past 12 months go, counted first. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { deleteExpiredSubmissions } from "./retention";

type Call = { method: string; args: unknown[] };

function fake(count: number | null, deleteError: string | null = null) {
  const queries: Call[][] = [];
  const admin = {
    from: () => {
      const calls: Call[] = [];
      queries.push(calls);
      const builder: Record<string, unknown> = {
        then: (resolve: (v: unknown) => void) => {
          const isDelete = calls.some((c) => c.method === "delete");
          resolve(
            isDelete
              ? { count: deleteError ? null : count, error: deleteError && { message: deleteError } }
              : { count, error: count === null ? { message: "down" } : null },
          );
        },
      };
      for (const method of ["select", "delete", "eq", "in", "or"]) {
        builder[method] = (...args: unknown[]) => {
          calls.push({ method, args });
          return builder;
        };
      }
      return builder;
    },
  } as unknown as SupabaseClient<Database>;
  return { admin, queries };
}

const NOW = new Date("2027-12-26T12:00:00Z");
const filtersOf = (calls: Call[]) => calls.filter((c) => ["eq", "in", "or"].includes(c.method));

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
});

describe("deleteExpiredSubmissions", () => {
  it("counts first, logs it, then deletes with the same filters", async () => {
    const { admin, queries } = fake(3);
    expect(await deleteExpiredSubmissions(admin, NOW)).toEqual({ expired: 3, deleted: 3 });
    expect(queries).toHaveLength(2);
    expect(queries[0][0]).toEqual({ method: "select", args: ["id", { count: "exact", head: true }] });
    expect(filtersOf(queries[1])).toEqual(filtersOf(queries[0]));
    expect(filtersOf(queries[0]).map((c) => c.args)).toEqual([
      // Both forms. A row with no recorded form (null) never matches.
      ["kind", ["message", "question"]],
      ["status", ["accepted", "denied"]],
      [
        "resolved_at.lt.2026-12-26T12:00:00.000Z,and(resolved_at.is.null,updated_at.lt.2026-12-26T12:00:00.000Z)",
      ],
    ]);
    expect(vi.mocked(console.log).mock.calls[0][0]).toContain("3 closed questions and messages");
  });

  it("never goes back less than a year from February 29", async () => {
    const { admin, queries } = fake(0);
    await deleteExpiredSubmissions(admin, new Date("2028-02-29T12:00:00Z"));
    expect(String(queries[0].find((c) => c.method === "or")?.args[0])).toContain(
      "resolved_at.lt.2027-02-28T12:00:00.000Z",
    );
  });

  it("deletes nothing when none has expired", async () => {
    const { admin, queries } = fake(0);
    expect(await deleteExpiredSubmissions(admin, NOW)).toEqual({ expired: 0, deleted: 0 });
    expect(queries).toHaveLength(1);
  });

  it("deletes nothing when the count fails", async () => {
    const { admin, queries } = fake(null);
    await expect(deleteExpiredSubmissions(admin, NOW)).rejects.toThrow("count failed");
    expect(queries).toHaveLength(1);
  });

  it("throws when the delete fails", async () => {
    const { admin } = fake(2, "nope");
    await expect(deleteExpiredSubmissions(admin, NOW)).rejects.toThrow("delete failed");
  });

  it("touches only the submission table, so a published answer stays", async () => {
    const tables: string[] = [];
    const { admin } = fake(1);
    const from = admin.from.bind(admin) as (table: string) => unknown;
    (admin as unknown as { from: (table: string) => unknown }).from = (table) => {
      tables.push(table);
      return from(table);
    };
    await deleteExpiredSubmissions(admin, NOW);
    expect(tables).toEqual(["guide_question_submissions", "guide_question_submissions"]);
  });
});
