import { beforeEach, describe, expect, it, vi } from "vitest";

const claim = vi.hoisted(() => vi.fn<(o: { bucket: string }) => Promise<boolean>>());
const checkout = vi.hoisted(() => vi.fn());
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: claim }));
vi.mock("@/lib/donate/stripe", () => ({
  createDonationCheckout: checkout,
  stripeConfigured: () => true,
}));
vi.mock("@/lib/http-origin", () => ({ isSameOrigin: () => true }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));

import { POST } from "./route";

const post = () =>
  POST(
    new Request("https://ffbeacon.com/api/donate/checkout", {
      method: "POST",
      body: JSON.stringify({ amount: 25 }),
    }),
  );
const buckets = () => claim.mock.calls.map(([options]) => options.bucket);

beforeEach(() => {
  claim.mockReset().mockResolvedValue(true);
  checkout.mockReset().mockResolvedValue({ ok: true, data: { url: "https://checkout.stripe.com/c/1" } });
});

describe("donation checkout limits", () => {
  it("claims the minute slot, then the day slot, then opens Stripe", async () => {
    expect((await post()).status).toBe(200);
    expect(buckets()).toEqual(["donate-checkout", "donate-checkout-day"]);
    expect(checkout).toHaveBeenCalledTimes(1);
  });

  it("does not use up the day when the minute limit refuses", async () => {
    claim.mockResolvedValueOnce(false);
    expect((await post()).status).toBe(429);
    expect(buckets()).toEqual(["donate-checkout"]);
    expect(checkout).not.toHaveBeenCalled();
  });

  it("refuses with the day sentence and does not call Stripe", async () => {
    claim.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const res = await post();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({
      ok: false,
      error: "That is a lot of checkouts for one day. Try again tomorrow, or use PayPal or Venmo.",
    });
    expect(checkout).not.toHaveBeenCalled();
  });
});
