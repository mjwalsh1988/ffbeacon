/**
 * The sales page, the terms and checkout must state the rule the code follows.
 * Each reader-facing text is read back as a rule, turned into a date with this
 * file's own calendar arithmetic, and compared with what a code really gets.
 * Then every surface that shows one code's date has to name the same day.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MEMBERSHIP_SETTINGS,
  mergeMembershipSettings,
  type MembershipSettings,
} from "./default-settings";

const m = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/lib/membership/settings", () => ({ loadMembershipSettingsStrict: m.load }));

import TermsPage from "@/app/terms/page";
import { IncludedReviewState } from "@/components/commerce/included-review-state";
import { planChoice, REVIEW_CODE_NOTE } from "@/components/membership/checkout-copy";
import { CheckoutPlanField } from "@/components/membership/checkout-plan-field";
import { CheckoutReviewField } from "@/components/membership/checkout-review-field";
import { memberReviewRows } from "@/components/membership/member-review-rows";
import { evaluateCoupon } from "@/lib/commerce/coupons";
import type { Coupon, Order } from "@/lib/commerce/types";
import { renderOrderEmail } from "@/lib/email/order-emails";
import type { MembershipPreview } from "./checkout";
import { buildPlusPage } from "./plus-page";
import { reviewCodeExpiry, reviewCodeLifeSentence } from "./review-code-life";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");

const eastern = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(at);

/** `months` after a YYYY-MM-DD day, held to the end of a shorter month. */
function monthsAfter(day: string, months: number): string {
  const [y, mo, d] = day.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, mo - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, mo - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

const RULE = /expires (\d+) months? after we issue it(, or after Beacon Plus starts if that is later)?/g;

/** Every length of time in a text, in months. Days and weeks are never the rule. */
function lengths(said: string): number[] {
  const found = said.matchAll(/\b(half an?|a|an|one|\d+)[ -](year|month|week|day)s?\b/gi);
  return [...found].map(([, count, unit]) => {
    const n = /^half/i.test(count) ? 0.5 : /^(a|an|one)$/i.test(count) ? 1 : Number(count);
    return unit.toLowerCase() === "year" ? n * 12 : unit.toLowerCase() === "month" ? n : NaN;
  });
}

/** The sentences that speak of a code or a review. */
const aboutCodes = (said: string) => (said.match(/[^.?!]+[.?!]?/g) ?? []).filter((s) => /\b(codes?|reviews?)\b/i.test(s)).join(" ");

/** The other places a buyer reads about the code. None of them states how long it lasts. */
function otherTexts(settings: MembershipSettings, now: Date): Record<string, string> {
  const quote = {
    listCents: 8999,
    seasonReductionCents: 0,
    startsAt: "2027-03-01T05:00:00Z",
    endsAt: "2028-03-01T05:00:00Z",
    startsNow: false,
    basicReviewCents: 1500,
    reviewCodeLife: "",
    freeByCoupon: false,
    addOnOffers: [{ kind: "basic", priceCents: 500, listCents: 1500 }],
  } as unknown as MembershipPreview;
  const prices = { basic: 1500, premium: 3000 };
  const labels = [
    <CheckoutPlanField
      key="plan"
      number="01"
      choices={[planChoice("yearly", quote, prices), planChoice("season", quote, prices)]}
      codeLife=""
      plan="yearly"
      onPick={() => {}}
    />,
    <CheckoutReviewField key="add" number="02" quote={{ ...quote, seasonReductionCents: 500 }} addOn={null} onChange={() => {}} />,
    <CheckoutReviewField key="free" number="03" quote={{ ...quote, freeByCoupon: true }} addOn={null} onChange={() => {}} />,
  ]
    .map((field) => text((renderToStaticMarkup(field).match(/<label[\s\S]*?<\/label>/g) ?? []).join(" ")))
    .join(" ");
  const faq = buildPlusPage({
    now,
    settings,
    plans: { season: { priceCents: 4499, badge: null }, yearly: { priceCents: 8999, badge: null } },
    reviewPrices: prices,
    payments: { card: true, paypal: true, venmo: true },
    member: null,
  })
    .faq.map((f) => `${f.question} ${f.answer}`)
    .join(" ");
  const email = (addOn: number) =>
    renderOrderEmail(
      "E14",
      {
        id: "o",
        order_number: "FFB-1",
        context: { kind: "membership", includedReview: "basic", reviewAddOnCents: addOn },
      } as unknown as Order,
      { code: "PLUS1", codeExpiresAt: "2028-02-02T04:59:59.999Z", reviewName: "Basic Review" },
    ).text;
  // The answers are read even when none of them speaks of the review.
  expect(faq.length).toBeGreaterThan(0);
  return {
    note: REVIEW_CODE_NOTE,
    labels,
    faq: aboutCodes(faq),
    included: email(0),
    added: email(500),
  };
}

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
});

async function statements(settings: MembershipSettings, now: Date) {
  m.load.mockResolvedValue(settings);
  const sales = buildPlusPage({
    now,
    settings,
    plans: { season: { priceCents: 4499, badge: null }, yearly: { priceCents: 8999, badge: null } },
    reviewPrices: { basic: 1500, premium: 3000 },
    payments: { card: true, paypal: true, venmo: true },
    member: null,
  }).reviewIncluded!;
  const terms = renderToStaticMarkup(await TermsPage());
  const section = text(terms.split("The included team review")[1].split("<h4")[0]);
  const checkout = renderToStaticMarkup(
    <CheckoutPlanField
      number="01"
      choices={[{ plan: "yearly", title: "Yearly", access: "", review: null, givesCode: true }]}
      codeLife={reviewCodeLifeSentence(settings, now, "The review code")}
      plan="yearly"
      onPick={() => {}}
    />,
  );
  return { sales, terms: section, checkout: text(checkout.match(/<p[^>]*>.*?<\/p>/)![0]) };
}

describe("every statement of the rule agrees with the code", () => {
  const cases = ["2027-02-01", "2027-03-15"].flatMap((start) =>
    [12, 9].flatMap((months) =>
      [`${start.slice(0, 4)}-01-05T17:00:00Z`, "2027-06-20T17:00:00Z"].map(
        (now) => [start, months, now] as const,
      ),
    ),
  );

  it.each(cases)("program start %s, %i months, read at %s", async (start, months, now) => {
    const settings = mergeMembershipSettings({
      sales: { enabled: true },
      programStartsOn: start,
      perks: { validMonths: months },
    });
    const issued = ["2027-01-10T17:00:00Z", "2027-02-20T17:00:00Z", "2027-05-31T17:00:00Z", "2028-02-29T17:00:00Z"]
      .map((iso) => new Date(iso))
      .filter((at) => at >= new Date(now));
    for (const [where, said] of Object.entries(await statements(settings, new Date(now)))) {
      const rules = [...said.matchAll(RULE)];
      expect(rules, where).toHaveLength(1);
      // A second length of time would be a second rule, in months or otherwise.
      expect(lengths(said), where).toEqual([months]);
      expect(said, where).not.toContain("counted from");
      for (const at of issued) {
        const day = eastern(at);
        const from = rules[0][2] && start > day ? start : day;
        expect(monthsAfter(from, Number(rules[0][1])), `${where}, issued ${day}`).toBe(
          eastern(reviewCodeExpiry(at, settings)),
        );
      }
    }
    for (const [where, said] of Object.entries(otherTexts(settings, new Date(now)))) {
      if (where !== "faq") expect(said.length, where).toBeGreaterThan(0);
      expect([...said.matchAll(RULE)], where).toEqual([]);
      expect(lengths(said).filter((n) => n !== months), where).toEqual([]);
    }
  });

  it("would catch a length given in days or in years", () => {
    expect(lengths("The code is good for half a year.")).toEqual([6]);
    expect(lengths("It is good for a year.")).toEqual([12]);
    expect(lengths("It stops after 180 days.")).toEqual([NaN]);
  });
});

describe("one place writes the rule", () => {
  const root = process.cwd();
  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return files(path);
      return /\.tsx?$/.test(name) && !/\.test(-support)?\.tsx?$/.test(name) ? [path] : [];
    });
  }
  const using = (words: string) =>
    ["app", "components", "lib"]
      .flatMap((dir) => files(join(root, dir)))
      .filter((path) => readFileSync(path, "utf8").includes(words))
      .map((path) => relative(root, path).replaceAll("\\", "/"))
      .sort();

  it("keeps the words in one module", () => {
    expect(using("after we issue it")).toEqual(["lib/membership/review-code-life.ts"]);
  });

  it("reads the month count only there and in the admin settings", () => {
    expect(using("validMonths")).toEqual([
      "app/admin/membership/settings/form-model.ts",
      "components/admin/membership-settings-form.tsx",
      "lib/membership/default-settings.ts",
      "lib/membership/review-code-life.ts",
    ]);
  });
});

describe("one code, one last day everywhere", () => {
  const expiresAt = reviewCodeExpiry(new Date("2026-12-26T17:00:00Z"), {
    ...DEFAULT_MEMBERSHIP_SETTINGS,
    programStartsOn: "2027-02-01",
  }).toISOString();

  it("names February 1, 2028 on the membership page, the order page and the email", () => {
    const { rows } = memberReviewRows({
      codes: [
        {
          couponId: "c",
          code: "PLUS1",
          productName: "Basic Review",
          expiresAt,
          state: "available",
          usedOnOrderNumber: null,
          sourceOrderId: "o",
        },
      ],
      periods: [],
      orders: {},
      used: {},
      now: new Date("2027-01-01T00:00:00Z"),
    });
    expect(rows[0].sentence).toBe("Works on one team through February 1, 2028.");

    const order = renderToStaticMarkup(
      <IncludedReviewState
        included="basic"
        paymentStatus="paid"
        perk={{ code: "PLUS1", productName: "Basic Review", expiresAt, state: "available", usedOnOrderNumber: null }}
      />,
    );
    expect(order).toContain("Use it by Feb 1, 2028.");

    const email = renderOrderEmail(
      "E14",
      { id: "o", order_number: "FFB-1", context: { kind: "membership", includedReview: "basic" } } as unknown as Order,
      { code: "PLUS1", codeExpiresAt: expiresAt, reviewName: "Basic Review" },
    );
    expect(email.text).toContain("Expires: Feb 1, 2028, 11:59 PM EST");
  });

  it("is redeemable late on that day and not after it", () => {
    const coupon = { is_active: true, expires_at: expiresAt, max_redemptions_per_user: 1 } as Coupon;
    const redeem = (now: string) =>
      evaluateCoupon(
        coupon,
        { id: "p", family: "team-review", price_cents: 495 },
        { total: 0, byUser: 0 },
        new Date(now),
      ).ok;
    expect(redeem("2028-02-01T17:00:00Z")).toBe(true);
    expect(redeem("2028-02-02T04:59:59.000Z")).toBe(true);
    expect(redeem("2028-02-02T05:00:00Z")).toBe(false);
  });
});
