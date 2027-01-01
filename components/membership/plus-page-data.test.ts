/** The member line of /plus: how far the reader's access runs. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { mergeMembershipSettings } from "@/lib/membership/default-settings";
import type { MembershipPeriod } from "@/lib/membership/types";
import { loadPlusPage } from "./plus-page-data";

const h = vi.hoisted(() => ({
  periods: [] as unknown[],
  declined: null as null | Record<string, unknown>,
  underway: false,
  liveFails: false,
  live: null as null | Record<string, unknown>,
  hold: null as null | "open" | "lost",
  mockDraft: false as boolean | "fails",
}));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  isMockDraftEnabled: async () => {
    if (h.mockDraft === "fails") throw new Error("down");
    return h.mockDraft;
  },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: h.declined, error: null }),
  };
  return {
    createAdminClient: () => ({}),
    createClient: async () => ({
      auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
      from: () => query,
    }),
  };
});
vi.mock("@/lib/membership/renewing", async (original) => ({
  ...(await original<typeof import("@/lib/membership/renewing")>()),
  loadRenewalUnderway: async () => h.underway,
}));
vi.mock("@/lib/membership/store", () => ({
  loadPeriods: async () => h.periods,
  loadPeriodPayments: async () => ({}),
  loadLiveSubscription: async () => {
    if (h.liveFails) throw new Error("down");
    return h.live;
  },
}));
vi.mock("@/lib/membership/open-chargebacks", async (original) => ({
  ...(await original<typeof import("@/lib/membership/open-chargebacks")>()),
  readCardHold: async () => h.hold,
}));
vi.mock("@/lib/membership/settings", () => ({
  loadMembershipSettings: async () => mergeMembershipSettings({ sales: { enabled: true } }),
}));
vi.mock("@/lib/commerce/products", () => ({
  loadMembershipProducts: async () => ({
    monthly: { membership_plan: "monthly", price_cents: 700, badge: null },
  }),
}));
vi.mock("@/lib/commerce/settings", () => ({
  loadCommerceSettings: async () => ({ payments: { stripe: false, paypal: true, venmo: true } }),
}));
vi.mock("@/lib/membership/review-prices", () => ({
  readReviewPrices: async () => ({ basic: null, premium: null }),
}));
vi.mock("@/lib/stripe/client", () => ({ stripeConfigured: () => false }));

const period = (startsAt: string, endsAt: string): MembershipPeriod => ({
  id: startsAt,
  userId: "u1",
  plan: "monthly",
  startsAt,
  endsAt,
  seasonYear: null,
  source: "order",
  orderId: "o1",
  subscriptionId: "s1",
  revokedAt: null,
  revokedReason: null,
});

const NOW = new Date("2027-03-10T17:00:00.000Z");
const line = async () => (await loadPlusPage(NOW)).member;

beforeEach(() => {
  h.periods = [];
  h.declined = null;
  h.underway = false;
  h.liveFails = false;
  h.live = null;
  h.hold = null;
});

describe("the plans", () => {
  it("are dated from what the account already holds", async () => {
    h.periods = [period("2027-03-01T05:00:00.000Z", "2027-04-01T04:00:00.000Z")];
    expect((await loadPlusPage(NOW)).plans[0].access).toBe("Access from April 1, 2027, one month at a time.");
  });

  it.each([
    ["lost", "You already have this plan, and its renewal is off."],
    ["open", "Renewal is stopped while a payment dispute with your bank is open."],
  ] as const)("do not send a member to turn a renewal back on with a dispute %s", async (hold, words) => {
    h.hold = hold;
    h.periods = [period("2027-03-01T05:00:00.000Z", "2027-04-01T04:00:00.000Z")];
    h.live = { id: "s1", plan: "monthly", status: "active", cancelAtPeriodEnd: true };
    const page = JSON.stringify(await loadPlusPage(NOW));
    expect(page).toContain(words);
    expect(page).not.toContain("Turn its renewal back on");
  });

  it("say they are for a new membership when the account cannot be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.liveFails = true;
    expect((await loadPlusPage(NOW)).accountNote).toContain("for a new membership");
  });
});

describe("the member line", () => {
  it("runs to the end of periods that follow each other", async () => {
    h.periods = [
      period("2027-03-01T05:00:00.000Z", "2027-04-01T04:00:00.000Z"),
      period("2027-04-01T04:00:00.000Z", "2027-05-01T04:00:00.000Z"),
    ];
    expect(await line()).toEqual({ through: "April 30, 2027" });
  });

  it("counts a window that has not started", async () => {
    h.periods = [period("2027-08-01T04:00:00.000Z", "2028-02-01T05:00:00.000Z")];
    expect(await line()).toEqual({ starts: "August 1, 2027", through: "January 31, 2028" });
    expect((await loadPlusPage(NOW)).mastheadLine).toBe(
      "Your membership starts August 1, 2027 and runs through January 31, 2028.",
    );
  });

  it("stays a member while a renewal just due is being processed", async () => {
    h.periods = [period("2027-02-10T05:00:00.000Z", "2027-03-10T16:30:00.000Z")];
    h.underway = true;
    expect(await line()).toEqual({ through: null });
    expect((await loadPlusPage(NOW)).mastheadLine).toBe(
      "You have Beacon Plus. Your renewal is being processed.",
    );
  });

  it("keeps a declined card a member through the grace days", async () => {
    h.periods = [period("2027-02-09T05:00:00.000Z", "2027-03-09T05:00:00.000Z")];
    h.declined = { id: "s1", origin_order_id: "o1", past_due_since: "2027-03-09T05:00:00.000Z" };
    const model = await loadPlusPage(NOW);
    expect(model.member).not.toBeNull();
    expect(model.mastheadLine).toContain("You have Beacon Plus through");
  });

  it("is not a member once the period and any grace are over", async () => {
    h.periods = [period("2026-12-01T05:00:00.000Z", "2027-01-01T05:00:00.000Z")];
    expect(await line()).toBeNull();
    h.declined = { id: "s1", origin_order_id: "o1", past_due_since: "2027-01-01T05:00:00.000Z" };
    expect(await line()).toBeNull();
  });
});

describe("mock drafts on /plus", () => {
  const model = () => loadPlusPage(NOW);

  it("follows the mock draft switch, and hides on a failed read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const off of [false, "fails"] as const) {
      h.mockDraft = off;
      const page = await model();
      expect(page.mockBoards).toBeNull();
      expect(JSON.stringify(page)).not.toMatch(/mock draft/i);
    }
    h.mockDraft = true;
    expect((await model()).mockBoards).toEqual({ from: null });
    h.mockDraft = false;
  });
});
