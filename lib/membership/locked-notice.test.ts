import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDb } from "./test-db";

const h = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => h.client, createAdminClient: () => ({}) }));
vi.mock("./settings", () => ({ loadMembershipSettings: async () => ({ manualActivationHours: 48 }) }));

import { loadLockedNotice } from "./locked-notice";

const NOW = new Date("2028-03-01T12:00:00Z");
const season = (starts: string, ends: string) => ({
  id: starts,
  user_id: "u",
  plan: "season",
  starts_at: starts,
  ends_at: ends,
  revoked_at: null,
});
const seed = (...rows: Record<string, unknown>[]) => {
  h.client = fakeDb({ membership_periods: rows }).client;
};

describe("loadLockedNotice", () => {
  beforeEach(() => seed());

  it("names the last covered day with the month written out", async () => {
    seed(season("2027-08-01T04:00:00Z", "2028-02-01T05:00:00Z"));
    expect(await loadLockedNotice("u", NOW)).toEqual({ kind: "ended", through: "January 31, 2028" });
  });

  it("gives the wait for a PayPal or Venmo order from the settings", async () => {
    h.client = fakeDb({
      orders: [
        {
          id: "o",
          order_number: "FB-1",
          user_id: "u",
          payment_status: "awaiting_confirmation",
          context: { kind: "membership" },
          created_at: "2028-02-29T12:00:00Z",
        },
      ],
    }).client;
    expect(await loadLockedNotice("u", NOW)).toEqual({
      kind: "pending",
      orderId: "o",
      orderNumber: "FB-1",
      withinHours: 48,
    });
  });

  it("is unread, and not a reader with nothing, when a read fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await loadLockedNotice("u", NOW)).toBeNull();
    h.client = { from: () => { throw new Error("down"); } };
    expect(await loadLockedNotice("u", NOW)).toEqual({ kind: "unread" });
  });

  it("names the first day of a pass already bought", async () => {
    seed(season("2028-08-01T04:00:00Z", "2029-02-01T05:00:00Z"));
    expect(await loadLockedNotice("u", NOW)).toEqual({ kind: "between", startsOn: "August 1, 2028" });
  });
});
