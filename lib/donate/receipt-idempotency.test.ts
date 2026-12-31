import { afterEach, describe, expect, it, vi } from "vitest";
import { formatAmount } from "./amounts";
import { receiptPaidAtIso, redactStripeEvent } from "./redact";
import { sendDonationFailedNotice, sendDonationReceipt } from "@/lib/email/donation-emails";

const receipt = {
  to: "reader@example.com",
  amountCents: 1995,
  currency: "usd",
  reference: "cs_test_1",
  paidAtIso: "2026-12-01T12:00:00.000Z",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("a resent donation receipt", () => {
  it("carries a key built from the session id", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "re_1" })));
    vi.stubGlobal("fetch", fetchMock);
    await sendDonationReceipt(receipt);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "donation-receipt/cs_test_1",
    );
  });

  it("gives the failed payment notice its own key from the session id", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "re_2" })));
    vi.stubGlobal("fetch", fetchMock);
    await sendDonationFailedNotice(receipt);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBe(
      "donation-failed/cs_test_1",
    );
  });

  it("counts Resend's changed-content refusal as sent, and no other 409", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const refuse = (name: string) =>
      vi.fn(async () => new Response(JSON.stringify({ name }), { status: 409 }));
    vi.stubGlobal("fetch", refuse("invalid_idempotent_request"));
    expect(await sendDonationReceipt(receipt)).toEqual({ ok: true, id: null });
    vi.stubGlobal("fetch", refuse("concurrent_idempotent_requests"));
    expect((await sendDonationReceipt(receipt)).ok).toBe(false);
    vi.restoreAllMocks();
  });

  it("is dated by the webhook's event time, and by the row when there is none", () => {
    const stored = redactStripeEvent({ created: 1_800_000_000, data: { object: {} } });
    expect(receiptPaidAtIso(stored, "2026-01-01T00:00:00Z")).toBe(
      new Date(1_800_000_000 * 1000).toISOString(),
    );
    expect(receiptPaidAtIso(null, "2026-01-01T00:00:00Z")).toBe("2026-01-01T00:00:00Z");
  });
});

describe("formatAmount", () => {
  it("prints dollars as before and other currencies with their code and decimals", () => {
    expect(formatAmount(2500, "usd")).toBe("$25");
    expect(formatAmount(1995, "eur")).toBe("19.95 EUR");
    expect(formatAmount(1995, "jpy")).toBe("1,995 JPY");
    expect(formatAmount(1995, "kwd")).toBe("1.995 KWD");
  });
});
