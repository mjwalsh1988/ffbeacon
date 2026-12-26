/**
 * The customer's order list and its three figures: a failed read is never an
 * empty list, a zero or a part sum.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

vi.mock("server-only", () => ({}));

import { fakeDb } from "@/lib/membership/test-db";
import { listOrdersForOwner, loadOwnerFigures } from "./orders";

type Answer = { data?: unknown[] | null; count?: number | null; error?: { message: string } | null };

/** A client for the figure reads, which use filters fakeDb does not imitate. */
function figuresClient(answers: { open: Answer; delivered: Answer; spent: Answer[] }) {
  const spent = [...answers.spent];
  return {
    from: () => {
      let kind: "open" | "delivered" | "spent" = "spent";
      const builder = {
        select: () => builder,
        not: () => ((kind = "open"), builder),
        neq: () => builder,
        eq: () => ((kind = "delivered"), builder),
        or: () => builder,
        in: () => builder,
        order: () => builder,
        range: () => builder,
        then: (resolve: (v: Answer) => unknown) =>
          Promise.resolve(kind === "spent" ? spent.shift()! : answers[kind]).then(resolve),
      };
      return builder;
    },
  } as unknown as SupabaseClient<Database>;
}

const paid = (n: number) => Array.from({ length: n }, () => ({ amount_cents: 100, refunded_cents: 0 }));
const boom = { data: null, count: null, error: { message: "boom" } };

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const orders = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `o${String(i).padStart(3, "0")}`,
    user_id: "u1",
    created_at: `2026-01-01T00:00:${String(i % 60).padStart(2, "0")}Z`,
  }));

describe("listOrdersForOwner", () => {
  // The list's columns read json paths, which the signed-in client of fakeDb
  // refuses by name, so these use the plain client.
  it("keeps a failed read apart from an empty list", async () => {
    const db = fakeDb({ orders: [] });
    expect(await listOrdersForOwner(db.client, 1)).toMatchObject({ rows: [], total: 0, failed: false });
    db.failNext("orders", "select");
    expect(await listOrdersForOwner(db.client, 1)).toMatchObject({ rows: [], total: 0, failed: true });
  });

  it("reads the last page when the page asked for is past it", async () => {
    const db = fakeDb({ orders: orders(25) });
    db.failNext("orders", "select", { code: "PGRST103", message: "out of range" });
    const list = await listOrdersForOwner(db.client, 9);
    expect(list).toMatchObject({ page: 2, total: 25, failed: false });
    expect(list.rows).toHaveLength(5);
  });

  it("is a failed read when the count behind that fallback fails", async () => {
    const db = fakeDb({ orders: orders(25) });
    db.failNext("orders", "select", { code: "PGRST103", message: "out of range" });
    db.failNext("orders", "select");
    expect(await listOrdersForOwner(db.client, 9)).toMatchObject({ failed: true });
  });
});

describe("loadOwnerFigures", () => {
  const ok = { count: 2, error: null };

  it("adds spent past the 1,000 row cap", async () => {
    const client = figuresClient({
      open: ok,
      delivered: ok,
      spent: [{ data: paid(1000), error: null }, { data: paid(5), error: null }],
    });
    expect(await loadOwnerFigures(client)).toEqual({ open: 2, delivered: 2, spentCents: 100500 });
  });

  it("gives null for a failed count, not zero", async () => {
    const client = figuresClient({ open: boom, delivered: boom, spent: [{ data: [], error: null }] });
    expect(await loadOwnerFigures(client)).toEqual({ open: null, delivered: null, spentCents: 0 });
  });

  it("gives null for spent when a later page fails, not a part sum", async () => {
    const client = figuresClient({ open: ok, delivered: ok, spent: [{ data: paid(1000), error: null }, boom] });
    expect((await loadOwnerFigures(client)).spentCents).toBeNull();
  });
});
