import { describe, expect, it } from "vitest";
import { isDowngrade, isUpgrade, upgradeCredit, type CreditItem } from "./credit";

const at = (iso: string) => new Date(iso);
const upgradeCreditCents = (items: CreditItem[], now: Date) => upgradeCredit(items, now).creditCents;

describe("isUpgrade and isDowngrade", () => {
  it("ranks monthly, season, yearly", () => {
    expect(isUpgrade("monthly", "season")).toBe(true);
    expect(isUpgrade("season", "yearly")).toBe(true);
    expect(isUpgrade("yearly", "monthly")).toBe(false);
    expect(isDowngrade("yearly", "season")).toBe(true);
    expect(isDowngrade("monthly", "yearly")).toBe(false);
  });

  it("is neither for the same plan", () => {
    expect(isUpgrade("season", "season")).toBe(false);
    expect(isDowngrade("season", "season")).toBe(false);
  });
});

describe("upgradeCreditCents", () => {
  // Exactly 30 days.
  const month = {
    startsAt: "2027-04-01T04:00:00Z",
    endsAt: "2027-05-01T04:00:00Z",
    netPaidCents: 799,
  };

  it("is all of it at the start", () => {
    expect(upgradeCreditCents([month], at(month.startsAt))).toBe(799);
  });

  it("is half, rounded down, in the middle", () => {
    expect(upgradeCreditCents([month], at("2027-04-16T04:00:00Z"))).toBe(399);
  });

  it("is all of it a second before the start", () => {
    expect(upgradeCreditCents([month], at("2027-04-01T03:59:59Z"))).toBe(799);
  });

  it("is nothing at and after the end", () => {
    expect(upgradeCreditCents([month], at("2027-05-01T03:59:59Z"))).toBe(0);
    expect(upgradeCreditCents([month], at(month.endsAt))).toBe(0);
    expect(upgradeCreditCents([month], at("2027-06-01T00:00:00Z"))).toBe(0);
  });

  it("credits a season that has not started in full", () => {
    const season = {
      startsAt: at("2027-08-01T04:00:00Z"),
      endsAt: at("2028-02-01T05:00:00Z"),
      netPaidCents: 4499,
    };
    expect(upgradeCreditCents([season], at("2027-03-15T00:00:00Z"))).toBe(4499);
  });

  it("rounds each item down before adding", () => {
    expect(upgradeCreditCents([month, month], at("2027-04-16T04:00:00Z"))).toBe(798);
  });

  it("is never negative", () => {
    expect(upgradeCreditCents([], at(month.startsAt))).toBe(0);
    expect(upgradeCreditCents([{ ...month, netPaidCents: -500 }], at(month.startsAt))).toBe(0);
    const backwards = { ...month, startsAt: month.endsAt, endsAt: month.startsAt };
    expect(upgradeCreditCents([backwards], at("2027-01-01T00:00:00Z"))).toBe(0);
  });
});
