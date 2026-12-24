/** Card payments off after a lost chargeback, and the admin's switch for it. */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CARD_OFF,
  cardPurchaseRefusal,
  readCardBlock,
  readCardHold,
  renewalRefusal,
  renewalRefusalAdmin,
} from "./open-chargebacks";
import { fakeDb } from "./test-db";

vi.mock("server-only", () => ({}));

type Row = Record<string, unknown>;
const order = (id: string, over: Row = {}): Row => ({
  id,
  user_id: "u",
  livemode: false,
  dispute_id: `dp_${id}`,
  dispute_status: "lost",
  context: { kind: "membership" },
  ...over,
});
const event = (kind: string, created_at: string, disputes: string[]): Row => ({
  id: created_at,
  user_id: "u",
  kind,
  created_at,
  data: { disputes },
});
const read = (orders: Row[], membership_events: Row[] = []) =>
  readCardBlock(fakeDb({ orders, membership_events }).client, "u");

beforeEach(() => vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_abc123"));

describe("readCardBlock", () => {
  it("blocks by default after a lost membership chargeback", async () => {
    expect(await read([order("a")])).toEqual({ lost: ["dp_a"], blocked: true });
  });

  it.each([
    ["one that was won", { dispute_status: "won" }],
    ["one still open", { dispute_status: "open" }],
    ["a team review", { context: { kind: "team-review" } }],
    ["the other Stripe mode", { livemode: true }],
    ["another account", { user_id: "x" }],
  ])("does not count %s", async (_name, over) => {
    expect(await read([order("a", over)])).toEqual({ lost: [], blocked: false });
  });

  it("is lifted by the admin and put back, the latest choice counting", async () => {
    const lifted = event("card_block_lifted", "2027-03-01T00:00:00Z", ["dp_a"]);
    const restored = event("card_block_restored", "2027-03-02T00:00:00Z", ["dp_a"]);
    const again = event("card_block_lifted", "2027-03-03T00:00:00Z", ["dp_a"]);
    expect((await read([order("a")], [lifted])).blocked).toBe(false);
    expect((await read([order("a")], [lifted, restored])).blocked).toBe(true);
    expect((await read([order("a")], [lifted, restored, again])).blocked).toBe(false);
  });

  it("blocks again when another chargeback is lost after the lift", async () => {
    const lifted = event("card_block_lifted", "2027-03-01T00:00:00Z", ["dp_a"]);
    expect((await read([order("a"), order("b")], [lifted])).blocked).toBe(true);
  });

  it("ignores a choice made in the other Stripe mode", async () => {
    const choice = (kind: string, day: string, livemode: boolean | null) => ({
      ...event(kind, `2027-03-${day}T00:00:00Z`, ["dp_a"]),
      data: { disputes: ["dp_a"], livemode },
    });
    const here = choice("card_block_lifted", "01", false);
    expect((await read([order("a")], [choice("card_block_lifted", "01", true)])).blocked).toBe(true);
    expect((await read([order("a")], [here, choice("card_block_restored", "02", true)])).blocked).toBe(false);
    expect((await read([order("a")], [here, choice("card_block_restored", "02", false)])).blocked).toBe(true);
    // One saved before the mode was kept still counts.
    expect((await read([order("a")], [choice("card_block_lifted", "01", null)])).blocked).toBe(false);
  });

  it("ignores another account's lift", async () => {
    const lifted = { ...event("card_block_lifted", "2027-03-01T00:00:00Z", ["dp_a"]), user_id: "x" };
    expect((await read([order("a")], [lifted])).blocked).toBe(true);
  });

  it.each(["orders", "membership_events"])("throws when %s cannot be read", async (table) => {
    const db = fakeDb({ orders: [order("a")] });
    db.failNext(table, "select");
    await expect(readCardBlock(db.client, "u")).rejects.toThrow("boom");
  });
});

describe("readCardHold", () => {
  const hold = (orders: Row[]) => readCardHold(fakeDb({ orders }).client, "u");
  it("tells an open chargeback from a lost one, the lost one first", async () => {
    expect(await hold([])).toBeNull();
    expect(await hold([order("a", { dispute_status: "open" })])).toBe("open");
    expect(await hold([order("a")])).toBe("lost");
    expect(await hold([order("a"), order("b", { dispute_status: "open" })])).toBe("lost");
  });

  it("words a loss plainly, with who to ask and the other ways to pay", () => {
    expect(CARD_OFF).toBe(
      "Beacon Plus card and bank purchases and renewals are off on this account. To ask about it, reply to your order email or write to michael@ffbeacon.com.",
    );
    expect(cardPurchaseRefusal("lost", "PayPal")).toBe(`${CARD_OFF} You can pay with PayPal now.`);
    expect(cardPurchaseRefusal("lost", "")).toBe(CARD_OFF);
    expect(renewalRefusal("lost")).toBe(CARD_OFF);
    expect(renewalRefusal("open")).toContain("while a payment dispute with your bank is open");
    expect(renewalRefusalAdmin("lost")).toContain("Allow card payments on the member's page first.");
  });
});
