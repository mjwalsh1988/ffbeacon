import { describe, expect, it } from "vitest";
import { offerFor } from "./offers";

const base = { salesEnabled: true, premiumNow: true, isMember: false, hasPendingMembershipOrder: false };

describe("offerFor", () => {
  it("picks the variant from premiumNow", () => {
    expect(offerFor({ ...base, tab: "overview" }).membership?.variant).toBe("after");
    expect(offerFor({ ...base, tab: "overview", premiumNow: false }).membership?.variant).toBe("before");
  });
  it.each([{ salesEnabled: false }, { isMember: true }, { hasPendingMembershipOrder: true }])(
    "shows no membership block for %o",
    (over) => {
      expect(offerFor({ ...base, ...over, tab: "overview" }).membership).toBeNull();
    },
  );
  it("limits the before notes to Power Pulse and Trade Ideas", () => {
    const before = { ...base, premiumNow: false };
    expect(offerFor({ ...before, tab: "lineups" }).membership).toBeNull();
    expect(offerFor({ ...before, tab: "power-pulse" }).membership).not.toBeNull();
    expect(offerFor({ ...before, tab: "trade-ideas" }).membership).not.toBeNull();
  });
  it("shows review notes by tab and reader", () => {
    expect(offerFor({ ...base, tab: "trade-ideas" }).reviewNote).toBeNull();
    expect(offerFor({ ...base, tab: "trade-ideas", isMember: true }).reviewNote).not.toBeNull();
    expect(offerFor({ ...base, tab: "teams" }).reviewNote).not.toBeNull();
    expect(offerFor({ ...base, tab: "transactions" })).toEqual({ membership: null, reviewNote: null, reviewRow: false });
  });
});
