import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MEMBERSHIP_SETTINGS,
  type MembershipSettings,
} from "@/lib/membership/default-settings";

const m = vi.hoisted(() => ({ load: vi.fn(), mock: vi.fn() }));
vi.mock("@/lib/mock-draft/settings-store", () => ({
  getMockDraftSettings: m.mock,
  isMockDraftEnabled: async () => (await m.mock()).feature.enabled,
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/membership/settings", () => ({ loadMembershipSettingsStrict: m.load }));
// Not the real values, so a number typed into a page by hand is caught.
vi.mock("@/lib/sleeper-handle/limit", async (original) => ({
  ...(await original<object>()),
  SLEEPER_CHANGE_DAYS: 31,
}));
vi.mock("@/lib/membership/share-picture-token", async (original) => ({
  ...(await original<object>()),
  SHARE_PICTURE_DAYS: 8,
}));
vi.mock("@/lib/account-tracking/league-activity", async (original) => ({
  ...(await original<object>()),
  MAX_LEAGUES_PER_ACCOUNT: 61,
}));
vi.mock("@/lib/league-maintenance", async (original) => ({
  ...(await original<object>()),
  BLUEPRINT_CACHE_RETENTION_DAYS: 15,
}));
vi.mock("@/lib/account-tracking/store", async (original) => ({
  ...(await original<object>()),
  LOGIN_EVENT_RETENTION_DAYS: 91,
}));
vi.mock("@/lib/membership/first-charge", async (original) => ({
  ...(await original<object>()),
  FIRST_CHARGE_MAX_DAYS: 611,
}));

import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";
import { membershipFacts } from "./membership-facts";
import { defaultMockDraftSettings } from "@/lib/mock-draft/settings-rules";

const mockSettings = (enabled: boolean, retention = {}) => {
  const defaults = defaultMockDraftSettings();
  return { ...defaults, feature: { enabled }, retention: { ...defaults.retention, ...retention } };
};

const settings = (over: Partial<MembershipSettings> = {}): MembershipSettings => ({
  ...DEFAULT_MEMBERSHIP_SETTINGS,
  ...over,
});
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.mock.mockResolvedValue(mockSettings(false));
});

const BOARD_TERMS =
  "A free account can have 2 ranking boards. Beacon Plus has up to 25. If a membership ends, no board is deleted. A free account with more than 2 can read and delete them, and can edit them again once it is down to 2.";

describe("membershipFacts", () => {
  it("words the settings, not the defaults", () => {
    const facts = membershipFacts(
      settings({
        programStartsOn: "2027-03-15",
        graceDays: 1,
        manualActivationHours: 48,
        season: { ...DEFAULT_MEMBERSHIP_SETTINGS.season, startMonth: 9, startDay: 2 },
      }),
      new Date("2027-01-01T12:00:00Z"),
    );
    expect(facts).toMatchObject({
      gamePlanCost:
        "The Game Plan is free until March 15, 2027. From that date it is part of Beacon Plus, a paid membership.",
      seasonFirstDay: "September 2",
      seasonLastDay: "January 31",
      priceDropMonth: "October",
      graceDays: "1 day",
      confirmHours: "48 hours",
      reviewCodeLife: "expires 12 months after we issue it, or after Beacon Plus starts if that is later",
    });
  });

  it("follows the start date and a grace of none", () => {
    const facts = membershipFacts(settings({ graceDays: 0 }), new Date("2027-02-01T05:00:00Z"));
    expect(facts.gamePlanCost).toBe("The Game Plan is part of Beacon Plus, a paid membership.");
    expect(facts.graceDays).toBeNull();
  });

  it("words the ranking board limit only while its switch is on", () => {
    const now = new Date("2027-02-01T05:00:00Z");
    expect(membershipFacts(settings(), now).rankingBoards).toBeNull();
    const features = { ...DEFAULT_MEMBERSHIP_SETTINGS.features, "ranking-boards": { premium: true } };
    expect(membershipFacts(settings({ features }), now).rankingBoards).toBe(BOARD_TERMS);
  });
});

describe("the legal pages", () => {
  it("shows the figures the admin set", async () => {
    m.load.mockResolvedValue(settings({ graceDays: 9, manualActivationHours: 36 }));
    const terms = text(renderToStaticMarkup(await TermsPage()));
    expect(terms).toContain("9 days");
    expect(terms).toContain("36 hours");
    expect(terms).toContain("August 1");
  });

  it("says what a member has in ranking boards, and gives no figure it cannot read", async () => {
    const terms = async () => text(renderToStaticMarkup(await TermsPage()));
    m.load.mockResolvedValue(settings());
    expect(await terms()).not.toContain("A free account can have");
    const features = { ...DEFAULT_MEMBERSHIP_SETTINGS.features, "ranking-boards": { premium: true } };
    m.load.mockResolvedValue(settings({ features, programStartsOn: "2020-01-01" }));
    expect(await terms()).toContain(BOARD_TERMS);
    m.load.mockRejectedValue(new Error("down"));
    expect(await terms()).toContain("There is a limit on how many ranking boards one account can have.");
  });

  it("prints the limits the code keeps", async () => {
    m.load.mockResolvedValue(settings());
    const terms = text(renderToStaticMarkup(await TermsPage()));
    expect(terms).toContain("then once every 31 days. Clearing");
    expect(terms).toContain("every link stops doing so after about 8 days.");
    const privacy = text(renderToStaticMarkup(await PrivacyPage()));
    expect(privacy).toContain("lists up to 61 of the leagues, and");
    expect(privacy).toContain("is deleted about 15 days after it was last worked out.");
    expect(privacy).toContain("is deleted after 91 days.");
  });

  it("says the pass price comes down only while it does", async () => {
    const steps = "comes down in monthly steps";
    const terms = async () => text(renderToStaticMarkup(await TermsPage()));
    m.load.mockResolvedValue(settings());
    expect(await terms()).toContain(`${steps}, starting in October. A renewal is charged`);
    m.load.mockResolvedValue(
      settings({ season: { ...DEFAULT_MEMBERSHIP_SETTINGS.season, stepDownCents: 0 } }),
    );
    expect(await terms()).not.toContain(steps);
    expect(await terms()).toContain("next charged on August 1. A renewal is charged");
    m.load.mockRejectedValue(new Error("down"));
    expect(await terms()).toContain(`${steps}. A renewal is charged`);
  });

  it("still renders, with no membership figure, when the settings cannot be read", async () => {
    m.load.mockRejectedValue(new Error("down"));
    const terms = text(renderToStaticMarkup(await TermsPage()));
    expect(terms).toContain("Beacon Plus memberships");
    for (const figure of ["7 days", "August 1", "January 31", "February 1", "12 months"]) {
      expect(terms).not.toContain(figure);
    }
  });

  it.each([
    ["terms", TermsPage],
    ["privacy", PrivacyPage],
  ])("%s keeps one h1, unskipped headings and links that land", async (_name, Page) => {
    m.load.mockResolvedValue(settings());
    const html = renderToStaticMarkup(await Page());
    const levels = [...html.matchAll(/<h([1-6])/g)].map((h) => Number(h[1]));
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1));
    for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) expect(html).toContain(`id="${id}"`);
  });
});

it("the terms say what a payment dispute does to a renewal", async () => {
  m.load.mockResolvedValue(settings());
  const terms = text(renderToStaticMarkup(await TermsPage()));
  expect(terms).toContain(
    "During that time you cannot buy a plan by card or bank account, turn a renewal back on or change the plan it is for. If checkout offers PayPal or Venmo, you can still pay for a plan that way, unless the stopped renewal is for a bigger plan than the one you want.",
  );
  expect(terms).toContain("unless you canceled it yourself or the renewal date has passed");
  expect(terms).toContain("so does a season pass renewal that was still to start after monthly");
  expect(terms).toContain(
    "Card and bank purchases of Beacon Plus and changes to a renewal then stay off on your account until we turn them back on.",
  );
  expect(terms).toContain("Where checkout offers PayPal or Venmo, you can still buy a plan that way.");
  expect(terms).not.toContain("you can buy a plan again");
  expect(terms).toContain("A payment gives no credit while a dispute about it is open at your bank");
});

it("a dispute is of any payment, since a bank payment can be disputed too", async () => {
  m.load.mockResolvedValue(settings());
  const terms = text(renderToStaticMarkup(await TermsPage()));
  expect(terms).toContain("If you dispute a payment with your bank while a review is in progress");
  expect(terms).toContain("If you dispute a payment for a membership with your bank, your renewal is stopped");
  expect(terms).not.toContain("dispute a card payment");
  const privacy = text(renderToStaticMarkup(await PrivacyPage()));
  expect(privacy).toContain("If a payment is disputed, Stripe tells us");
  expect(privacy).not.toContain("card payment is disputed");
});

it("the terms say a purchase too far ahead to renew is one payment, by the code's limit", async () => {
  m.load.mockResolvedValue(settings());
  const terms = text(renderToStaticMarkup(await TermsPage()));
  expect(terms).toContain(
    "where the renewal price and date are shown. There is an exception. If you buy so far ahead that the first renewal would be more than 611 days away, such as a pass for a season after one you already have, the purchase is one payment that does not renew, and checkout says so.",
  );
});

it("each legal page carries the date of its last change", async () => {
  m.load.mockResolvedValue(settings());
  expect(renderToStaticMarkup(await TermsPage())).toContain('<time dateTime="2026-12-30">December 30, 2026</time>');
  expect(renderToStaticMarkup(await PrivacyPage())).toContain('<time dateTime="2026-12-30">December 30, 2026</time>');
});

it("the privacy page is true for a member who pays from a bank account", async () => {
  m.load.mockResolvedValue(settings());
  const privacy = text(renderToStaticMarkup(await PrivacyPage()));
  expect(privacy).toContain("Stripe saves your payment method so that we can charge the renewals.");
  expect(privacy).toContain("We do not store your card number or bank details");
  expect(privacy).toContain("update the payment method Stripe has saved for it");
  expect(privacy).not.toMatch(/saves your card|declined cards?\b|To charge a card/);
});

it("the terms date a review code from the later start, and renew any payment made at Stripe", async () => {
  m.load.mockResolvedValue(settings());
  const terms = text(renderToStaticMarkup(await TermsPage()));
  expect(terms).toContain(
    "expires 12 months after we issue it, or after Beacon Plus starts if that is later. If you",
  );
  expect(terms).toContain("by card, digital wallet or bank account, renews automatically until you cancel it.");
  expect(terms).toContain("PayPal and Venmo payments are one payment for one period and never renew.");
});

it("the privacy page covers what is posted, stored in the browser and kept on suspension", async () => {
  m.load.mockResolvedValue(settings());
  const privacy = text(renderToStaticMarkup(await PrivacyPage()));
  expect(privacy).toContain("trades, waiver claims, free agent pickups and matchups");
  expect(privacy).toContain("Some browsers remove some of these sooner.");
  expect(privacy).toContain("the id of a completed donation or order");
  expect(privacy).toContain("If we suspend an account or lift a suspension, we keep a history of it");
  expect(privacy).toContain("Any history of suspensions is kept for the same time.");
});

it("the privacy page says which passwords pass through our server", async () => {
  m.load.mockResolvedValue(settings());
  const privacy = text(renderToStaticMarkup(await PrivacyPage()));
  expect(privacy).toContain(
    "the new password, and your current one if we ask for it, passes through our server",
  );
});

describe("mock drafts on the legal pages", () => {
  const BEFORE =
    "Mock drafts are free with an account. Until March 15, 2027, any account can use its own ranking boards, or one offered by our staff, in a mock draft. From that date this is part of Beacon Plus.";
  const AFTER =
    "Mock drafts are free with an account. Using your own ranking boards, or one offered by our staff, in a mock draft is part of Beacon Plus.";
  const ENDS =
    "If your membership ends during a mock draft, the rankings you already chose stay in that draft until it ends.";
  const CARD = "A public draft card for your mock draft team is off until you turn it on";
  const terms = async () => text(renderToStaticMarkup(await TermsPage()));
  const privacy = async () => text(renderToStaticMarkup(await PrivacyPage()));

  it("says nothing while the switch is off or cannot be read", async () => {
    m.load.mockResolvedValue(settings());
    for (const read of [
      () => m.mock.mockResolvedValue(mockSettings(false)),
      () => m.mock.mockRejectedValue(new Error("down")),
    ]) {
      read();
      expect(await terms()).not.toMatch(/mock draft/i);
      expect(await privacy()).not.toMatch(/mock draft|draft card/i);
    }
  });

  it("words the terms by the paywall start date", async () => {
    m.mock.mockResolvedValue(mockSettings(true));
    m.load.mockResolvedValue(settings({ programStartsOn: "2099-03-15" }));
    expect(await terms()).toContain("Until March 15, 2099, any account");
    m.load.mockResolvedValue(settings({ programStartsOn: "2020-01-01" }));
    const page = await terms();
    for (const line of [AFTER, ENDS, CARD]) expect(page).toContain(line);
    expect(page).not.toContain("From that date this is part of Beacon Plus.");
    expect(membershipFacts(settings({ programStartsOn: "2027-03-15" }), new Date("2027-01-01T12:00:00Z")).mockBoards).toBe(BEFORE);
  });

  it("keeps the card terms but no board terms when boards are free or unread", async () => {
    m.mock.mockResolvedValue(mockSettings(true));
    const features = { ...DEFAULT_MEMBERSHIP_SETTINGS.features, "mock-draft-boards": { premium: false } };
    for (const read of [
      () => m.load.mockResolvedValue(settings({ features })),
      () => m.load.mockRejectedValue(new Error("down")),
    ]) {
      read();
      const page = await terms();
      expect(page).toContain(CARD);
      expect(page).not.toContain("Mock drafts are free");
      expect(page).not.toContain(ENDS);
    }
  });

  it("gives the times the admin set on the privacy page", async () => {
    m.load.mockResolvedValue(settings());
    m.mock.mockResolvedValue(mockSettings(true, { chatDays: 41, unusedRoomHours: 37, pausedRoomHours: 53 }));
    const page = await privacy();
    expect(page).toContain("unused for 37 hours");
    expect(page).toContain("returns to for 53 hours");
    expect(page).toContain("keep writing in the chat for 30 minutes after the draft finishes");
    expect(page).toMatch(/All chat messages.*deleted about 41 days after/);
    expect(page).toContain("A public draft card is made only if you turn it on.");
    expect(page).toContain("your name and team name are removed from your old teams");
  });
});
