/** The members list, one member's state, and the history pages. */

import { describe, expect, it } from "vitest";
import {
  loadMemberDetail,
  loadMembers,
  renewalChargeWords,
  smallerRenewalPlans,
  summarizeMember,
  type RenewalSummary,
} from "./admin";
import { fakeDb } from "./test-db";
import type { MembershipPeriod } from "./types";

const NOW = new Date("2026-12-26T17:00:00Z");
const period = (over: Partial<MembershipPeriod> = {}): MembershipPeriod => ({
  id: "p",
  userId: "u",
  plan: "monthly",
  startsAt: "2027-02-01T05:00:00.000Z",
  endsAt: "2027-03-01T05:00:00.000Z",
  seasonYear: null,
  source: "order",
  orderId: "o",
  subscriptionId: null,
  revokedAt: null,
  revokedReason: null,
  ...over,
});
const renewal = (over: Partial<RenewalSummary> = {}): RenewalSummary => ({
  plan: "monthly",
  status: "active",
  cancel_at_period_end: false,
  current_period_end: "2027-03-01T05:00:00.000Z",
  renewal_amount_cents: 799,
  metadata: {},
  ...over,
});
const refundedEarly = period({ revokedAt: "2026-12-24T17:00:00.000Z", revokedReason: "refund" });

describe("summarizeMember", () => {
  it("shows no window for access that was refunded before it started", () => {
    expect(summarizeMember("u", [refundedEarly], null, NOW)).toMatchObject({
      states: ["never-started"],
      window: null,
      plan: "monthly",
    });
  });

  it("shows an older real period instead of one that never started", () => {
    const old = period({ id: "old", startsAt: "2026-10-01T04:00:00.000Z", endsAt: "2026-11-01T04:00:00.000Z" });
    expect(summarizeMember("u", [refundedEarly, old], null, NOW)).toMatchObject({
      states: ["ended"],
      window: { startsAt: old.startsAt, endsAt: old.endsAt },
    });
  });

  it("gives access still to come its own state", () => {
    expect(summarizeMember("u", [period()], null, NOW).states).toEqual(["starts-later"]);
    expect(summarizeMember("u", [period({ plan: "comp" })], null, NOW).states).toEqual(["starts-later", "comp"]);
  });

  it("claims no state for an account with no periods", () => {
    expect(summarizeMember("u", [], null, NOW)).toMatchObject({ states: [], plan: null, window: null });
  });
});

describe("a renewal in words", () => {
  const stopping = renewal({ metadata: { cancel_at: Date.parse("2027-08-01T04:00:00Z") / 1000 } });

  it("promises no charge for a renewal set to stop", () => {
    expect(renewalChargeWords(stopping)).toContain("Set to stop Aug 1, 2027");
    expect(renewalChargeWords(stopping)).not.toContain("Next charge");
    expect(summarizeMember("u", [], stopping, NOW).states).toEqual(["stopping"]);
  });

  it("says where any other renewal stands", () => {
    expect(renewalChargeWords(renewal())).toContain("Next charge $7.99 on Mar 1, 2027");
    expect(renewalChargeWords(renewal({ cancel_at_period_end: true }))).toContain("Off.");
    expect(renewalChargeWords(renewal({ status: "pending" }))).toContain("Being set up.");
    expect(renewalChargeWords(renewal({ status: "past_due" }))).toContain("being retried");
    expect(renewalChargeWords(renewal({ current_period_end: null }))).toBe("No charge date is set.");
  });

  it("offers a smaller plan only while the renewal is on", () => {
    expect(smallerRenewalPlans(renewal({ plan: "yearly" }))).toEqual(["monthly", "season"]);
    expect(smallerRenewalPlans(renewal({ plan: "yearly", cancel_at_period_end: true }))).toEqual([]);
    expect(smallerRenewalPlans(renewal({ plan: "yearly", status: "past_due" }))).toEqual([]);
  });
});

describe("loadMembers", () => {
  it("reads past 1,000 periods and pairs each account with its own renewal", async () => {
    const id = (n: number) => String(n).padStart(5, "0");
    const db = fakeDb({
      membership_periods: Array.from({ length: 1205 }, (_, n) => ({
        id: id(n),
        user_id: `u${id(n)}`,
        plan: "monthly",
        starts_at: "2026-12-01T05:00:00.000Z",
        ends_at: "2027-01-01T05:00:00.000Z",
        revoked_at: null,
      })),
      membership_subscriptions: [
        { ...renewal(), id: "s1", user_id: "u01204", created_at: "2026-12-01" },
        { ...renewal(), id: "s2", user_id: "only-a-renewal", created_at: "2026-12-02" },
      ],
    });
    const members = await loadMembers(db.client, NOW);
    expect(members).toHaveLength(1206);
    expect(members.find((m) => m.userId === "u01204")?.states).toEqual(["active", "renewing"]);
    expect(members.find((m) => m.userId === "u00001")?.renewal).toBeNull();
    expect(members.find((m) => m.userId === "only-a-renewal")?.states).toEqual(["renewing"]);
  });
});

describe("a member's history", () => {
  it("brings a page past the end back to the last one", async () => {
    const db = fakeDb({
      membership_events: Array.from({ length: 51 }, (_, n) => ({
        id: `e${n}`,
        user_id: "u",
        kind: "note",
        created_at: new Date(Date.UTC(2026, 0, 1) + n).toISOString(),
      })),
    });
    const detail = await loadMemberDetail(db.client, "u", 99);
    expect(detail).toMatchObject({ eventsPage: 2, eventPages: 2, events: [{ id: "e0" }] });
    expect(await loadMemberDetail(db.client, "nobody", 99)).toMatchObject({ eventsPage: 1, events: [] });
  });
});
