import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({ claim: vi.fn(), retrieve: vi.fn(), intent: vi.fn() }));
vi.mock("@/lib/stripe/client", () => ({ retrievePaymentIntent: h.intent }));
vi.mock("@/lib/rate-limit-claim", () => ({ claimRateLimitSlot: h.claim }));
vi.mock("@/lib/donate/stripe", () => ({
  isCheckoutSessionId: (v: unknown) => typeof v === "string" && /^cs_[A-Za-z0-9_]{10,}$/.test(v),
  retrieveCheckoutSession: h.retrieve,
}));
vi.mock("@/lib/page-og", () => ({ pageShareMetadata: () => ({}) }));
vi.mock("@/components/donate/donation-complete-tracker", () => ({
  DonationCompleteTracker: () => null,
}));

import DonateThanksPage from "./page";

const ID = "cs_test_abcdefghij";

async function render(sessionId?: string) {
  const page = await DonateThanksPage({
    searchParams: Promise.resolve({ session_id: sessionId }),
  });
  return renderToStaticMarkup(page);
}

beforeEach(() => {
  h.claim.mockReset().mockResolvedValue(true);
  h.retrieve.mockReset();
  h.intent.mockReset();
});

function settling() {
  h.retrieve.mockResolvedValue({
    ok: true,
    data: {
      status: "complete",
      payment_status: "unpaid",
      amount_total: 500,
      currency: "usd",
      payment_intent: "pi_1",
      metadata: { product: "ffbeacon_donation" },
    },
  });
}

describe("/donate/thanks", () => {
  it("asks for a reload, not a second payment, when the slot is refused", async () => {
    h.claim.mockResolvedValue(false);
    const html = await render(ID);
    expect(html).toContain("Please do not pay again.");
    expect(html).toContain("Not checked yet");
    expect(html).not.toContain("there is no session in this link");
    expect(h.retrieve).not.toHaveBeenCalled();
  });

  it("says the same when the Stripe read fails", async () => {
    h.retrieve.mockResolvedValue({ ok: false, reason: "error", detail: "request failed" });
    expect(await render(ID)).toContain("Please do not pay again.");
  });

  it("keeps the no session text for a 404 and for a malformed id", async () => {
    h.retrieve.mockResolvedValue({ ok: false, reason: "error", detail: "stripe 404" });
    expect(await render(ID)).toContain("Nothing to confirm here");
    expect(await render("nonsense")).toContain("there is no session in this link");
  });

  it("does not tell a reader with an expired session that there is none", async () => {
    h.retrieve.mockResolvedValue({
      ok: true,
      data: {
        status: "expired",
        payment_status: "unpaid",
        amount_total: 500,
        metadata: { product: "ffbeacon_donation" },
      },
    });
    const html = await render(ID);
    expect(html).toContain("No completed payment");
    expect(html).not.toContain("there is no session in this link");
  });

  it("says a failed delayed payment did not go through", async () => {
    settling();
    h.intent.mockResolvedValue({ ok: true, data: { status: "requires_payment_method" } });
    const html = await render(ID);
    expect(html).toContain("Payment not completed");
    expect(html).not.toContain("still settling");
  });

  it("keeps the settling text while the payment is processing or unreadable", async () => {
    settling();
    h.intent.mockResolvedValue({ ok: true, data: { status: "processing" } });
    expect(await render(ID)).toContain("Payment still settling");
    h.intent.mockResolvedValue({ ok: false, reason: "error", detail: "request failed" });
    expect(await render(ID)).toContain("Payment still settling");
  });

  it("prints another currency with its code", async () => {
    h.retrieve.mockResolvedValue({
      ok: true,
      data: {
        status: "complete",
        payment_status: "paid",
        amount_total: 1995,
        currency: "eur",
        metadata: { product: "ffbeacon_donation" },
      },
    });
    const html = await render(ID);
    expect(html).toContain("19.95 EUR");
    expect(html).not.toContain("$19.95");
  });

  it("does not thank an order's session as a donation", async () => {
    h.retrieve.mockResolvedValue({
      ok: true,
      data: {
        status: "complete",
        payment_status: "paid",
        amount_total: 1995,
        metadata: { product: "ffbeacon_order" },
      },
    });
    const html = await render(ID);
    expect(html).toContain("Nothing to confirm here");
    expect(html).not.toContain("donation came through");
  });
});
