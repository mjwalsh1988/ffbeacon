import { describe, expect, it } from "vitest";
import { mergeMembershipSettings } from "./default-settings";
import { buildPlusPage, type PlusPageInput } from "./plus-page";

const plan = (priceCents: number) => ({ priceCents, badge: null });
const ALL = { monthly: plan(799), season: plan(4499), yearly: plan(8999) };

const page = (over: Partial<PlusPageInput> = {}) =>
  buildPlusPage({
    now: new Date("2026-12-23T17:00:00Z"),
    settings: mergeMembershipSettings({ sales: { enabled: true } }),
    plans: ALL,
    reviewPrices: { basic: 1500, premium: 3000 },
    payments: { card: true, paypal: true, venmo: true },
    member: null,
    ...over,
  });

describe("the notice before the paywall date", () => {
  it("gives the season pass its own start date", () => {
    expect(page().notice).toBe(
      "Game Plan is free for everyone until February 1, 2027. If you join before then, you pay today. Monthly and yearly start on February 1, 2027. The season pass starts on August 1, 2027.",
    );
  });

  it("names only the plans on sale", () => {
    const { season, monthly } = ALL;
    expect(page({ plans: { season } }).notice).toContain(
      "you pay today. The season pass starts on August 1, 2027.",
    );
    expect(page({ plans: { monthly, season } }).notice).toContain("Monthly starts on February 1, 2027.");
    expect(page({ plans: { monthly } }).notice).toContain(
      "you pay today and your membership starts on February 1, 2027",
    );
  });

  it("points to monthly only when it is sold", () => {
    expect(page({ plans: { season: ALL.season } }).plans[0].accessNote).toBe("The pass starts August 1.");
  });
});

describe("the written answers", () => {
  const answer = (model: ReturnType<typeof page>, question: string) =>
    model.faq.find((f) => f.question === question)?.answer;

  it("says a pass bought between seasons waits, and one bought in season does not", () => {
    expect(answer(page(), "When does the season pass run?")).toContain("A pass bought today starts August 1, 2027.");
    const inSeason = page({ now: new Date("2027-10-15T16:00:00Z") });
    expect(answer(inSeason, "When does the season pass run?")).toContain(
      "A pass bought during the season starts right away",
    );
    expect(answer(page(), "Can I switch plans later?")).toContain("you choose at checkout what happens to it");
  });

  it("says monthly renews where it asks for the sale", () => {
    expect(page().close?.text).toContain("$7.99 a month by card and renews until you cancel.");
  });
});
