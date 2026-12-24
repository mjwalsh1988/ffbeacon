/** The stand-in refuses what the live database refuses. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CUSTOMER_ORDER_COLUMNS, fakeDb } from "./test-db";

const open = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  user_id: "u",
  context: { kind: "membership" },
  payment_status: "unpaid",
  stripe_invoice_id: null,
  ...over,
});

describe("a signed-in customer's client", () => {
  it("holds the columns the migration grants", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/0353_orders_owner_columns.sql"),
      "utf8",
    );
    const granted = /grant select \(([^)]+)\)/.exec(sql)![1].split(",").map((c) => c.trim());
    expect([...CUSTOMER_ORDER_COLUMNS].sort()).toEqual(granted.sort());
  });

  it("refuses a column outside them, named anywhere in the read", async () => {
    const session = fakeDb({ orders: [open("o")] }).session("u");
    const refused = { data: null, error: { code: "42501" } };
    expect(await session.from("orders").select("id, subscription_id").maybeSingle()).toMatchObject(refused);
    expect(await session.from("orders").select("*").maybeSingle()).toMatchObject(refused);
    expect(
      await session.from("orders").select("id").is("stripe_invoice_id", null).maybeSingle(),
    ).toMatchObject(refused);
    expect(
      await session.from("orders").select("id, plan:context->>plan").eq("context->>kind", "membership").maybeSingle(),
    ).toMatchObject({ data: { id: "o" }, error: null });
  });

  it("sees its own orders only, and the service role sees every column", async () => {
    const d = fakeDb({ orders: [open("mine"), open("theirs", { user_id: "v" })] });
    const { data } = await d.session("u").from("orders").select("id");
    expect(data).toMatchObject([{ id: "mine" }]);
    expect((await d.client.from("orders").select("*")).data).toHaveLength(2);
  });
});

describe("grant_membership_period", () => {
  const grant = (order: Record<string, unknown>, periods: Record<string, unknown>[] = []) => {
    const d = fakeDb({ orders: [{ id: "o", user_id: "u", ...order }], membership_periods: periods });
    const args = {
      p_order_id: "o",
      p_user_id: "u",
      p_plan: "monthly",
      p_replaces: [],
      p_basis_count: periods.length,
      p_basis_updated_at: null,
    };
    return d.client.rpc("grant_membership_period", args as never);
  };

  it("grants only while the order is paid and belongs to the account", async () => {
    expect((await grant({ payment_status: "paid" })).data).toMatchObject({ status: "granted" });
    const refused = { status: "not_paid" };
    expect((await grant({ payment_status: "refunded" })).data).toEqual(refused);
    expect((await grant({ payment_status: "paid", user_id: "v" })).data).toEqual(refused);
  });

  it("returns a period already written, whatever the order says now", async () => {
    const period = { id: "p", user_id: "u", order_id: "o" };
    expect((await grant({ payment_status: "refunded" }, [period])).data).toMatchObject({
      status: "existing",
    });
  });
});

describe("the limits of the store", () => {
  it("answers 1,000 rows at most, and the rest by range", async () => {
    const rows = Array.from({ length: 1200 }, (_, i) => ({ id: `c${i}` }));
    const { client } = fakeDb({ coupons: rows });
    expect((await client.from("coupons").select("id").limit(5000)).data).toHaveLength(1000);
    expect((await client.from("coupons").select("id").range(1000, 1999)).data).toHaveLength(200);
  });

  it("allows one open membership order an account, on insert and on update", async () => {
    const d = fakeDb({
      orders: [open("a"), open("b", { payment_status: "expired" }), open("r", { stripe_invoice_id: "in" })],
    });
    const again = await d.client.from("orders").insert(open("c") as never);
    expect(again.error).toMatchObject({ code: "23505" });
    const reopened = await d.client.from("orders").update({ payment_status: "unpaid" }).eq("id", "b");
    expect(reopened.error).toMatchObject({ code: "23505" });
    expect(d.tables.orders[1].payment_status).toBe("expired");
  });

  it("refuses an amount that is not the list price less the discount", async () => {
    const d = fakeDb({ orders: [] });
    const row = { id: "o", list_price_cents: 799, discount_cents: 100, amount_cents: 799 };
    expect((await d.client.from("orders").insert(row as never)).error).toMatchObject({ code: "23514" });
  });

  it("throws on or(), which it does not imitate", () => {
    expect(() => fakeDb().client.from("orders").select("id").or("a.is.null")).toThrow("or()");
  });
});
