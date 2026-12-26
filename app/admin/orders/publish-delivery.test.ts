/** A publish that fails half way goes back, so the retry still sends the email. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  publishAll: vi.fn(),
  insertEvent: vi.fn(),
  writes: [] as Array<Record<string, unknown>>,
  undo: { data: { id: "o" } as unknown, error: null as unknown },
  filters: [] as Array<[string, string, unknown]>,
  order: {} as Record<string, unknown>,
  told: { data: [] as unknown[] | null, error: null as unknown },
  later: [] as Array<() => unknown>,
  email: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (work: () => unknown) => h.later.push(work) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/admin-auth", () => ({ requireAdmin: async () => ({ userId: "admin-1" }) }));
vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: () => ({
    from: () => {
      const chain: Record<string, unknown> = {
        maybeSingle: async () => (h.writes.length > 1 ? h.undo : { data: { id: "o" }, error: null }),
      };
      chain.select = () => chain;
      for (const name of ["eq", "is"]) {
        chain[name] = (column: string, value: unknown) => {
          h.filters.push([name, column, value]);
          return chain;
        };
      }
      chain.limit = async () => h.told;
      chain.update = (value: Record<string, unknown>) => {
        h.writes.push(value);
        return chain;
      };
      return chain;
    },
  }),
}));
vi.mock("@/lib/commerce/orders", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/orders")>()),
  insertEvent: h.insertEvent,
  emailCustomer: h.email,
  readOrder: async () => h.order,
}));
vi.mock("@/lib/commerce/deliverables", async (original) => ({
  ...(await original<typeof import("@/lib/commerce/deliverables")>()),
  listDeliverables: async () => [{ kind: "section", body: "b", upload_state: "ready" }],
  publishAll: h.publishAll,
}));

const { publishDeliveryAction, resendDeliveryEmailAction } = await import("./actions");
const ID = "11111111-1111-1111-1111-111111111111";

beforeEach(() => {
  h.writes.length = 0;
  h.filters.length = 0;
  h.later.length = 0;
  h.told = { data: [], error: null };
  h.email.mockReset();
  h.order = {
    id: "o",
    payment_status: "paid",
    fulfillment_status: "in_progress",
    delivered_at: null,
    started_at: "2026-12-01T00:00:00Z",
    dispute_status: null,
    context: {},
  };
  h.undo = { data: { id: "o" }, error: null };
  h.insertEvent.mockReset().mockResolvedValue(true);
  h.publishAll.mockReset().mockRejectedValue(new Error("down"));
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("publishDeliveryAction when the sections do not publish", () => {
  it("puts the status back and records no delivery", async () => {
    expect(await publishDeliveryAction(ID, {})).toEqual({
      ok: false,
      error: "The review may not have been published. Publish again.",
    });
    expect(h.writes[1]).toEqual({
      fulfillment_status: "in_progress",
      delivered_at: null,
      started_at: "2026-12-01T00:00:00Z",
    });
    expect(h.insertEvent).not.toHaveBeenCalled();
    // The undo matches only what this call had just written.
    const undo = h.filters.slice(-4);
    expect(undo).toEqual([
      ["eq", "id", "o"],
      ["eq", "fulfillment_status", "delivered"],
      ["eq", "payment_status", "paid"],
      ["eq", "delivered_at", expect.any(String)],
    ]);
    expect(undo[3][2]).toBe(h.writes[0].delivered_at);
  });

  it("says what to do when the status cannot be put back", async () => {
    h.undo = { data: null, error: { message: "down" } };
    const result = await publishDeliveryAction(ID, {});
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? "" : result.error).toBe(
      "The review could not be published, and the order still reads delivered. Publish again.",
    );
  });
});

describe("publishing again an order that reads delivered", () => {
  beforeEach(() => {
    h.order = {
      ...h.order,
      fulfillment_status: "delivered",
      delivered_at: "2026-12-02T00:00:00Z",
    };
    h.publishAll.mockReset().mockResolvedValue(undefined);
  });
  const sent = async () => {
    for (const work of h.later) await work();
    return h.email.mock.calls.map((call) => call[2]);
  };

  it("with no delivered event is the first delivery, and emails once", async () => {
    expect(await publishDeliveryAction(ID, {})).toMatchObject({ ok: true });
    expect(await sent()).toEqual(["E5"]);
    expect(h.insertEvent.mock.calls[0][1]).toMatchObject({ kind: "delivered" });
    expect(h.writes).toEqual([]);
  });

  it("with one is an update, and sends no ready email", async () => {
    h.told = { data: [{ id: "e1" }], error: null };
    expect(await publishDeliveryAction(ID, {})).toMatchObject({ ok: true });
    expect(await sent()).toEqual([]);
    expect(h.insertEvent.mock.calls[0][1]).toMatchObject({ kind: "delivery_updated" });
  });

  it("writes nothing when the history cannot be read", async () => {
    h.told = { data: null, error: { message: "down" } };
    expect(await publishDeliveryAction(ID, {})).toEqual({
      ok: false,
      error: "The order's history could not be read. Try again.",
    });
    expect(h.publishAll).not.toHaveBeenCalled();
    expect(h.writes).toEqual([]);
  });
});

describe("the delivered event and the ready email", () => {
  it("sends nothing when the event does not save", async () => {
    h.publishAll.mockReset().mockResolvedValue(undefined);
    h.insertEvent.mockResolvedValue(false);
    expect(await publishDeliveryAction(ID, {})).toEqual({
      ok: false,
      error:
        "The review is published, but the delivery could not be recorded, so no email was sent. Publish again.",
    });
    expect(h.later).toHaveLength(0);
  });

  describe("re-send", () => {
    beforeEach(() => {
      h.order = { ...h.order, fulfillment_status: "delivered" };
      h.email.mockResolvedValue({ status: "sent" });
    });

    it("sends nothing before the delivery is recorded", async () => {
      expect(await resendDeliveryEmailAction(ID)).toEqual({
        ok: false,
        error: "This delivery was not finished. Publish the review, which also sends the email.",
      });
      expect(h.email).not.toHaveBeenCalled();
    });

    it("sends once it is", async () => {
      h.told = { data: [{ id: "e1" }], error: null };
      expect(await resendDeliveryEmailAction(ID)).toMatchObject({ ok: true });
      expect(h.email.mock.calls[0][2]).toBe("E5");
    });

    it("sends nothing when the history cannot be read", async () => {
      h.told = { data: null, error: { message: "down" } };
      expect(await resendDeliveryEmailAction(ID)).toMatchObject({ ok: false });
      expect(h.email).not.toHaveBeenCalled();
    });
  });
});
