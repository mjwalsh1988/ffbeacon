/**
 * What the /plus sales page says (docs/beacon-plus-design.md section 1). Pure:
 * the settings, live prices and reader come in, the words for one state come
 * out. Prices and dates are worked out by the same rules that price an order.
 */

import { formatMoney } from "@/lib/commerce/constants";
import { formatEasternLongDate } from "@/lib/datetime";
import { easternParts } from "@/lib/relays/eastern-time";
import { shownReviewCents, usedReviewSentence } from "./credit";
import { hoursWords, type MembershipSettings } from "./default-settings";
import { planPurchase, type PurchaseInput, type PurchasePlan } from "./eligibility";
import { boardCostSentence, boardLimitsDiffer, boardsKeptSentence, type BoardLimits } from "./copy";
import { featureState, programStart } from "./features";
import { firstChargeTooFar } from "./first-charge";
import { seasonStopFor } from "./monthly-charges";
import { nextPeriodWindow } from "./periods";
import { quoteMembership } from "./pricing";
import { reviewCodeLifeSentence } from "./review-code-life";
import type { ReviewPrices } from "./review-prices";
import { gapWords } from "./season-switch";
import { seasonPassPrice, seasonWindow, targetSeasonYear } from "./seasons";
import type { MembershipPlan } from "./types";

/** A current member. */
export interface PlusMember {
  /** The last day paid for; null while a renewal just due is being processed. */
  through: string | null;
  /** Set when that access has not begun: its first day. */
  starts?: string;
}

/** What the reader's account holds, as checkout reads it. */
export type PlusAccount = Pick<
  PurchaseInput,
  "periods" | "periodPayments" | "liveSubscription" | "cardHold"
>;

export interface PlusPageInput {
  now: Date;
  settings: MembershipSettings;
  /** The active membership products. A missing plan is not on sale. */
  plans: Partial<Record<MembershipPlan, { priceCents: number; badge: string | null }>>;
  reviewPrices: ReviewPrices;
  /** The payment methods switched on. */
  payments: { card: boolean; paypal: boolean; venmo: boolean };
  member: PlusMember | null;
  /**
   * Set for a signed-in reader, so each plan is priced and dated as checkout will
   * quote it to them. "failed" when it could not be read.
   */
  account?: PlusAccount | "failed" | null;
  /**
   * The mock draft feature switch. Nothing about mock drafts is said unless it is
   * true.
   */
  mockDraft?: boolean;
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
  /** Null on a plan this account cannot buy. */
  renewal: string | null;
  control: { label: string; href: string; violet: boolean } | null;
  /** Covered cells of the 12-month bar; 0 is the season's first month. Empty draws no bar. */
  months: number[];
}

export interface PlusPageModel {
  member: PlusMember | null;
  /** The paragraph shown until the paywall date. */
  notice: string | null;
  /** Why nothing can be bought, when the plans still show. */
  offSale: string | null;
  /** Whose prices and dates the rows show, when that needs saying. */
  accountNote: string | null;
  plans: PlusPlanRow[];
  /** The one sentence that replaces the plans when none is for sale. */
  noPlans: string | null;
  /** The line under the masthead actions. */
  mastheadLine: string | null;
  manual: { lead: string; linkText: string; href: string } | null;
  /** Null when no plan on sale comes with a review on sale. */
  reviewIncluded: string | null;
  /**
   * The ranking board limits, or null while they are not sold. `from` is the
   * date they start, set only while it is still ahead.
   */
  boards: (BoardLimits & { from: string | null }) | null;
  /**
   * Ranking boards in mock drafts, or null while they are not sold or mock drafts
   * are off. `from` is as for boards.
   */
  mockBoards: { from: string | null } | null;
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

const NOTHING_HELD: PlusAccount = { periods: [], periodPayments: {}, liveSubscription: null };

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
  const gamePlanFree = featureState(settings, "game-plan", now) === "before";
  const boardState = featureState(settings, "ranking-boards", now);
  const boards =
    boardState === "free" || !boardLimitsDiffer(settings.rankingBoards)
      ? null
      : { ...settings.rankingBoards, from: boardState === "before" ? paywallDate : null };
  const mockDraft = input.mockDraft === true;
  const mockState = mockDraft ? featureState(settings, "mock-draft-boards", now) : "free";
  const mockBoards = mockState === "free" ? null : { from: mockState === "before" ? paywallDate : null };

  const manualWords = [payments.paypal ? "PayPal" : null, payments.venmo ? "Venmo" : null]
    .filter((w): w is string => w !== null)
    .join(" or ");
  const hasMethod = payments.card || manualWords !== "";
  const selling = settings.sales.enabled && hasMethod;

  const account = input.account && input.account !== "failed" ? input.account : NOTHING_HELD;
  // Something held or renewing, so a plan can cost, start or be refused differently.
  const holds =
    account.liveSubscription !== null ||
    account.periods.some((p) => !p.revokedAt && new Date(p.endsAt) > now);
  const buying = (plan: MembershipPlan, held: PlusAccount): PurchasePlan =>
    planPurchase({ plan, ...held, now, settings });

  // The season a buyer with nothing held would get.
  const year = targetSeasonYear(now, [], settings) ?? easternParts(now).year;
  const window = seasonWindow(year, settings);
  const firstSeasonDay = monthDay(window.startsAt);
  const lastSeasonDay = monthDay(new Date(window.endsAt.getTime() - 1));
  const stepFrom = `${monthName(season.stepFromMonth)} 1`;
  const cell = (date: Date) => (easternParts(date).month - season.startMonth + 12) % 12;
  const seasonLength = ((season.endMonth - season.startMonth + 12) % 12) + 1;

  // Before its season, a pass starts later than the other plans do.
  const pass = buying("season", account);
  const passStart = pass.ok
    ? pass.window.startsAt
    : nextPeriodWindow({ plan: "season", periods: [], paidAt: now, settings, seasonYear: year }).startsAt;
  const passWaits = passStart > now && passStart > opensAt;

  const row = (plan: MembershipPlan): PlusPlanRow | null => {
    const product = input.plans[plan];
    if (!product) return null;
    const own = buying(plan, account);
    // A plan this account cannot buy still shows what it costs a new member.
    const purchase = own.ok ? own : buying(plan, NOTHING_HELD);
    if (!purchase.ok) return null;
    const quote = quoteMembership({
      plan,
      listCents: product.priceCents,
      now,
      seasonYear: purchase.seasonYear,
      settings,
      reviewAddOn: null,
      reviewPrices,
      coupon: null,
      creditCents: purchase.creditCents,
    });
    if (!quote) return null;
    const bought = purchase.window;
    const startsNow = bought.startsAt <= now;
    // A payment confirmed by hand starts when it is confirmed.
    const from = !startsNow ? long(bought.startsAt) : payments.card ? "today" : "when we confirm your payment";
    const through = lastDay(bought.endsAt);
    const base: PlusPlanRow = {
      plan,
      name: NAMES[plan],
      badge: product.badge,
      price: formatMoney(quote.amountCents),
      unit: UNITS[plan],
      reductionLine: null,
      access: "",
      accessNote: null,
      review: null,
      renewal: "",
      control: null,
      months: [],
    };

    if (!own.ok) {
      return { ...base, access: own.message, accessNote: "The price here is for a new membership.", renewal: null };
    }

    if (plan === "monthly") {
      base.access = `Access from ${from}, one month at a time.`;
      base.renewal = "Renews each month by card or bank until you cancel.";
      if (purchase.heldSeasonStartsAt) {
        const passStarts = new Date(purchase.heldSeasonStartsAt);
        base.accessNote = `You already have a season pass, which starts ${long(passStarts)}.`;
        // The same rule checkout uses: days too few to charge a card for are not billed.
        const { charges, stopsAt } = seasonStopFor({
          monthEndsAt: bought.endsAt.toISOString(),
          seasonStartsAt: purchase.heldSeasonStartsAt,
          renewalCents: product.priceCents,
        });
        const gap = gapWords(stopsAt, purchase.heldSeasonStartsAt);
        const stops = gap ? `on ${long(new Date(stopsAt))}` : "when your season pass starts";
        base.renewal =
          charges.length > 0
            ? `Renews each month by card or bank and stops ${stops}, or sooner if you cancel.`
            : "One payment for one month. It does not renew.";
        if (gap) base.renewal += ` You have ${gap}.`;
      }
      if (purchase.endsPassRenewal) {
        base.accessNote = [
          base.accessNote,
          "Your season pass renewal is off. Buying monthly ends it for good, and you cannot turn it back on after that.",
        ]
          .filter(Boolean)
          .join(" ");
      }
      base.months = [cell(bought.startsAt)];
    } else if (plan === "yearly") {
      base.access =
        startsNow && !payments.card ? `Access for one year from ${from}.` : `Access from ${from} through ${through}.`;
      if (reviewPrices.premium !== null) {
        base.review = `Comes with one Premium Review, sold on its own for ${formatMoney(reviewPrices.premium)}.`;
      }
      base.renewal = "Renews once a year by card or bank until you cancel.";
      base.months = Array.from({ length: 12 }, (_, i) => i);
    } else {
      const passYear = purchase.seasonYear ?? year;
      const price = seasonPassPrice(product.priceCents, now, passYear, settings);
      if (!price) return null;
      base.access = `Access from ${from} through ${through}.`;
      if (holds) {
        base.accessNote =
          passYear !== year ? "You already have a season pass, so this one is for the next season after it." : null;
        if (purchase.monthlySwitch) {
          base.accessNote = [base.accessNote, "You choose at checkout what happens to your monthly plan until then."]
            .filter(Boolean)
            .join(" ");
        }
      } else if (passWaits) {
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
        base.renewal = `Renews ${long(seasonWindow(passYear + 1, settings).startsAt)} at the full ${formatMoney(product.priceCents)} until you cancel.`;
      } else {
        if (reviewPrices.basic !== null) {
          base.review = `Comes with one Basic Review, sold on its own for ${formatMoney(reviewPrices.basic)}.`;
        }
        base.renewal = `Renews every ${firstSeasonDay} by card or bank until you cancel.`;
      }
      const first = bought.startsAt > now ? bought.startsAt : now > opensAt ? now : opensAt;
      const start = cell(first);
      base.months = Array.from({ length: Math.max(0, seasonLength - start) }, (_, i) => start + i);
    }

    const creditedCents = quote.creditCents + quote.waivedCents;
    if (creditedCents > 0) {
      base.unit = "to pay now";
      const full = `${formatMoney(quote.baseCents)} ${UNITS[plan]}`;
      base.reductionLine = `${base.reductionLine ? `${base.reductionLine} ` : ""}The price is ${full}. ${formatMoney(creditedCents)} comes off for the unused part of what you paid.`;
      if (!quote.seasonReductionCents) {
        base.renewal = `${base.renewal.replace(" until you cancel.", "")} at ${formatMoney(product.priceCents)} until you cancel.`;
      }
    }
    const review = usedReviewSentence({
      creditCents: quote.creditCents,
      usedReviewCents: shownReviewCents(quote.amountCents, purchase.usedReviewCents),
      upgradeFromPlan: purchase.upgradeFromPlan,
    });
    if (review) base.reductionLine = [base.reductionLine, review].filter(Boolean).join(" ");
    if (quote.amountCents === 0) base.renewal = "With nothing to pay, it does not renew.";
    else if (!payments.card) base.renewal = "One payment for one period. It does not renew.";
    else {
      // Checkout's rule (buildContext): a first renewal too far ahead is not offered.
      const renewsAt =
        plan === "season" && purchase.seasonYear !== null
          ? seasonWindow(purchase.seasonYear + 1, settings).startsAt
          : bought.endsAt;
      if (firstChargeTooFar(renewsAt, now.getTime())) {
        base.renewal = "One payment for one period. It does not renew.";
      }
    }
    if (selling) {
      const labels: Record<MembershipPlan, string> = {
        monthly: purchase.kind === "extend" ? "Add a month" : "Start monthly",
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
  const offered = rows.some((r) => r.control !== null);

  let joining = "";
  // Each row says when it starts for an account that already holds something.
  if (holds) joining = "";
  else if (offered && passWaits && rows.some((r) => r.plan === "season")) {
    const sooner = rows.filter((r) => r.plan !== "season").map((r) => r.plan);
    const others =
      sooner.length > 0
        ? ` ${sooner.join(" and ").replace(/^./, (c) => c.toUpperCase())} ${sooner.length > 1 ? "start" : "starts"} on ${paywallDate}.`
        : "";
    joining = ` If you join before then, you pay today.${others} The season pass starts on ${long(passStart)}.`;
  } else if (offered) {
    joining = ` If you join before then, you pay today and your membership starts on ${paywallDate}, so no paid days are used up early.`;
  }
  const freeUntil = [
    gamePlanFree ? `Game Plan is free for everyone until ${paywallDate}.` : null,
    boards?.from
      ? `Every account can have up to ${settings.rankingBoards.memberLimit} ranking boards until ${paywallDate}.`
      : null,
    mockBoards?.from
      ? `Everyone can use their own rankings, or a staff member's, in mock drafts until ${paywallDate}.`
      : null,
  ].filter(Boolean);
  const notice = freeUntil.length > 0 ? `${freeUntil.join(" ")}${joining}` : null;

  const offSale =
    rows.length === 0 || settings.sales.enabled
      ? null
      : beforePaywall && !member && !holds
        ? NOT_ON_SALE_YET
        : NOT_ON_SALE_NOW;

  let mastheadLine: string | null = null;
  if (member?.starts) {
    mastheadLine = `Your membership starts ${member.starts} and runs through ${member.through}.`;
  } else if (member) {
    mastheadLine = member.through
      ? `You have Beacon Plus through ${member.through}.`
      : "You have Beacon Plus. Your renewal is being processed.";
  } else if (offSale) {
    mastheadLine = offSale;
  } else if (monthly?.control && !holds) {
    mastheadLine = payments.card
      ? `From ${monthly.price} a month by card or bank. Cancel any time and keep the days you paid for.`
      : `From ${monthly.price} a month with ${manualWords}, one payment for one period.`;
  }

  const stepMonth = ((season.stepFromMonth - season.startMonth + 12) % 12) || 12;
  const includedMonths = Array.from({ length: stepMonth }, (_, i) => monthName(((season.startMonth - 1 + i) % 12) + 1));

  const seasonReview = hasMethod && input.plans.season !== undefined && reviewPrices.basic !== null;
  const yearlyReview = hasMethod && input.plans.yearly !== undefined && reviewPrices.premium !== null;
  const reviewIncluded =
    seasonReview || yearlyReview
      ? [
          seasonReview ? "A season pass at full price comes with one Basic Review." : null,
          yearlyReview ? "A yearly plan comes with one Premium Review." : null,
          `We email you a code after you pay, and you order the review with it when you want it. The code works once, on any one of your teams. ${reviewCodeLifeSentence(settings, now, "It")}`,
          payments.card ? "You get a new code each time the plan renews." : null,
        ]
          .filter(Boolean)
          .join(" ")
      : null;
  // Nothing starts before the program does, however it is paid for.
  const upgradeStarts = `${payments.card ? "it starts right away" : "it starts when we confirm your payment"}${beforePaywall ? `, or on ${paywallDate} if you move before then` : ""}`;
  const manualWait = hoursWords(settings.manualActivationHours);
  const passStarts = payments.card ? "starts right away" : "starts when we confirm your payment";

  const faq = [
    ...(gamePlanFree
      ? [
          {
            question: "Is Game Plan free right now?",
            answer: `Yes. It is free for everyone until ${paywallDate}. From that date it is part of Beacon Plus.`,
          },
        ]
      : []),
    {
      question: "Does my plan renew?",
      answer: !payments.card
        ? "No. Each payment covers one period and does not renew. We email you before it ends so you can pay again."
        : `Yes, when you pay by card or bank. Monthly renews each month, the season pass renews every ${firstSeasonDay}, and yearly renews once a year. We email you before a season pass or yearly renewal with the date and the amount.`,
    },
    {
      question: "How do I cancel?",
      answer:
        (payments.card
          ? ""
          : "A payment made now does not renew, so there is nothing to cancel. If you have a plan that renews, you can cancel it. ") +
        "Open Membership in My Beacon and choose Cancel renewal. The renewal you cancel is not charged again, unless a payment is already being processed, and you keep your access through the last day you paid for. If you also have a season pass renewal, you can cancel both.",
    },
    {
      question: "Can I get a refund?",
      answer:
        "All sales are final, but we consider refund requests case by case. Canceling stops the next charge and does not refund the current one.",
    },
    {
      question: "When does the season pass run?",
      answer: `${firstSeasonDay} through ${lastSeasonDay}. ${passWaits ? `A pass bought today starts ${long(passStart)}. Once that season is under way, a pass` : "A pass bought during the season"} ${passStarts} and ends ${lastSeasonDay}. From ${stepFrom} the price drops on the first of each month.`,
    },
    ...(seasonReview
      ? [
          {
            question: "Is the free review included if I buy mid-season?",
            answer: `It is included in ${includedMonths.join(" and ")}. From ${stepFrom} the pass costs less and does not include the review. You can add a Basic Review at checkout, and you never pay more for it than its normal price.`,
          },
        ]
      : []),
    {
      question: "Can I switch plans later?",
      answer: `Yes. When you move up to a longer plan ${upgradeStarts}, and the unused part of what you paid comes off the price.${seasonReview ? " If your season pass came with a team review and you have used it, the price of that review comes off that credit." : ""} A season pass bought between seasons is different: it starts ${firstSeasonDay} with nothing taken off, and if your monthly plan renews you choose at checkout what happens to it until then. When you move to a shorter plan, the plan you have runs out first, and your membership page gives the date the new one starts.`,
    },
    ...(manualWords
      ? [
          {
            question: `Can I pay with ${manualWords}?`,
            answer: `Yes. It is a one-time payment for one month, one season or one year, and it does not renew. ${beforePaywall ? `We confirm these payments by hand, which can take up to ${manualWait}, and no plan starts before ${paywallDate}.` : `We confirm these payments by hand, so access can take up to ${manualWait} to start.`} We email you before it ends so you can pay again.`,
          },
        ]
      : []),
    ...(payments.card
      ? [
          {
            question: "Will my price go up?",
            answer: "A plan that renews keeps the renewal price it started with for as long as it keeps renewing.",
          },
        ]
      : []),
    {
      question: "What stays free?",
      answer: `Rankings, the trade calculator, the draft room,${mockDraft ? " mock drafts," : ""} the other league pages, the games and the guides. Beacon Plus covers the Game Plan${
        !boards
          ? "."
          : boards.from
            ? `. From ${boards.from} it also raises the limit on ranking boards from ${boards.freeLimit} to ${boards.memberLimit}.`
            : ` and raises the limit on ranking boards from ${boards.freeLimit} to ${boards.memberLimit}.`
      }${
        !mockBoards
          ? ""
          : mockBoards.from
            ? ` From ${mockBoards.from} you need Beacon Plus to use your own rankings, or a staff member's, in a mock draft.`
            : " You need Beacon Plus to use your own rankings, or a staff member's, in a mock draft."
      }`,
    },
    ...(boards
      ? [
          {
            question: "How many ranking boards can I have?",
            answer: `${boardCostSentence(boardState, paywallDate, boards)} A ranking board is a list you build in My Rankings or Beacon Ranker. ${boardsKeptSentence(boards.freeLimit, boards.from)}`,
          },
        ]
      : []),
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
    offSale,
    accountNote:
      rows.length === 0
        ? null
        : input.account === "failed"
          ? "We could not check what your account already has, so these prices and dates are for a new membership. Checkout works out yours before you pay."
          : holds
            ? "These prices and dates are worked out for your account, counting what you already have."
            : null,
    plans: rows,
    noPlans: rows.length === 0 ? NOT_ON_SALE_NOW : null,
    mastheadLine,
    manual:
      offered && manualWords
        ? {
            lead: payments.card ? "Card and bank payments renew on their own. You can also " : "You can ",
            linkText: `pay with ${manualWords}`,
            href: `/plus/checkout?plan=${(monthly?.control ? monthly : rows.find((r) => r.control))?.plan}&pay=manual`,
          }
        : null,
    reviewIncluded,
    boards,
    mockBoards,
    faq,
    close:
      monthly?.control && !member && !holds
        ? {
            text: payments.card
              ? `Monthly is ${monthly.price} a month by card or bank and renews until you cancel. Try it on every team you have.`
              : `Monthly is ${monthly.price} for one month. Try it on every team you have.`,
          }
        : null,
    firstMonth: season.startMonth,
  };
}
