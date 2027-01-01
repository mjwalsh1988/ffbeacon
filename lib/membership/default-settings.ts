/**
 * Code defaults and validation for the Beacon Plus settings (the one jsonb row
 * in membership_settings). Same shape as lib/commerce/settings.ts, without the
 * database: every field has a default, so a row written before a field existed
 * is filled in rather than rejected; a wrong TYPE or an impossible value still
 * fails, and the whole document then falls back to the defaults.
 *
 *   - `sales.enabled` is off until the owner turns selling on.
 *   - `programStartsOn` is an Eastern calendar date (YYYY-MM-DD). Nothing is
 *     premium before its midnight, and no access window starts before it.
 *   - A season starts on startMonth/startDay of its year and ends with
 *     endMonth/endDay of the NEXT year, so the end has to fall earlier in the
 *     calendar than the start.
 *   - `rankingBoards` is how many ranking boards one account can have.
 *     freeLimit applies only while the "ranking-boards" feature is premium.
 *     memberLimit is a member's limit then, and everyone's while it is not.
 *     The database reads memberLimit too (migration 0419), with the same default.
 *   - A stored list (the reminder days) replaces the default list.
 */

import { z } from "zod";
import type { FeatureKey } from "./types";

export interface MembershipSettings {
  sales: { enabled: boolean };
  programStartsOn: string;
  features: Record<FeatureKey, { premium: boolean }>;
  rankingBoards: { freeLimit: number; memberLimit: number };
  season: {
    startMonth: number;
    startDay: number;
    endMonth: number;
    endDay: number;
    stepDownCents: number;
    stepFromMonth: number;
    minPriceCents: number;
  };
  graceDays: number;
  reminders: { expiryDays: number[]; monthlyExpiryDays: number[]; renewalDays: number };
  perks: {
    season: string;
    yearly: string;
    validMonths: number;
    /** Taken off a review added to a membership that a coupon made free. */
    freeAddOnDiscountPercent: number;
  };
  manualActivationHours: number;
}

export const DEFAULT_MEMBERSHIP_SETTINGS: MembershipSettings = {
  sales: { enabled: false },
  programStartsOn: "2027-02-01",
  // Ranking boards stay free until the owner turns the switch on.
  features: {
    "game-plan": { premium: true },
    "ranking-boards": { premium: false },
    "mock-draft-boards": { premium: true },
  },
  rankingBoards: { freeLimit: 2, memberLimit: 25 },
  season: {
    startMonth: 8,
    startDay: 1,
    endMonth: 1,
    endDay: 31,
    stepDownCents: 750,
    stepFromMonth: 10,
    minPriceCents: 100,
  },
  graceDays: 7,
  // 21 days: some states want notice of a yearly renewal 15 to 45 days ahead.
  reminders: { expiryDays: [14, 3], monthlyExpiryDays: [3], renewalDays: 21 },
  perks: {
    season: "team-review-basic",
    yearly: "team-review-premium",
    validMonths: 12,
    freeAddOnDiscountPercent: 10,
  },
  manualActivationHours: 24,
};

const d = DEFAULT_MEMBERSHIP_SETTINGS;

function isCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** A month and day that exists every year, so February 29 is refused. */
function existsEveryYear(month: number, day: number): boolean {
  return day <= new Date(Date.UTC(2027, month, 0)).getUTCDate();
}

const month = z.number().int().min(1).max(12);
const dayOfMonth = z.number().int().min(1).max(31);
const reminderDays = z.array(z.number().int().min(1).max(365)).max(10);
const boardLimit = z.number().int().min(1).max(100);
const slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

const seasonSchema = z
  .object({
    startMonth: month.default(d.season.startMonth),
    startDay: dayOfMonth.default(d.season.startDay),
    endMonth: month.default(d.season.endMonth),
    endDay: dayOfMonth.default(d.season.endDay),
    stepDownCents: z.number().int().min(0).max(1_000_000).default(d.season.stepDownCents),
    stepFromMonth: month.default(d.season.stepFromMonth),
    minPriceCents: z.number().int().min(0).max(1_000_000).default(d.season.minPriceCents),
  })
  .superRefine((s, ctx) => {
    if (!existsEveryYear(s.startMonth, s.startDay)) {
      ctx.addIssue({ code: "custom", path: ["startDay"], message: "Not a date." });
    }
    if (!existsEveryYear(s.endMonth, s.endDay)) {
      ctx.addIssue({ code: "custom", path: ["endDay"], message: "Not a date." });
    }
    if (s.endMonth * 100 + s.endDay >= s.startMonth * 100 + s.startDay) {
      ctx.addIssue({
        code: "custom",
        path: ["endMonth"],
        message: "A season ends the following year, before the next one starts.",
      });
    }
  });

export const BOARD_LIMITS_EQUAL =
  "While the ranking board switch is on, enter a number higher than the free limit.";

export const membershipSettingsSchema = z.object({
  sales: z.object({ enabled: z.boolean().default(d.sales.enabled) }).default(d.sales),
  programStartsOn: z
    .string()
    .refine(isCalendarDate, "Use a real date as YYYY-MM-DD.")
    .default(d.programStartsOn),
  features: z
    .object({
      "game-plan": z
        .object({ premium: z.boolean().default(d.features["game-plan"].premium) })
        .default(d.features["game-plan"]),
      "ranking-boards": z
        .object({ premium: z.boolean().default(d.features["ranking-boards"].premium) })
        .default(d.features["ranking-boards"]),
      "mock-draft-boards": z
        .object({ premium: z.boolean().default(d.features["mock-draft-boards"].premium) })
        .default(d.features["mock-draft-boards"]),
    })
    .default(d.features),
  rankingBoards: z
    .object({
      freeLimit: boardLimit.default(d.rankingBoards.freeLimit),
      memberLimit: boardLimit.default(d.rankingBoards.memberLimit),
    })
    .refine((b) => b.freeLimit <= b.memberLimit, {
      path: ["memberLimit"],
      message: "A member cannot have fewer boards than a free account.",
    })
    .default(d.rankingBoards),
  season: seasonSchema.default(d.season),
  graceDays: z.number().int().min(0).max(60).default(d.graceDays),
  reminders: z
    .object({
      expiryDays: reminderDays.default(d.reminders.expiryDays),
      monthlyExpiryDays: reminderDays.default(d.reminders.monthlyExpiryDays),
      renewalDays: z.number().int().min(1).max(90).default(d.reminders.renewalDays),
    })
    .default(d.reminders),
  perks: z
    .object({
      season: slug.default(d.perks.season),
      yearly: slug.default(d.perks.yearly),
      validMonths: z.number().int().min(1).max(120).default(d.perks.validMonths),
      freeAddOnDiscountPercent: z
        .number()
        .int()
        .min(0)
        .max(100)
        .default(d.perks.freeAddOnDiscountPercent),
    })
    .default(d.perks),
  manualActivationHours: z.number().int().min(1).max(168).default(d.manualActivationHours),
}).superRefine((s, ctx) => {
  // A limit that is on and the same for everyone would be sold as nothing.
  if (s.features["ranking-boards"].premium && s.rankingBoards.freeLimit >= s.rankingBoards.memberLimit) {
    ctx.addIssue({ code: "custom", path: ["rankingBoards", "memberLimit"], message: BOARD_LIMITS_EQUAL });
  }
});

/**
 * Fill a partial or older stored document out to a complete one. Falls back to
 * the code defaults when the row cannot be parsed. Always a fresh object, so a
 * caller that edits it cannot change the defaults.
 */
export function mergeMembershipSettings(stored: unknown): MembershipSettings {
  const result = membershipSettingsSchema.safeParse(stored ?? {});
  return structuredClone(result.success ? result.data : DEFAULT_MEMBERSHIP_SETTINGS);
}

/** A count of hours as copy says it. */
export const hoursWords = (hours: number) => (hours === 1 ? "1 hour" : `${hours} hours`);
