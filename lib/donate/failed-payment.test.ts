import { beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/lib/email/donation-emails", () => ({ sendDonationFailedNotice: send }));

import { NOTICE_PENDING, NOTICE_SENDING, NOTICE_SENT, notifyFailedDonation } from "./failed-payment";

type Row = { status: string; last_error: string; updated_at?: string };

/** One row. The claim applies the eq and or filters it is given, and records them. */
function fake() {
  const state: { row: Row | null } = { row: null };
  const filters: { eq: [string, string][]; or: string[] } = { eq: [], or: [] };
  const admin = {
    from: () => ({
      upsert: async (values: Row) => {
        state.row ??= { ...values };
        return { error: null };
      },
      update: (patch: Partial<Row>) => {
        const wanted: [string, string][] = [];
        const chain = {
          eq: (column: string, value: string) => {
            wanted.push([column, value]);
            return chain;
          },
          or: (filter: string) => ({
            select: async () => {
              filters.eq.push(...wanted);
              filters.or.push(filter);
              const row = state.row;
              const staleBefore = /updated_at\.lt\."([^"]+)"/.exec(filter)?.[1] ?? "";
              const free =
                row?.last_error === NOTICE_PENDING ||
                (row?.last_error === NOTICE_SENDING && (row.updated_at ?? "") < staleBefore);
              const matches = wanted.every(
                ([column, value]) => column !== "status" || row?.status === value,
              );
              if (!row || !free || !matches) return { data: [], error: null };
              Object.assign(row, patch);
              return { data: [{ id: "1" }], error: null };
            },
          }),
          then: (resolve: (v: { error: null }) => void) => {
            if (state.row) Object.assign(state.row, patch);
            resolve({ error: null });
          },
        };
        return chain;
      },
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.row, error: null }) }) }),
    }),
  };
  return { admin, state, filters };
}

const donation = {
  sessionId: "cs_test_1",
  paymentIntentId: "pi_1",
  amountCents: 500,
  currency: "usd",
  livemode: false,
  surface: null,
  email: "reader@example.com",
  metadata: null,
};

beforeEach(() => {
  send.mockReset().mockResolvedValue({ ok: true, id: "re_1" });
});

describe("notifyFailedDonation", () => {
  it("sends once however often Stripe delivers, on a row no receipt run picks up", async () => {
    const { admin, state } = fake();
    expect(await notifyFailedDonation(admin, donation)).toMatchObject({ status: 200 });
    expect(await notifyFailedDonation(admin, donation)).toEqual({
      status: 200,
      reason: "already-handled",
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(state.row).toMatchObject({ status: "skipped", last_error: NOTICE_SENT });
  });

  it("asks for a retry after a failed send, and sends on that retry", async () => {
    const { admin } = fake();
    send.mockResolvedValueOnce({ ok: false, skipped: false, error: "send failed" });
    expect(await notifyFailedDonation(admin, donation)).toMatchObject({ status: 500 });
    expect(await notifyFailedDonation(admin, donation)).toMatchObject({ status: 200 });
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("asks for a retry while another delivery holds the claim", async () => {
    const { admin, state } = fake();
    state.row = {
      status: "skipped",
      last_error: NOTICE_SENDING,
      updated_at: new Date().toISOString(),
    };
    expect(await notifyFailedDonation(admin, donation)).toEqual({ status: 500, reason: "in-flight" });
    expect(send).not.toHaveBeenCalled();
  });

  it("takes over a claim left by a delivery that died", async () => {
    const { admin, state, filters } = fake();
    state.row = {
      status: "skipped",
      last_error: NOTICE_SENDING,
      updated_at: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
    };
    expect(await notifyFailedDonation(admin, donation)).toMatchObject({ status: 200 });
    expect(send).toHaveBeenCalledTimes(1);
    expect(state.row).toMatchObject({ last_error: NOTICE_SENT });
    expect(filters.eq).toEqual([
      ["stripe_session_id", "cs_test_1"],
      ["status", "skipped"],
    ]);
    expect(filters.or[0]).toMatch(
      new RegExp(
        `^last_error\\.eq\\.${NOTICE_PENDING},and\\(last_error\\.eq\\.${NOTICE_SENDING},updated_at\\.lt\\."[0-9T:.-]+Z"\\)$`,
      ),
    );
  });

  it("sends no failure email for a row that is not skipped", async () => {
    const { admin, state } = fake();
    state.row = { status: "sent", last_error: NOTICE_PENDING };
    await notifyFailedDonation(admin, donation);
    expect(send).not.toHaveBeenCalled();
  });

  it("asks for a retry while email is not configured, and sends once it is", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { admin, state } = fake();
    send.mockResolvedValueOnce({ ok: false, skipped: true });
    expect(await notifyFailedDonation(admin, donation)).toEqual({
      status: 500,
      reason: "email-disabled",
    });
    expect(state.row).toMatchObject({ last_error: NOTICE_PENDING });
    expect(await notifyFailedDonation(admin, donation)).toMatchObject({ status: 200 });
    expect(state.row).toMatchObject({ last_error: NOTICE_SENT });
    vi.restoreAllMocks();
  });
});
