/**
 * What the /plus sales page says (docs/beacon-plus-design.md section 1). Pure:
 * the settings, live prices and reader come in, the words for one state come
 * out. Prices and dates are worked out by the same rules that price an order.
 */

import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate } from "@/lib/datetime";
import { easternParts } from "@/lib/relays/eastern-time";
import type { MembershipSettings } from "./default-settings";
import { programStart } from "./features";
import { nextPeriodWindow } from "./periods";
import type { ReviewPrices } from "./review-prices";
import { seasonPassPrice, seasonWindow, targetSeasonYear } from "./seasons";
import type { MembershipPlan } from "./types";

/** A current member. */
export interface PlusMember {
  /** The last day paid for; null while a renewal just due is being processed. */
  through: string | null;
  /** Set when that access has not begun: its first day. */
  starts?: string;
}

export interface PlusPageInput {
  now: Date;
  settings: MembershipSettings;
  /** The active membership products. A missing plan is not on sale. */
  plans: Partial<Record<MembershipPlan, { priceCents: number; badge: string | null }>>;
  reviewPrices: ReviewPrices;
  /** The payment methods switched on. */
  payments: { card: boolean; paypal: boolean; venmo: boolean };
  member: PlusMember | null;
}

export interface PlusPlanRow {
  plan: MembershipPlan;
  name: string;
  badge: string | null;
  price: string;
  unit: string;
  reductionLine: string | null;
  access: string;
  accessNote: string | null;
  review: string | null;
  renewal: string;
  control: { label: string; href: string; violet: boolean } | null;
  /** Covered cells of the 12-month bar; 0 is the season's first month. */
  months: number[];
}

export interface PlusPageModel {
  member: PlusMember | null;
  /** The paragraph shown until the paywall date. */
  notice: string | null;
  /** Why nothing can be bought, when the plans still show. */
  offSale: string | null;
  plans: PlusPlanRow[];
  /** The one sentence that replaces the plans when none is for sale. */
  noPlans: string | null;
  /** The line under the masthead actions. */
  mastheadLine: string | null;
  manual: { lead: string; linkText: string; href: string } | null;
  reviewIncluded: string;
  faq: { question: string; answer: string }[];
  close: { text: string } | null;
  firstMonth: number;
}

export const NOT_ON_SALE_YET = "Beacon Plus is not on sale yet.";
export const NOT_ON_SALE_NOW = "Beacon Plus is not on sale right now. Members keep the access they have.";

const ORDER: MembershipPlan[] = ["monthly", "season", "yearly"];
const NAMES: Record<MembershipPlan, string> = { monthly: "Monthly", season: "Season pass", yearly: "Yearly" };
const UNITS: Record<MembershipPlan, string> = { monthly: "a month", season: "for one season", yearly: "a year" };

/** The last full day of a window that ends at `endsAt`. */
export function lastDay(endsAt: Date): string {
  return formatEasternLongDate(new Date(endsAt.getTime() - 1).toISOString());
}

const long = (date: Date): string => formatEasternLongDate(date.toISOString());
/** "August 1": the long date without its year. */
const monthDay = (date: Date): string => long(date).replace(/, \d{4}$/, "");

function monthName(month: number): string {
  return monthDay(new Date(Date.UTC(2027, (month - 1) % 12, 15, 12))).replace(/ \d+$/, "");
}

export function buildPlusPage(input: PlusPageInput): PlusPageModel {
  const { now, settings, reviewPrices, payments, member } = input;
  const { season } = settings;
  const opensAt = programStart(settings);
  const paywallDate = long(opensAt);
  const beforePaywall = now < opensAt;
  const premium = settings.features["game-plan"].premium;

  const manualWords = [payments.paypal ? "PayPal" : null, payments.venmo ? "Venmo" : null]
    .filter((w): w is string => w !== null)
    .join(" or ");
  const hasMethod = payments.card || manualWords !== "";
  const selling = settings.sales.enabled && hasMethod;

  // The season a buyer with nothing held would get.
  const year = targetSeasonYear(now, [], settings) ?? easternParts(now).year;
  const window = seasonWindow(year, settings);
  const firstSeasonDay = monthDay(window.startsAt);
  const lastSeasonDay = monthDay(new Date(window.endsAt.getTime() - 1));
  const stepFrom = `${monthName(season.stepFromMonth)} 1`;
  const cell = (date: Date) => (easternParts(date).month - season.startMonth + 12) % 12;
  const seasonLength = ((season.endMonth - season.startMonth + 12) % 12) + 1;

  // Before its season, a pass starts later than the other plans do.
  const passStart = nextPeriodWindow({ plan: "season", periods: [], paidAt: now, settings, seasonYear: year }).startsAt;
  const passWaits = passStart > now && passStart > opensAt;

  const row = (plan: MembershipPlan): PlusPlanRow | null => {
    const product = input.plans[plan];
    if (!product) return null;
    const bought = nextPeriodWindow({ plan, periods: [], paidAt: now, settings, seasonYear: plan === "season" ? year : null });
    const from = bought.startsAt <= now ? "today" : long(bought.startsAt);
    const through = lastDay(bought.endsAt);
    const base: PlusPlanRow = {
      plan,
      name: NAMES[plan],
      badge: product.badge,
      price: formatMoney(product.priceCents),
      unit: UNITS[plan],
      reductionLine: null,
      access: "",
      accessNote: null,
      review: null,
      renewal: "",
      control: null,
      months: [],
    };

    if (plan === "monthly") {
      base.access = beforePaywall
        ? `Access from ${paywallDate}, one month at a time.`
        : "Access from today, one month at a time.";
      base.renewal = "Renews each month by card until you cancel.";
      base.months = [cell(bought.startsAt)];
    } else if (plan === "yearly") {
      base.access = beforePaywall
        ? `Access from ${paywallDate} through ${through}.`
        : `Access from today through ${through}.`;
      if (reviewPrices.premium !== null) {
        base.review = `Comes with one Premium Review, sold on its own for ${formatMoney(reviewPrices.premium)}.`;
      }
      base.renewal = "Renews once a year by card until you cancel.";
      base.months = Array.from({ length: 12 }, (_, i) => i);
    } else {
      const price = seasonPassPrice(product.priceCents, now, year, settings);
      if (!price) return null;
      base.price = formatMoney(price.priceCents);
      base.access = `Access from ${from} through ${through}.`;
      if (passWaits) {
        const sooner = input.plans.monthly ? " For access before then, choose monthly." : "";
        base.accessNote = `The pass starts ${firstSeasonDay}.${sooner}`;
      }
      if (price.reduced) {
        base.reductionLine = `${formatMoney(price.reductionCents)} less than the full ${formatMoney(product.priceCents)}, because part of the season has passed.`;
        const addOn =
          reviewPrices.basic === null
            ? ""
            : ` You can add a Basic Review at checkout for ${formatMoney(Math.min(price.reductionCents, reviewPrices.basic))}.`;
        base.review = `A reduced pass does not include a team review.${addOn}`;
        base.renewal = `Renews ${long(seasonWindow(year + 1, settings).startsAt)} at the full ${formatMoney(product.priceCents)} until you cancel.`;
      } else {
        if (reviewPrices.basic !== null) {
          base.review = `Comes with one Basic Review, sold on its own for ${formatMoney(reviewPrices.basic)}.`;
        }
        base.renewal = `Renews every ${firstSeasonDay} by card until you cancel.`;
      }
      const first = bought.startsAt > now ? bought.startsAt : now > opensAt ? now : opensAt;
      const start = cell(first);
      base.months = Array.from({ length: Math.max(0, seasonLength - start) }, (_, i) => start + i);
    }

    if (!payments.card) base.renewal = "One payment for one period. It does not renew.";
    if (selling) {
      const labels: Record<MembershipPlan, string> = {
        monthly: "Start monthly",
        season: "Choose the season pass",
        yearly: "Choose yearly",
      };
      base.control = {
        label: labels[plan],
        href: `/plus/checkout?plan=${plan}${payments.card ? "" : "&pay=manual"}`,
        violet: plan === "monthly",
      };
    }
    return base;
  };

  const rows = hasMethod ? ORDER.map(row).filter((r): r is PlusPlanRow => r !== null) : [];
  const monthly = rows.find((r) => r.plan === "monthly");
  const offered = selling && rows.length > 0;

  let joining = "";
  if (offered && passWaits && rows.some((r) => r.plan === "season")) {
    const sooner = rows.filter((r) => r.plan !== "season").map((r) => r.plan);
    const others =
      sooner.length > 0
        ? ` ${sooner.join(" and ").replace(/^./, (c) => c.toUpperCase())} ${sooner.length > 1 ? "start" : "starts"} on ${paywallDate}.`
        : "";
    joining = ` If you join before then, you pay today.${others} The season pass starts on ${long(passStart)}.`;
  } else if (offered) {
    joining = ` If you join before then, you pay today and your membership starts on ${paywallDate}, so no paid days are used up early.`;
  }
  const notice =
    beforePaywall && premium
      ? `Game Plan is free for everyone until ${paywallDate}.${joining}`
      : null;

  let mastheadLine: string | null = null;
  if (member?.starts) {
    mastheadLine = `Your membership starts ${member.starts} and runs through ${member.through}.`;
  } else if (member) {
    mastheadLine = member.through
      ? `You have Beacon Plus through ${member.through}.`
      : "You have Beacon Plus. Your renewal is being processed.";
  } else if (rows.length > 0 && !settings.sales.enabled) {
    mastheadLine = NOT_ON_SALE_YET;
  } else if (offered && monthly) {
    mastheadLine = payments.card
      ? `From ${monthly.price} a month by card. Cancel any time and keep the days you paid for.`
      : `From ${monthly.price} a month with ${manualWords}, one payment for one period.`;
  }

  const stepMonth = ((season.stepFromMonth - season.startMonth + 12) % 12) || 12;
  const includedMonths = Array.from({ length: stepMonth }, (_, i) => monthName(((season.startMonth - 1 + i) % 12) + 1));

  const faq = [
    ...(beforePaywall && premium
      ? [
          {
            question: "Is Game Plan free right now?",
            answer: `Yes. It is free for everyone until ${paywallDate}. From that date it is part of Beacon Plus.`,
          },
        ]
      : []),
    {
      question: "Does my plan renew?",
      answer: `Yes, when you pay by card. Monthly renews each month, the season pass renews every ${firstSeasonDay}, and yearly renews once a year. We email you before a season pass or yearly renewal with the date and the amount.`,
    },
    {
      question: "How do I cancel?",
      answer:
        "Open Membership in My Beacon and choose Cancel renewal. It takes effect right away, nothing more is charged, and you keep your access through the last day you paid for.",
    },
    {
      question: "Can I get a refund?",
      answer: "All sales are final. Canceling stops the next charge and does not refund the current one.",
    },
    {
      question: "When does the season pass run?",
      answer: `${firstSeasonDay} through ${lastSeasonDay}. ${passWaits ? `A pass bought today starts ${long(passStart)}. Once that season is under way, a pass` : "A pass bought during the season"} starts right away and ends ${lastSeasonDay}. From ${stepFrom} the price drops on the first of each month.`,
    },
    {
      question: "Is the free review included if I buy mid-season?",
      answer: `It is included in ${includedMonths.join(" and ")}. From ${stepFrom} the pass costs less and does not include the review. You can add a Basic Review at checkout, and you never pay more for it than its normal price.`,
    },
    {
      question: "Can I switch plans later?",
      answer: `Yes. When you move up to a longer plan it starts right away, and the unused part of what you paid comes off the price. A season pass bought between seasons is different: it starts ${firstSeasonDay} with nothing taken off, and if your monthly plan renews by card you choose at checkout what happens to it until then. When you move to a shorter plan, the plan you have runs out first, and your membership page gives the date the new one starts.`,
    },
    ...(manualWords
      ? [
          {
            question: `Can I pay with ${manualWords}?`,
            answer: `Yes. It is a one-time payment for one month, one season or one year, and it does not renew. We confirm these payments by hand, so access can take up to ${settings.manualActivationHours} hours to start. We email you before it ends so you can pay again.`,
          },
        ]
      : []),
    {
      question: "Will my price go up?",
      answer: "A card plan keeps the renewal price it started with for as long as it keeps renewing.",
    },
    {
      question: "What stays free?",
      answer:
        "Rankings, the trade calculator, the draft room, the other league pages, the games and the guides. Beacon Plus covers the Game Plan.",
    },
    {
      question: "Which leagues does it work with?",
      answer: "Sleeper leagues. One membership covers every team you run, in every league.",
    },
    {
      question: "Can I open the Game Plan for another manager's team?",
      answer:
        "No. A membership opens the Game Plan for the teams on the Sleeper account saved in My Beacon. For any other team you see the overall grade.",
    },
    {
      question: "Can I share my Game Plan?",
      answer:
        "Yes, as a picture. You can copy the picture of your own Game Plan or a link to it. The page itself opens only for you.",
    },
  ];

  return {
    member,
    notice,
    offSale: rows.length > 0 && !settings.sales.enabled ? NOT_ON_SALE_YET : null,
    plans: rows,
    noPlans: rows.length === 0 ? NOT_ON_SALE_NOW : null,
    mastheadLine,
    manual:
      offered && manualWords
        ? {
            lead: payments.card ? "Cards renew on their own. You can also " : "You can ",
            linkText: `pay with ${manualWords}`,
            href: "/plus/checkout?plan=monthly&pay=manual",
          }
        : null,
    reviewIncluded: `A season pass at full price comes with one Basic Review. A yearly plan comes with one Premium Review. We email you a code after you pay, it works on any team of yours for ${settings.perks.validMonths} months, and you get a new one each time the plan renews.`,
    faq,
    close:
      offered && monthly && !member
        ? {
            text: payments.card
              ? `Monthly is ${monthly.price} a month by card and renews until you cancel. Try it on every team you have.`
              : `Monthly is ${monthly.price} for one month. Try it on every team you have.`,
          }
        : null,
    firstMonth: season.startMonth,
  };
}
