/** A failed order read is never "not found", zero or an empty list. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const sendEmail = vi.hoisted(() => vi.fn(async () => ({ ok: true as const, id: "re_1" })));
vi.mock("@/lib/email/send", () => ({ sendEmail }));
vi.mock("@/lib/email/order-emails", () => ({
  renderOrderEmail: () => ({ subject: "s", html: "h", text: "t" }),
}));

import {
  countUnpaidReviews,
  emailCustomer,
  findOpenDuplicate,
  findReviewsInProgress,
  listOrdersForAdmin,
  loadCustomerHistory,
  loadAdminFigures,
  loadFailedDeliveryOrderIds,
  loadOrderForAdmin,
  REVIEW_ORDERS_ONLY,
} from "./orders";
import type { Order } from "./types";

type Call = [string, unknown[]];
type Answer = { data?: unknown; count?: number | null; error?: { message: string; code?: string } | null };

/** Every query chain ends by being awaited; `answer` sees the table and the calls made. */
function fake(answer: (table: string, calls: Call[]) => Answer, extra: Record<string, unknown> = {}) {
  const from = (table: string) => {
    const calls: Call[] = [];
    const chain: unknown = new Proxy(
      {},
      {
        get: (_t, name: string) => {
          if (name === "then") {
            return (resolve: (v: unknown) => void) =>
              resolve({ data: null, error: null, ...answer(table, calls) });
          }
          return (...args: unknown[]) => {
            calls.push([name, args]);
            return chain;
          };
        },
      },
    );
    return chain;
  };
  return { from, ...extra } as unknown as SupabaseClient<Database>;
}

const down = { error: { message: "down" } };
const arg = (calls: Call[], name: string, first: string) =>
  calls.find(([n, a]) => n === name && a[0] === first)?.[1][1];

beforeEach(() => {
  sendEmail.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("one order's page", () => {
  const read = (failing: string) =>
    loadOrderForAdmin(
      fake((table) =>
        table === failing ? down : table === "orders" ? { data: { id: "o1" } } : { data: [] },
      ),
      "o1",
    );

  it.each(["orders", "order_deliverables"])("throws when %s cannot be read", async (table) => {
    await expect(read(table)).rejects.toThrow("down");
  });

  it.each([
    ["order_events", { events: true, messages: false }],
    ["order_messages", { events: false, messages: true }],
  ])("opens and says so when %s cannot be read", async (table, unread) => {
    expect((await read(table))?.unread).toEqual(unread);
  });

  it("is null only for no such order", async () => {
    expect(await loadOrderForAdmin(fake(() => ({ data: null })), "o1")).toBeNull();
  });
});

describe("other order reads", () => {
  const broken = fake(() => down);

  it("throws from the duplicate check, the unpaid count and the admin list", async () => {
    await expect(
      findOpenDuplicate(broken, { userId: "u", productId: "p", contextKeys: {} }),
    ).rejects.toThrow("down");
    await expect(countUnpaidReviews(broken, "u")).rejects.toThrow("down");
    await expect(listOrdersForAdmin(broken, "all", 1)).rejects.toThrow("down");
  });

  it("never shows a tile of zero for a count it could not read", async () => {
    const db = fake((table, calls) =>
      table === "orders" && calls.some(([, a]) => a[0] === "fulfillment_status") ? down : { data: [] },
    );
    await expect(loadAdminFigures(db, new Date("2026-12-01T00:00:00Z"))).rejects.toThrow("down");
  });

  it("answers an empty admin page for a page past the end", async () => {
    const db = fake(() => ({ error: { message: "range", code: "PGRST103" } }));
    expect((await listOrdersForAdmin(db, "all", 99)).rows).toEqual([]);
  });

  it("answers null, not zero or none", async () => {
    expect(await loadCustomerHistory(broken, "u", "o1")).toBeNull();
    expect(await findReviewsInProgress(broken, "1")).toBeNull();
  });

  it("counts one account's unexpired unpaid review orders", async () => {
    let seen: Call[] = [];
    const db = fake((_table, calls) => {
      seen = calls;
      return { count: 2 };
    });
    expect(await countUnpaidReviews(db, "u9", new Date("2026-12-01T00:00:00Z"))).toEqual({
      total: 2,
      reported: 2,
    });
    expect(arg(seen, "eq", "user_id")).toBe("u9");
    expect(arg(seen, "in", "payment_status")).toEqual(["unpaid", "awaiting_confirmation"]);
    expect(arg(seen, "gt", "expires_at")).toBe("2026-12-01T00:00:00.000Z");
    expect(seen.find(([n]) => n === "or")?.[1][0]).toBe(REVIEW_ORDERS_ONLY);
  });
});

describe("failed delivery emails", () => {
  const event = (order_id: string, day: number) => ({
    order_id,
    created_at: `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`,
  });

  it("keeps an order whose latest failure has no later send", async () => {
    const db = fake((table, calls) => {
      const statuses = arg(calls, "in", "data->>status") as string[] | undefined;
      if (table === "orders" || !statuses) return { data: [] };
      return statuses.includes("sent")
        ? { data: [event("resent", 5), event("again", 2)] }
        : { data: [event("again", 4), event("resent", 3), event("never", 1)] };
    });
    expect(await loadFailedDeliveryOrderIds(db)).toEqual(["again", "never"]);
  });

  it("reads past a thousand failures", async () => {
    const failed = Array.from({ length: 1001 }, (_, i) => event("one", i === 1000 ? 1 : 2));
    const ranges: unknown[] = [];
    const db = fake((table, calls) => {
      const statuses = arg(calls, "in", "data->>status") as string[] | undefined;
      if (table === "orders" || !statuses || statuses.includes("sent")) return { data: [] };
      const [from, to] = calls.find(([n]) => n === "range")![1] as number[];
      ranges.push(from);
      return { data: failed.slice(from, to + 1) };
    });
    expect(await loadFailedDeliveryOrderIds(db)).toEqual(["one"]);
    expect(ranges).toEqual([0, 1000]);
  });

  it("adds a recent delivery with no delivered event", async () => {
    let orderCalls: Call[] = [];
    const db = fake((table, calls) => {
      if (table === "orders") {
        orderCalls = calls;
        return { data: [{ id: "told" }, { id: "untold" }] };
      }
      return arg(calls, "in", "data->>status") ? { data: [] } : { data: [{ order_id: "told" }] };
    });
    expect(await loadFailedDeliveryOrderIds(db, new Date("2026-12-31T00:00:00Z"))).toEqual([
      "untold",
    ]);
    expect(arg(orderCalls, "gte", "delivered_at")).toBe("2026-12-01T00:00:00.000Z");
    expect(arg(orderCalls, "eq", "payment_status")).toBe("paid");
    expect(arg(orderCalls, "eq", "fulfillment_status")).toBe("delivered");
  });

  it("throws when it cannot be read", async () => {
    await expect(loadFailedDeliveryOrderIds(fake(() => down))).rejects.toThrow("down");
  });
});

describe("the address an email goes to", () => {
  const order = { id: "o1", user_id: "u1", context: {} } as unknown as Order;
  const send = (rpc: Answer) =>
    emailCustomer(
      fake(() => ({ data: [] }), { rpc: async () => ({ data: [], error: null, ...rpc }) }),
      order,
      "E5",
    );

  it("says the lookup failed, not that there is no address", async () => {
    expect(await send(down)).toMatchObject({
      status: "failed",
      error: "The address could not be looked up",
    });
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it("says there is no address when the lookup answers with none", async () => {
    expect((await send({})).error).toBe("No email address on the account");
  });
});
