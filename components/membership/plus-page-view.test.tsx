import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { mergeMembershipSettings } from "@/lib/membership/default-settings";
import { buildPlusPage, type PlusPageInput } from "@/lib/membership/plus-page";
import { PlusPageView } from "./plus-page-view";

const settings = (selling = true) => mergeMembershipSettings({ sales: { enabled: selling } });

const input = (over: Partial<PlusPageInput> = {}): PlusPageInput => ({
  now: new Date("2026-12-23T17:00:00Z"),
  settings: settings(),
  plans: {
    monthly: { priceCents: 700, badge: null },
    season: { priceCents: 4000, badge: "Popular" },
    yearly: { priceCents: 9000, badge: null },
  },
  reviewPrices: { basic: 1100, premium: 2200 },
  payments: { card: true, paypal: true, venmo: true },
  member: null,
  ...over,
});

const render = (over: Partial<PlusPageInput> = {}) =>
  renderToStaticMarkup(<PlusPageView model={buildPlusPage(input(over))} />);

describe("buildPlusPage", () => {
  it("describes each plan's dates before the paywall date", () => {
    const [monthly, season, yearly] = buildPlusPage(input()).plans;
    expect(monthly.access).toBe("Access from February 1, 2027, one month at a time.");
    expect(monthly.months).toEqual([6]);
    expect(season.access).toBe("Access from August 1, 2027 through January 31, 2028.");
    expect(season.accessNote).toBe("The pass starts August 1. For access before then, choose monthly.");
    expect(season.months).toEqual([0, 1, 2, 3, 4, 5]);
    expect(yearly.access).toBe("Access from February 1, 2027 through January 31, 2028.");
    expect(yearly.months).toHaveLength(12);
  });

  it("says the pass starts later between February and July", () => {
    const season = buildPlusPage(input({ now: new Date("2027-03-10T17:00:00Z") })).plans[1];
    expect(season.accessNote).toBe("The pass starts August 1. For access before then, choose monthly.");
  });

  it("reduces the season pass mid-season and prices the add-on", () => {
    const model = buildPlusPage(input({ now: new Date("2027-10-15T16:00:00Z") }));
    const season = model.plans[1];
    expect(model.notice).toBeNull();
    expect(season.price).toBe("$25.00");
    expect(season.reductionLine).toBe("$15.00 less than the full $40.00, because part of the season has passed.");
    expect(season.access).toBe("Access from today through January 31, 2028.");
    expect(season.review).toContain("add a Basic Review at checkout for $11.00.");
    expect(season.renewal).toBe("Renews August 1, 2028 at the full $40.00 until you cancel.");
    expect(season.months).toEqual([2, 3, 4, 5]);
    expect(model.faq[0].question).toBe("Does my plan renew?");
  });

  it("keeps the written copy for the season questions", () => {
    const answers = buildPlusPage(input()).faq.map((f) => f.answer).join(" ");
    expect(answers).toContain("August 1 through January 31.");
    expect(answers).toContain("It is included in August and September. From October 1");
  });
});

describe("PlusPageView", () => {
  it("sells every plan with one h1 and the notice", () => {
    const html = render();
    expect(html.match(/<h1/g)).toHaveLength(1);
    for (const plan of ["monthly", "season", "yearly"]) expect(html).toContain(`/plus/checkout?plan=${plan}`);
    expect(html).toContain("Game Plan is free for everyone until February 1, 2027. If you join before then, you pay today.");
    expect(html).toContain("From $7.00 a month by card or bank.");
    expect(html).toContain("Start with one month");
    expect(html).toContain("FAQPage");
  });

  it("shows plans and no purchase while sales are off", () => {
    const html = render({ settings: settings(false) });
    expect(html).toContain("Beacon Plus is not on sale yet.");
    expect(html).toContain("$90.00");
    expect(html).not.toContain("/plus/checkout");
    expect(html).not.toContain("Start with one month");
    expect(html).not.toContain("If you join before then");
  });

  it("sends a member to their membership", () => {
    const html = render({ member: { through: "March 1, 2027" } });
    expect(html).toContain('href="/my-beacon/membership"');
    expect(html).toContain("You have Beacon Plus through March 1, 2027.");
    expect(html).not.toContain("See the plans");
    expect(html).not.toContain("Start with one month");
  });

  it("drops an inactive plan, and says so when none is left", () => {
    expect(render({ plans: { monthly: { priceCents: 700, badge: null } } })).not.toContain("Choose yearly");
    const none = render({ plans: {} });
    expect(none).toContain("Beacon Plus is not on sale right now. Members keep the access they have.");
    expect(none).not.toContain("/plus/checkout");
  });

  it("leaves the review section out when no review is on sale", () => {
    expect(render()).toContain("The review that comes with it");
    const html = render({ reviewPrices: { basic: null, premium: null } });
    expect(html).not.toContain("The review that comes with it");
    expect(html).not.toContain("which team review comes with them");
  });

  it("sells the ranking boards only while their switch is on", () => {
    const off = render();
    expect(off).not.toContain("ranking board");
    expect(off).toContain("Game Plan is the first Beacon Plus feature.");
    const boards = mergeMembershipSettings({ sales: { enabled: true }, features: { "ranking-boards": { premium: true } } });
    const before = render({ settings: boards });
    expect(before).toContain("Every account can have up to 25 ranking boards until February 1, 2027.");
    expect(before).toContain("From February 1, 2027 a free account has 2.");
    expect(before).not.toContain("A free account has 2");
    expect(before).toContain(
      "Beacon Plus covers the Game Plan. From February 1, 2027 it also raises the limit on ranking boards from 2 to 25.",
    );
    expect(before).not.toContain("covers the Game Plan and raises");
    // The answer is on the page and in the structured data.
    expect(before.match(/From February 1, 2027, a free account with more than 2/g)!.length).toBeGreaterThan(1);
    expect(before).not.toContain("An account with more than 2");
    const equal = structuredClone(boards);
    equal.rankingBoards = { freeLimit: 25, memberLimit: 25 };
    expect(render({ settings: equal })).not.toContain("ranking board");
    const html = render({ settings: boards, now: new Date("2027-03-10T17:00:00Z") });
    expect(html).toContain("Beacon Plus also gives you up to 25 ranking boards.");
    expect(html).toContain('id="ranking-boards"');
    expect(html).toContain("raises the limit on ranking boards from 2 to 25.");
    expect(html).toContain("A free account has 2.");
    expect(html).not.toContain("From February 1, 2027 a free account");
    expect(html).toContain("A free account with more than 2 can read and delete them");
    expect(html).not.toContain("From February 1, 2027, a free account");
    // The question and its answer are in the structured data too.
    expect(html.match(/How many ranking boards can I have\?/g)!.length).toBeGreaterThan(1);
    expect(html).not.toContain("Game Plan is the first Beacon Plus feature.");
    expect(html).not.toMatch(/unlimited/i);
  });

  it("says nothing about mock drafts while their switch is off", () => {
    expect(render()).not.toMatch(/mock draft/i);
    expect(render({ mockDraft: false, now: new Date("2027-03-10T17:00:00Z") })).not.toMatch(/mock draft/i);
  });

  it("sells ranking boards in mock drafts and says mock drafts are free with an account", () => {
    const before = render({ mockDraft: true });
    expect(before).toContain('id="mock-drafts"');
    expect(before).toContain("the draft room, mock drafts, the other league pages");
    expect(before).toContain("Mock drafts are free with an account.");
    expect(before).toContain("Until February 1, 2027, every account can do this.");
    expect(before).toContain("From February 1, 2027, using your own rankings");
    expect(before).not.toContain("With Beacon Plus you can also use your own rankings");
    expect(before).toContain("in mock drafts until February 1, 2027.");
    expect(before).toContain("From February 1, 2027 you need Beacon Plus to use your own rankings");
    expect(before).not.toContain("Game Plan is the first Beacon Plus feature.");

    const after = render({ mockDraft: true, now: new Date("2027-03-10T17:00:00Z") });
    expect(after).toContain("With Beacon Plus you can also use your own rankings");
    expect(after).toContain("You need Beacon Plus to use your own rankings");
    expect(after).not.toContain("From February 1, 2027");
    expect(after).not.toContain("every account can do this");
  });

  it("calls mock drafts free and sells nothing in them while the boards switch is off", () => {
    const free = mergeMembershipSettings({
      sales: { enabled: true },
      features: { "mock-draft-boards": { premium: false } },
    });
    const html = render({ mockDraft: true, settings: free });
    expect(html).toContain("the draft room, mock drafts, the other league pages");
    expect(html).not.toContain('id="mock-drafts"');
    expect(html).not.toContain("your own rankings");
  });

  it("follows the payment methods that are on", () => {
    const noManual = render({ payments: { card: true, paypal: false, venmo: false } });
    expect(noManual).not.toContain("PayPal");
    const noCard = render({ payments: { card: false, paypal: true, venmo: false } });
    expect(noCard).toContain("/plus/checkout?plan=yearly&amp;pay=manual");
    expect(noCard).not.toContain("by card or bank until you cancel");
    expect(noCard).not.toContain("Venmo");
  });
});
