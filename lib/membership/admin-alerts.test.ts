/** An admin alert is written once and emailed until one email goes out. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Order } from "@/lib/commerce/types";
import { alertOncePerOrder, sendAlert } from "./admin-alerts";
import type { MembershipSettings } from "./default-settings";
import { issuePerkCodeForOrder } from "./perk-codes";
import { fakeDb } from "./test-db";

const h = vi.hoisted(() => ({ notify: vi.fn() }));
vi.mock("./notify", () => ({ notifyMembershipAdmin: h.notify }));

const notice = { subject: "s", lines: ["l"] };
const event = { userId: "u", kind: "credit_conflict", orderId: "o1", title: "t", data: { a: 1 } };

beforeEach(() => {
  vi.resetAllMocks();
  h.notify.mockResolvedValue(true);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("alertOncePerOrder", () => {
  it("tries again after a failed email, then stops", async () => {
    const d = fakeDb();
    h.notify.mockResolvedValueOnce(false);
    await alertOncePerOrder(d.client, event, notice);
    expect(d.tables.membership_events).toHaveLength(1);
    expect(d.tables.membership_events[0].data).toEqual({ a: 1, adminEmailed: false });
    await alertOncePerOrder(d.client, event, notice);
    await alertOncePerOrder(d.client, event, notice);
    expect(h.notify).toHaveBeenCalledTimes(2);
    expect(d.tables.membership_events).toHaveLength(1);
    expect(d.tables.membership_events[0].data).toEqual({ a: 1, adminEmailed: true });
  });

  it.each([{}, { userId: "u" }])("sends nothing once another run has sent it", async (more) => {
    const d = fakeDb({
      membership_events: [{ id: "e", data: { ...more, adminEmailed: true } }],
    });
    // Read while it was still owed.
    const stale = { id: "e", data: { ...more, adminEmailed: false } };
    expect(await sendAlert(d.client, stale, notice)).toBe(false);
    expect(h.notify).not.toHaveBeenCalled();
    expect(d.tables.membership_events[0].data).toMatchObject({ adminEmailed: true });
  });

  it("does not email again about an event with no value", async () => {
    const d = fakeDb({
      membership_events: [{ id: "e", kind: "credit_conflict", order_id: "o1", data: {} }],
    });
    await alertOncePerOrder(d.client, event, notice);
    expect(h.notify).not.toHaveBeenCalled();
  });

  it("sends nothing when the event could not be saved, and says so", async () => {
    const d = fakeDb();
    d.failNext("membership_events", "insert");
    expect(await alertOncePerOrder(d.client, event, notice)).toBe(false);
    expect(h.notify).not.toHaveBeenCalled();
  });
});

describe("a review code that could not be made", () => {
  const order = {
    id: "o1",
    order_number: "FFB-1",
    user_id: "u",
    paid_at: "2027-06-01T00:00:00Z",
    context: { kind: "membership", plan: "yearly", includedReview: "premium" },
  } as unknown as Order;
  const settings = { perks: { season: "rev", yearly: "rev" } } as unknown as MembershipSettings;

  it("emails the admin the first time only", async () => {
    const d = fakeDb({ products: [], coupons: [] });
    await issuePerkCodeForOrder(d.client, order, settings);
    await issuePerkCodeForOrder(d.client, order, settings);
    expect(h.notify).toHaveBeenCalledTimes(1);
    expect(h.notify.mock.calls[0][1].lines[0]).toContain("Order FFB-1");
    expect(h.notify.mock.calls[0][1].lines.join(" ")).toContain("gave no access, settle that first");
    expect(d.tables.membership_events.map((e) => e.kind)).toEqual(["code_not_issued"]);
  });

  it("does not fail the code step when the event cannot be read", async () => {
    const d = fakeDb({ products: [], coupons: [] });
    d.failNext("membership_events", "select");
    await expect(issuePerkCodeForOrder(d.client, order, settings)).resolves.toBeNull();
  });
});
