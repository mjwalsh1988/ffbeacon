/** The hourly run leaves its last membership row time to finish. */

import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  orders: vi.fn(),
  membership: vi.fn(),
  donations: vi.fn(),
  submissions: vi.fn(),
}));
vi.mock("@/lib/guide/retention", () => ({ deleteExpiredSubmissions: h.submissions }));
vi.mock("@/lib/donate/receipt-alerts", () => ({ alertStuckReceipts: h.donations }));
vi.mock("@/lib/commerce/notify", () => ({ adminEmailFor: () => "owner@example.com" }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/cron-auth", () => ({ verifyCronRequest: () => ({ ok: true }) }));
vi.mock("@/lib/cron-runs", () => ({
  recordCronRun: (_admin: unknown, _name: string, work: () => Promise<unknown>) => work(),
}));
vi.mock("@/lib/commerce/settings", () => ({ loadCommerceSettings: async () => ({}) }));
vi.mock("@/lib/commerce/maintenance", () => ({ runOrderMaintenance: h.orders }));
vi.mock("@/lib/membership/maintenance", () => ({ runMembershipMaintenance: h.membership }));

import { GET, maxDuration } from "./route";

const get = () => GET(new Request("https://ffbeacon.com/api/cron/order-maintenance"));

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  h.orders.mockReset().mockResolvedValue({ expired: 1 });
  h.membership.mockReset().mockResolvedValue({ fulfilled: 1 });
  h.donations.mockReset().mockResolvedValue({ alerted: 0 });
  h.submissions.mockReset().mockResolvedValue({ expired: 2, deleted: 2 });
});

describe("GET /api/cron/order-maintenance", () => {
  it("stops starting membership rows a minute or more before the time limit", async () => {
    const before = Date.now();
    await get();
    const allowed = h.membership.mock.calls[0][2] - before;
    // Longer than the order housekeeping's own 45 seconds.
    expect(allowed).toBeGreaterThan(60_000);
    expect(maxDuration * 1000 - allowed).toBeGreaterThanOrEqual(60_000);
  });

  it("runs the membership work when the order work fails, and answers 500", async () => {
    h.orders.mockRejectedValue(new Error("orders down"));
    const res = await get();
    expect(h.membership).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(500);
  });

  it("answers 500 when the donation receipt step fails", async () => {
    h.donations.mockRejectedValue(new Error("alert not sent"));
    expect((await get()).status).toBe(500);
  });

  it("reports the questions and messages it deleted", async () => {
    expect((await (await get()).json()).guideSubmissions).toEqual({ expired: 2, deleted: 2 });
  });

  it("lists a failed cleanup as its own step, after the rest has run", async () => {
    h.submissions.mockRejectedValue(new Error("count failed"));
    const body = await (await get()).json();
    expect(body.failedSteps).toEqual([
      "Old questions and messages could not be deleted. Orders, memberships and receipts were handled. count failed",
    ]);
    expect(h.orders).toHaveBeenCalled();
    expect(h.membership).toHaveBeenCalled();
    expect(h.donations).toHaveBeenCalled();
  });

  it("alerts about donation receipts even when the other steps fail", async () => {
    h.orders.mockRejectedValue(new Error("orders down"));
    h.membership.mockRejectedValue(new Error("members down"));
    await get();
    expect(h.donations).toHaveBeenCalledWith(expect.anything(), "owner@example.com");
  });
});
