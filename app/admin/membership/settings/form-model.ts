/**
 * The membership settings as the admin form holds them, and the way back.
 *
 * The form keeps every number as the text in its box, keyed by the dotted path
 * of the setting it edits, so a validation issue from the settings schema names
 * its own field. Every field is required on the way back: the schema fills a
 * missing one with its default, which must never happen to a save.
 */

import { z } from "zod";
import {
  BOARD_LIMITS_EQUAL,
  DEFAULT_MEMBERSHIP_SETTINGS,
  membershipSettingsSchema,
  type MembershipSettings,
} from "@/lib/membership/default-settings";
import { PREMIUM_FEATURES } from "@/lib/membership/features";

export const TEXT_FIELDS = [
  "programStartsOn",
  "rankingBoards.freeLimit",
  "rankingBoards.memberLimit",
  "season.startMonth",
  "season.startDay",
  "season.endMonth",
  "season.endDay",
  "season.stepDownCents",
  "season.stepFromMonth",
  "season.minPriceCents",
  "perks.season",
  "perks.yearly",
  "perks.validMonths",
  "perks.freeAddOnDiscountPercent",
  "reminders.expiryDays",
  "reminders.monthlyExpiryDays",
  "reminders.renewalDays",
  "graceDays",
  "manualActivationHours",
] as const;

export type TextField = (typeof TEXT_FIELDS)[number];

export const SALES_FIELD = "sales.enabled";

export const premiumField = (key: string) => `features.${key}.premium`;

export const FLAG_FIELDS = [SALES_FIELD, ...PREMIUM_FEATURES.map((f) => premiumField(f.key))];

export interface SettingsDraft {
  text: Record<TextField, string>;
  flags: Record<string, boolean>;
}

export type FieldErrors = Record<string, string>;

/** Asked before a new paywall date is saved while sold memberships stand. */
export interface DateChangeQuestion {
  /** Sent back to agree. It names the dates and the counts that were shown. */
  key: string;
  title: string;
  body: string;
}

export type SaveMembershipSettingsResult =
  | { ok: true; message: string; draft: SettingsDraft; updatedAt: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors; question?: DateChangeQuestion };

const dollars = (cents: number) => (cents / 100).toFixed(2);

export function draftFromSettings(s: MembershipSettings): SettingsDraft {
  return {
    text: {
      programStartsOn: s.programStartsOn,
      "rankingBoards.freeLimit": String(s.rankingBoards.freeLimit),
      "rankingBoards.memberLimit": String(s.rankingBoards.memberLimit),
      "season.startMonth": String(s.season.startMonth),
      "season.startDay": String(s.season.startDay),
      "season.endMonth": String(s.season.endMonth),
      "season.endDay": String(s.season.endDay),
      "season.stepDownCents": dollars(s.season.stepDownCents),
      "season.stepFromMonth": String(s.season.stepFromMonth),
      "season.minPriceCents": dollars(s.season.minPriceCents),
      "perks.season": s.perks.season,
      "perks.yearly": s.perks.yearly,
      "perks.validMonths": String(s.perks.validMonths),
      "perks.freeAddOnDiscountPercent": String(s.perks.freeAddOnDiscountPercent),
      "reminders.expiryDays": s.reminders.expiryDays.join(", "),
      "reminders.monthlyExpiryDays": s.reminders.monthlyExpiryDays.join(", "),
      "reminders.renewalDays": String(s.reminders.renewalDays),
      graceDays: String(s.graceDays),
      manualActivationHours: String(s.manualActivationHours),
    },
    flags: Object.fromEntries([
      [SALES_FIELD, s.sales.enabled],
      ...PREMIUM_FEATURES.map((f) => [premiumField(f.key), s.features[f.key].premium]),
    ]),
  };
}

export const draftSchema = z.object({
  text: z.object(
    Object.fromEntries(TEXT_FIELDS.map((f) => [f, z.string().max(200)])) as Record<TextField, z.ZodString>,
  ),
  flags: z.object(Object.fromEntries(FLAG_FIELDS.map((f) => [f, z.boolean()]))),
});

const DOLLARS_MESSAGE = "Enter dollars from 0 to 10,000, like 7.50.";
const DAYS_MESSAGE = "Enter up to 10 whole numbers from 1 to 365, separated by commas, or leave it empty.";

const MESSAGES: Record<TextField, string> = {
  programStartsOn: "Enter a real date from 2026 to 2100.",
  "rankingBoards.freeLimit": "Enter a whole number from 1 to 100.",
  "rankingBoards.memberLimit": "Enter a whole number from 1 to 100. It cannot be lower than the free limit, and must be higher while the ranking board switch is on.",
  "season.startMonth": "Choose a month.",
  "season.startDay": "Enter a day that month has every year.",
  "season.endMonth": "Choose a month.",
  "season.endDay": "Enter a day that month has every year.",
  "season.stepDownCents": DOLLARS_MESSAGE,
  "season.stepFromMonth": "Choose a month.",
  "season.minPriceCents": DOLLARS_MESSAGE,
  "perks.season": "Choose a team review product.",
  "perks.yearly": "Choose a team review product.",
  "perks.validMonths": "Enter a whole number from 1 to 120.",
  "perks.freeAddOnDiscountPercent": "Enter a whole number from 0 to 100.",
  "reminders.expiryDays": DAYS_MESSAGE,
  "reminders.monthlyExpiryDays": DAYS_MESSAGE,
  "reminders.renewalDays": "Enter a whole number from 1 to 90.",
  graceDays: "Enter a whole number from 0 to 60.",
  manualActivationHours: "Enter a whole number from 1 to 168.",
};

const SEASON_ORDER_MESSAGE =
  "The season ends in the following year, so the end must come earlier in the calendar than the start.";

/** NaN is refused by the schema, so bad text lands on its own field. */
function whole(text: string): number {
  return /^\d{1,7}$/.test(text.trim()) ? Number(text.trim()) : Number.NaN;
}

function cents(text: string): number {
  const match = /^\$?(\d{1,6})(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return Number.NaN;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

function dayList(text: string): number[] {
  if (text.trim() === "") return [];
  return [...new Set(text.split(",").map(whole))].sort((a, b) => b - a);
}

function fieldFor(path: readonly PropertyKey[]): string {
  // A bad entry in a list of days is reported on the list's own box.
  return path.filter((part) => typeof part !== "number").join(".");
}

export function settingsFromDraft(
  draft: SettingsDraft,
): { ok: true; settings: MembershipSettings } | { ok: false; fieldErrors: FieldErrors } {
  const { text, flags } = draft;
  const candidate = {
    sales: { enabled: flags[SALES_FIELD] },
    programStartsOn: text.programStartsOn.trim(),
    features: Object.fromEntries(
      PREMIUM_FEATURES.map((f) => [f.key, { premium: flags[premiumField(f.key)] }]),
    ),
    rankingBoards: {
      freeLimit: whole(text["rankingBoards.freeLimit"]),
      memberLimit: whole(text["rankingBoards.memberLimit"]),
    },
    season: {
      startMonth: whole(text["season.startMonth"]),
      startDay: whole(text["season.startDay"]),
      endMonth: whole(text["season.endMonth"]),
      endDay: whole(text["season.endDay"]),
      stepDownCents: cents(text["season.stepDownCents"]),
      stepFromMonth: whole(text["season.stepFromMonth"]),
      minPriceCents: cents(text["season.minPriceCents"]),
    },
    graceDays: whole(text.graceDays),
    reminders: {
      expiryDays: dayList(text["reminders.expiryDays"]),
      monthlyExpiryDays: dayList(text["reminders.monthlyExpiryDays"]),
      renewalDays: whole(text["reminders.renewalDays"]),
    },
    perks: {
      season: text["perks.season"],
      yearly: text["perks.yearly"],
      validMonths: whole(text["perks.validMonths"]),
      freeAddOnDiscountPercent: whole(text["perks.freeAddOnDiscountPercent"]),
    },
    manualActivationHours: whole(text.manualActivationHours),
  };

  const parsed = membershipSettingsSchema.safeParse(candidate);
  const fieldErrors: FieldErrors = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = fieldFor(issue.path);
      const seasonOrder = field === "season.endMonth" && issue.code === "custom";
      fieldErrors[field] ??= seasonOrder
        ? SEASON_ORDER_MESSAGE
        : issue.message === BOARD_LIMITS_EQUAL
          ? BOARD_LIMITS_EQUAL
          : (MESSAGES[field as TextField] ?? issue.message);
    }
  }
  // The schema takes any real date; a mistyped year is refused here.
  const year = Number(candidate.programStartsOn.slice(0, 4));
  if (!(year >= 2026 && year <= 2100)) fieldErrors.programStartsOn = MESSAGES.programStartsOn;

  if (!parsed.success || Object.keys(fieldErrors).length > 0) return { ok: false, fieldErrors };
  return { ok: true, settings: parsed.data };
}

/** What each box and switch is called on the form. */
export const FIELD_LABELS: Record<string, string> = {
  [SALES_FIELD]: "Sell memberships",
  ...Object.fromEntries(PREMIUM_FEATURES.map((f) => [premiumField(f.key), f.switchLabel])),
  programStartsOn: "Paywall start date (Eastern)",
  "rankingBoards.freeLimit": "Ranking boards with a free account",
  "rankingBoards.memberLimit": "Ranking boards with Beacon Plus",
  "season.startMonth": "Season start month",
  "season.startDay": "Season start day",
  "season.endMonth": "Season end month",
  "season.endDay": "Season end day",
  "season.stepDownCents": "Reduction per month, in dollars",
  "season.stepFromMonth": "First reduced month",
  "season.minPriceCents": "Lowest season pass price, in dollars",
  "perks.season": "Review with a season pass",
  "perks.yearly": "Review with a year",
  "perks.validMonths": "Review code lasts, in months",
  "perks.freeAddOnDiscountPercent": "Add-on discount for a free membership, percent",
  "reminders.expiryDays": "Days before a season or year ends",
  "reminders.monthlyExpiryDays": "Days before a single month ends",
  "reminders.renewalDays": "Days before a renewal",
  graceDays: "Grace days for a declined card",
  manualActivationHours: "PayPal and Venmo activation, in hours",
};

const CENTS_FIELDS = new Set<string>(["season.stepDownCents", "season.minPriceCents"]);
const DAY_FIELDS = new Set<string>(["reminders.expiryDays", "reminders.monthlyExpiryDays"]);

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * The stored value at a dotted path. A missing one is the default, as the schema
 * fills it. A parent of the wrong type is handed back wrapped, so that the box
 * shows something a save will refuse.
 */
function storedAt(stored: unknown, path: string): unknown {
  let value: unknown = stored;
  let fallback: unknown = DEFAULT_MEMBERSHIP_SETTINGS;
  for (const part of path.split(".")) {
    // Wrapped, so that a number standing where a group belongs is never read as a price.
    if (!isRecord(value)) return { saved: value };
    fallback = (fallback as Record<string, unknown>)[part];
    value = value[part] === undefined ? fallback : value[part];
  }
  return value;
}

/** Text the form's own parser reads back as the same value, or refuses. */
function boxText(field: TextField, value: unknown): string {
  if (CENTS_FIELDS.has(field)) {
    if (typeof value !== "number") return JSON.stringify(value);
    // Anything but whole, non-negative cents has no honest dollar figure.
    return Number.isInteger(value) && value >= 0 ? dollars(value) : `${value} cents`;
  }
  if (DAY_FIELDS.has(field) && Array.isArray(value)) {
    return value.map((v) => (typeof v === "number" ? String(v) : JSON.stringify(v))).join(", ");
  }
  if (typeof value === "number") return String(value);
  const isText = field === "programStartsOn" || field.startsWith("perks.s") || field === "perks.yearly";
  return isText && typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * The form for a stored row that fails validation: every box and switch holds
 * what is stored, so a save changes nothing the admin did not. `errors` names
 * what has to be fixed first.
 */
export function draftFromStored(stored: unknown): { draft: SettingsDraft; errors: FieldErrors } {
  const flagErrors: FieldErrors = {};
  const flags = Object.fromEntries(
    FLAG_FIELDS.map((field) => {
      const value = storedAt(stored, field);
      if (typeof value === "boolean") return [field, value];
      flagErrors[field] = "The saved value is not on or off. The switch shows off.";
      return [field, false];
    }),
  );
  const text = Object.fromEntries(
    TEXT_FIELDS.map((field) => [field, boxText(field, storedAt(stored, field))]),
  ) as Record<TextField, string>;
  const draft = { text, flags };
  const result = settingsFromDraft(draft);
  return { draft, errors: { ...flagErrors, ...(result.ok ? {} : result.fieldErrors) } };
}
