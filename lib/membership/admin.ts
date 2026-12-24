import "server-only";

/**
 * The admin's side of Beacon Plus: finding members, reading one member, and
 * giving, extending, removing and changing access by hand.
 *
 * A free period (source 'admin', plan 'comp') is written by grant_comp_period
 * (migration 0402), because grant_membership_period (migration 0401) only grants
 * for an order. The function takes the same per-account lock as a paid grant and
 * writes nothing when the window overlaps access the account already has, so a
 * period that appeared after the read makes the window be worked out again.
 *
 * Nothing here moves money. Every change writes a membership event with the
 * admin's id, and the admin's note goes there and nowhere else, so a failed write
 * is said in the result. A change to a renewal also emails the member.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { formatMoney } from "@/lib/commerce/constants";
import { formatEastern, formatEasternLongDate } from "@/lib/datetime";
import {
  buildAdminPlanChangeEmail,
  buildAdminRenewalOffEmail,
  buildAdminRenewalOnEmail,
  type AdminRenewalOff,
} from "@/lib/email/membership-admin-change-emails";
import { chargeWords } from "@/lib/email/membership-change-emails";
import type { BuiltEmail } from "@/lib/email/order-emails";
import { easternEpoch, easternParts } from "@/lib/relays/eastern-time";
import { stripeMode } from "@/lib/stripe/client";
import type { MembershipSettings } from "./default-settings";
import { recordMembershipEvent } from "./events";
import { programStart } from "./features";
import { sendMembershipEmail, type MembershipEmailArgs } from "./notify";
import {
  CARD_BLOCK_EVENTS,
  hasOpenChargeback,
  readCardBlock,
  readCardHold,
  renewalRefusalAdmin,
} from "./open-chargebacks";
import { deactivatePerkCodes } from "./perk-codes";
import {
  accessOutline,
  accessTimeline,
  activePeriod,
  addMonthsEastern,
  coverageEnd,
  effectiveEnd,
} from "./periods";
import { seasonWindow } from "./seasons";
import { loadMembershipSettingsStrict } from "./settings";
import { loadPeriodBasis, loadPeriods, toPeriod } from "./store";
import {
  cancelRenewal,
  cancelSubscriptionNow,
  changeRenewalPlan,
  keepRenewalOff,
  resumeRenewal,
  type SubscriptionRow,
} from "./stripe";
import { scheduledEnd } from "./season-switch";
import { PLAN_RANK, type MembershipPeriod, type MembershipPlan, type PeriodPlan } from "./types";
import {
  loadWaitingRenewal,
  stopWaitingRenewal,
  type CancelScope,
  type WaitingRenewal,
} from "./waiting-renewal";

type Client = SupabaseClient<Database>;
type CompArgs = Database["public"]["Functions"]["grant_comp_period"]["Args"];
type CompResult = { status: "granted" | "overlap"; period: { id: string } };

export type AdminResult = { ok: true; message: string } | { ok: false; error: string };

export const PLAN_LABELS: Record<PeriodPlan, string> = {
  monthly: "Monthly",
  season: "Season pass",
  yearly: "Yearly",
  comp: "Free (granted by admin)",
};

const LIVE_STATUSES = ["pending", "active", "past_due"];
const PAGE = 1000;
const SEARCH_CAP = 50;
const WRITE_ATTEMPTS = 3;

/* -------------------------------------------------------------------------- */
/* Accounts                                                                    */
/* -------------------------------------------------------------------------- */

export type AccountLookup =
  | { ok: true; userId: string }
  | { ok: false; reason: "failed" | "none" | "too-many"; error: string };

/** An account by its exact address, ignoring case. A failed search is not "no match". */
export async function findAccountByEmail(admin: Client, email: string): Promise<AccountLookup> {
  const wanted = email.trim().toLowerCase();
  const { data, error } = await admin.rpc("search_order_customers", {
    p_query: wanted,
    p_limit: SEARCH_CAP,
  });
  if (error) {
    console.error("[membership] account lookup failed", error.message);
    return { ok: false, reason: "failed", error: "The account lookup failed. Try again." };
  }
  const match = (data ?? []).find((row) => row.email.toLowerCase() === wanted);
  if (match) return { ok: true, userId: match.user_id };
  if ((data ?? []).length >= SEARCH_CAP) {
    return {
      ok: false,
      reason: "too-many",
      error: "Too many addresses contain that text to check them all.",
    };
  }
  return { ok: false, reason: "none", error: "No account has that email address." };
}

/* -------------------------------------------------------------------------- */
/* Reads                                                                       */
/* -------------------------------------------------------------------------- */

export const MEMBER_STATES = [
  "active",
  "starts-later",
  "renewing",
  "stopping",
  "canceled",
  "declined",
  "ended",
  "never-started",
  "comp",
] as const;
export type MemberState = (typeof MEMBER_STATES)[number];

export const MEMBER_STATE_LABELS: Record<MemberState, string> = {
  active: "Active",
  "starts-later": "Starts later",
  renewing: "Renewing",
  stopping: "Renewal set to stop",
  canceled: "Renewal canceled",
  declined: "Card declined",
  ended: "Ended",
  "never-started": "Never started",
  comp: "Free access",
};

/** The part of a renewal these pages describe. */
export type RenewalSummary = Pick<
  SubscriptionRow,
  | "plan"
  | "status"
  | "cancel_at_period_end"
  | "current_period_end"
  | "renewal_amount_cents"
  | "metadata"
>;

export interface MemberSummary {
  userId: string;
  plan: PeriodPlan | null;
  states: MemberState[];
  /**
   * The current or next run of access; for an ended member, the last period. Null
   * when the member never had access.
   */
  window: { startsAt: string; endsAt: string } | null;
  renewal: RenewalSummary | null;
}

/** Where a live renewal stands, in words. Never promises a charge that will not come. */
export function renewalChargeWords(renewal: RenewalSummary): string {
  const declined = renewal.status === "past_due" ? "The last card payment was declined." : "";
  const stops = scheduledEnd(renewal);
  if (stops) {
    const words = `Set to stop ${formatEastern(stops)} for a season pass. Any charge before then is at most a month's price.`;
    return [declined, words].filter(Boolean).join(" ");
  }
  if (declined) return `${declined} It is being retried.`;
  if (!renewal.current_period_end) return "No charge date is set.";
  const when = formatEastern(renewal.current_period_end);
  if (renewal.cancel_at_period_end) return `Off. It would have charged ${when}.`;
  const charge = `${formatMoney(renewal.renewal_amount_cents)} on ${when}`;
  return renewal.status === "pending"
    ? `Being set up. First charge ${charge}.`
    : `Next charge ${charge}.`;
}

/** Where a renewal stands when a chargeback is the reason, or null when it is not. */
export function renewalHoldWords(
  renewal: Pick<SubscriptionRow, "renewal_held_at" | "cancel_at_period_end">,
  chargebackOpen: boolean,
): string | null {
  if (renewal.renewal_held_at) {
    if (chargebackOpen && !renewal.cancel_at_period_end) {
      return "A chargeback is open and Stripe has not confirmed the stop of this renewal yet. It is tried again every hour.";
    }
    return chargebackOpen
      ? "Stopped because a chargeback is open. It is turned back on if the chargeback closes without a loss before the renewal date, unless you or the member turn it off for good."
      : "Stopped for a chargeback that has since closed. The hourly check turns it back on, or records that it had ended.";
  }
  if (!chargebackOpen) return null;
  return renewal.cancel_at_period_end
    ? "A chargeback is open. The renewal was already off, so it stays off when the chargeback closes."
    : "A chargeback is open, and this renewal has not been stopped yet. The hourly check stops it.";
}

/** The plans a renewal can move down to. Stripe refuses one that is off. */
export function smallerRenewalPlans(renewal: RenewalSummary): MembershipPlan[] {
  if (renewal.status !== "active" || renewal.cancel_at_period_end) return [];
  return (Object.keys(PLAN_RANK) as MembershipPlan[]).filter(
    (plan) => PLAN_RANK[plan] < PLAN_RANK[renewal.plan as MembershipPlan],
  );
}

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

/** Every row of a read, a page at a time. The query must have a stable order. */
async function readAll<T>(query: (from: number, to: number) => Page<T>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await query(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return rows;
  }
}

export function summarizeMember(
  userId: string,
  periods: MembershipPeriod[],
  renewal: RenewalSummary | null,
  now: Date,
): MemberSummary {
  const run = accessTimeline(periods, now)[0];
  const current = activePeriod(periods, now);
  // A coming period that was revoked ended before it started, so it gave nothing.
  const past = periods
    .filter((p) => effectiveEnd(p) > new Date(p.startsAt))
    .sort((a, b) => effectiveEnd(b).getTime() - effectiveEnd(a).getTime())[0];
  const upcoming = periods
    .filter((p) => !p.revokedAt && new Date(p.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  const shown = current ?? upcoming ?? past ?? periods[0] ?? null;

  const states: MemberState[] = [];
  if (current) states.push("active");
  else if (run) states.push("starts-later");
  if (renewal?.status === "past_due") states.push("declined");
  else if (renewal && scheduledEnd(renewal)) states.push("stopping");
  else if (renewal) states.push(renewal.cancel_at_period_end ? "canceled" : "renewing");
  if (!run && periods.length > 0) states.push(past ? "ended" : "never-started");
  if (periods.some((p) => p.plan === "comp" && !p.revokedAt && new Date(p.endsAt) > now)) {
    states.push("comp");
  }

  return {
    userId,
    plan: shown?.plan ?? (renewal?.plan as PeriodPlan | undefined) ?? null,
    states,
    window: run
      ? { startsAt: run.startsAt.toISOString(), endsAt: run.endsAt.toISOString() }
      : past
        ? { startsAt: past.startsAt, endsAt: effectiveEnd(past).toISOString() }
        : null,
    renewal,
  };
}

/**
 * Every account that has ever had a period or has a live renewal, latest access
 * end first. State is worked out from all of an account's rows, so the filters
 * are applied after the read.
 */
export async function loadMembers(admin: Client, now: Date): Promise<MemberSummary[]> {
  const [periodRows, renewals] = await Promise.all([
    readAll((from, to) =>
      admin
        .from("membership_periods")
        .select(
          "id, user_id, plan, starts_at, ends_at, season_year, source, order_id, subscription_id, revoked_at, revoked_reason",
        )
        .order("ends_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    readAll((from, to) =>
      admin
        .from("membership_subscriptions")
        .select(
          "user_id, plan, status, cancel_at_period_end, current_period_end, renewal_amount_cents, metadata",
        )
        .in("status", LIVE_STATUSES)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
  ]);

  const byUser = new Map<string, MembershipPeriod[]>();
  for (const row of periodRows) {
    const list = byUser.get(row.user_id) ?? [];
    list.push(toPeriod(row as Parameters<typeof toPeriod>[0]));
    byUser.set(row.user_id, list);
  }
  const renewalOf = new Map<string, RenewalSummary>();
  for (const renewal of renewals) {
    if (!renewalOf.has(renewal.user_id)) renewalOf.set(renewal.user_id, renewal);
    if (!byUser.has(renewal.user_id)) byUser.set(renewal.user_id, []);
  }
  return [...byUser].map(([userId, periods]) =>
    summarizeMember(userId, periods, renewalOf.get(userId) ?? null, now),
  );
}

export async function loadLiveRenewal(
  admin: Client,
  userId: string,
): Promise<SubscriptionRow | null> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("*")
    .eq("user_id", userId)
    .in("status", LIVE_STATUSES)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export const EVENTS_PAGE_SIZE = 50;

/**
 * One page of an account's history. Counted first: the database answers a page
 * past the last row with an error, so the page asked for is brought into range.
 */
async function loadHistory(admin: Client, userId: string, wanted: number) {
  const { count, error } = await admin
    .from("membership_events")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const eventPages = Math.max(1, Math.ceil((count ?? 0) / EVENTS_PAGE_SIZE));
  const eventsPage = Math.min(Math.max(1, wanted), eventPages);
  const from = (eventsPage - 1) * EVENTS_PAGE_SIZE;
  const events = await admin
    .from("membership_events")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id")
    .range(from, from + EVENTS_PAGE_SIZE - 1);
  if (events.error) throw new Error(events.error.message);
  return { events: events.data ?? [], eventsPage, eventPages };
}

export async function loadMemberDetail(admin: Client, userId: string, eventsPage: number) {
  const [basis, subscriptions, orders, history] = await Promise.all([
    loadPeriodBasis(admin, userId),
    readAll((start, end) =>
      admin
        .from("membership_subscriptions")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(start, end),
    ),
    readAll((start, end) =>
      admin
        .from("orders")
        .select(
          "id, order_number, payment_status, amount_cents, created_at, context, dispute_status",
        )
        .eq("user_id", userId)
        .eq("context->>kind", "membership")
        .order("created_at", { ascending: false })
        .order("id")
        .range(start, end),
    ),
    loadHistory(admin, userId, eventsPage),
  ]);
  return { periods: basis.periods, subscriptions, orders, ...history };
}

/* -------------------------------------------------------------------------- */
/* Writing a free period                                                       */
/* -------------------------------------------------------------------------- */

interface NewWindow {
  startsAt: Date;
  endsAt: Date;
  seasonYear: number | null;
}
type Plan = { ok: true; window: NewWindow } | { ok: false; error: string };

const span = (startsAt: Date | string, endsAt: Date | string) =>
  `${formatEastern(new Date(startsAt).toISOString())} to ${formatEastern(new Date(endsAt).toISOString())}`;

function overlapping(periods: MembershipPeriod[], window: NewWindow): MembershipPeriod | null {
  return (
    periods.find(
      (p) =>
        !p.revokedAt &&
        new Date(p.startsAt) < window.endsAt &&
        effectiveEnd(p) > window.startsAt,
    ) ?? null
  );
}

async function writeFreePeriod(
  admin: Client,
  userId: string,
  plan: (periods: MembershipPeriod[]) => Plan,
): Promise<{ ok: true; periodId: string; window: NewWindow } | { ok: false; error: string }> {
  for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
    const before = await loadPeriodBasis(admin, userId);
    const planned = plan(before.periods);
    if (!planned.ok) return planned;
    const { window } = planned;
    const clash = overlapping(before.periods, window);
    if (clash) {
      return {
        ok: false,
        error: `Those dates overlap access this account already has, ${span(clash.startsAt, clash.endsAt)}. Use custom dates that do not overlap it.`,
      };
    }
    const args = {
      p_user_id: userId,
      p_starts_at: window.startsAt.toISOString(),
      p_ends_at: window.endsAt.toISOString(),
      p_season_year: window.seasonYear,
    };
    // The generated types do not say which arguments may be null.
    const { data, error } = await admin.rpc("grant_comp_period", args as unknown as CompArgs);
    if (error || !data) {
      console.error("[membership] free period write failed", error?.message);
      return { ok: false, error: "The access was not saved. Try again." };
    }
    const result = data as unknown as CompResult;
    if (result.status === "granted") return { ok: true, periodId: result.period.id, window };
  }
  return { ok: false, error: "This account kept changing. Try again." };
}

/** Midnight Eastern at the start of a YYYY-MM-DD date, moved by whole days. */
export function easternDay(date: string, plusDays = 0): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(easternEpoch(year, month, day + plusDays));
}

/** The same Eastern wall-clock time, a number of calendar days later. */
function addDaysEastern(date: Date, days: number): Date {
  const p = easternParts(date);
  return new Date(easternEpoch(p.year, p.month, p.day + days, p.hour, p.minute));
}

export type GrantLength =
  | { length: "month" }
  | { length: "year" }
  | { length: "season"; seasonYear: number }
  | { length: "until"; endsOn: string }
  | { length: "custom"; startsOn: string; endsOn: string };

/**
 * Where a free period goes. Like a paid one, it starts when current access ends,
 * or now, and never before the program opens. Custom dates are taken as typed.
 */
function planGrant(
  grant: GrantLength,
  periods: MembershipPeriod[],
  now: Date,
  settings: MembershipSettings,
): Plan {
  const opens = programStart(settings);
  const earliest = now > opens ? now : opens;
  const next = (from: Date) => coverageEnd(periods, from) ?? from;

  let window: NewWindow;
  if (grant.length === "custom") {
    window = {
      startsAt: easternDay(grant.startsOn),
      endsAt: easternDay(grant.endsOn, 1),
      seasonYear: null,
    };
  } else if (grant.length === "season") {
    const season = seasonWindow(grant.seasonYear, settings);
    window = {
      startsAt: next(season.startsAt > earliest ? season.startsAt : earliest),
      endsAt: season.endsAt,
      seasonYear: grant.seasonYear,
    };
  } else {
    const startsAt = next(earliest);
    const endsAt =
      grant.length === "until"
        ? easternDay(grant.endsOn, 1)
        : addMonthsEastern(startsAt, grant.length === "month" ? 1 : 12);
    window = { startsAt, endsAt, seasonYear: null };
  }

  if (window.endsAt <= now) return { ok: false, error: "That access would already be over." };
  if (window.endsAt <= window.startsAt) {
    return {
      ok: false,
      error: `The end is not after the start. This access would start ${formatEastern(window.startsAt.toISOString())}.`,
    };
  }
  return { ok: true, window };
}

interface Change {
  userId: string;
  adminId: string;
  note: string | null;
}

/** Added to a result whose history entry, and the admin's note in it, was lost. */
const historyWords = (saved: boolean) =>
  saved ? "" : "The history entry could not be saved, so the history does not show this or your note.";

const joined = (...sentences: string[]) => sentences.filter(Boolean).join(" ");

export async function grantFreeAccess(
  admin: Client,
  change: Change,
  grant: GrantLength,
  now: Date = new Date(),
): Promise<AdminResult> {
  const settings = await loadMembershipSettingsStrict(admin);
  const written = await writeFreePeriod(admin, change.userId, (periods) =>
    planGrant(grant, periods, now, settings),
  );
  if (!written.ok) return written;
  const { startsAt, endsAt } = written.window;
  const saved = await recordMembershipEvent(admin, {
    userId: change.userId,
    kind: "comp_granted",
    actor: "admin",
    actorUserId: change.adminId,
    periodId: written.periodId,
    title: "Free access granted by the admin",
    note: change.note,
    data: {
      length: grant.length,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    },
  });
  // The access is given by now, so a failed read here must not read as a failure:
  // granting again would give the time twice.
  let charge = "";
  try {
    const renewal = await loadLiveRenewal(admin, change.userId);
    if (renewal && !renewal.cancel_at_period_end) {
      charge = "This member's card still renews on its usual date.";
    }
  } catch (err) {
    console.error("[membership] renewal read failed", err instanceof Error ? err.message : err);
    charge = "Whether a card renewal is on could not be checked: reload the page to see.";
  }
  return {
    ok: true,
    message: joined(`Access granted, ${span(startsAt, endsAt)}.`, charge, historyWords(saved)),
  };
}

export type Extension = { by: "days"; days: number } | { by: "date"; endsOn: string };

/**
 * More time after the last period, written as its own free period so a paid
 * period (and the upgrade credit worked out from it) is never altered. Refused
 * while a card renewal is on: its charge date would not move.
 */
export async function extendAccess(
  admin: Client,
  change: Change,
  extension: Extension,
  now: Date = new Date(),
): Promise<AdminResult> {
  const renewal = await loadLiveRenewal(admin, change.userId);
  if (renewal && !renewal.cancel_at_period_end) {
    return {
      ok: false,
      error:
        "This member's card renewal is on, and extending would not move the charge date. Use Grant free access instead: it adds a free period after the current one.",
    };
  }
  const written = await writeFreePeriod(admin, change.userId, (periods) => {
    const last = periods
      .filter((p) => !p.revokedAt)
      .sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))[0];
    if (!last || new Date(last.endsAt) <= now) {
      return { ok: false, error: "There is no current or coming access to extend. Grant access instead." };
    }
    const startsAt = new Date(last.endsAt);
    const endsAt =
      extension.by === "days"
        ? addDaysEastern(startsAt, extension.days)
        : easternDay(extension.endsOn, 1);
    if (endsAt <= startsAt) {
      return {
        ok: false,
        error: `Pick a date after the current end, ${formatEastern(last.endsAt)}.`,
      };
    }
    return { ok: true, window: { startsAt, endsAt, seasonYear: null } };
  });
  if (!written.ok) return written;
  const { startsAt, endsAt } = written.window;
  const saved = await recordMembershipEvent(admin, {
    userId: change.userId,
    kind: "comp_extended",
    actor: "admin",
    actorUserId: change.adminId,
    periodId: written.periodId,
    title: "Access extended by the admin",
    note: change.note,
    data: { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
  });
  return {
    ok: true,
    message: joined(`Access extended to ${formatEastern(endsAt.toISOString())}.`, historyWords(saved)),
  };
}

/**
 * End access now: one period, or every current and coming one. The renewal is
 * canceled first when it belongs to what is removed, so a removed member is not
 * charged; if Stripe refuses, nothing is changed. No refund is made.
 */
export async function removeAccess(
  admin: Client,
  change: Change,
  periodId: string | "all",
  now: Date = new Date(),
): Promise<AdminResult> {
  const { periods } = await loadPeriodBasis(admin, change.userId);
  const targets = periods.filter(
    (p) => !p.revokedAt && new Date(p.endsAt) > now && (periodId === "all" || p.id === periodId),
  );
  const renewal = await loadLiveRenewal(admin, change.userId);
  const cancel =
    renewal !== null &&
    (periodId === "all" ||
      targets.some(
        (p) =>
          p.subscriptionId === renewal.id ||
          (p.orderId !== null && p.orderId === renewal.origin_order_id),
      ));
  if (targets.length === 0 && !(periodId === "all" && renewal)) {
    return { ok: false, error: "There is no current or coming access to remove." };
  }

  const by = { actor: "admin" as const, actorUserId: change.adminId };
  if (renewal && cancel && !(await cancelSubscriptionNow(admin, renewal, "admin", by))) {
    return {
      ok: false,
      error: "The card renewal is not confirmed as canceled, so no access was removed. Try again.",
    };
  }

  if (targets.length > 0) {
    const { error } = await admin
      .from("membership_periods")
      .update({ revoked_at: now.toISOString(), revoked_reason: "admin" })
      .eq("user_id", change.userId)
      .in(
        "id",
        targets.map((p) => p.id),
      )
      .is("revoked_at", null);
    if (error) {
      console.error("[membership] remove failed", change.userId, error.message);
      return {
        ok: false,
        error: cancel
          ? "The renewal was canceled but the access was not removed. Try again."
          : "The access was not removed. Try again.",
      };
    }
  }

  let codeFailed = false;
  let saved = true;
  for (const period of targets) {
    if (period.orderId) {
      try {
        await deactivatePerkCodes(admin, period.orderId);
      } catch (err) {
        codeFailed = true;
        console.error(
          "[membership] review code not switched off",
          period.orderId,
          err instanceof Error ? err.message : err,
        );
      }
    }
    const recorded = await recordMembershipEvent(admin, {
      userId: change.userId,
      kind: "period_revoked",
      ...by,
      periodId: period.id,
      orderId: period.orderId,
      title: "Access ended by the admin",
      note: change.note,
    });
    saved = saved && recorded;
  }
  if (targets.length === 0) {
    saved = await recordMembershipEvent(admin, {
      userId: change.userId,
      kind: "admin_renewal_canceled",
      ...by,
      subscriptionId: renewal?.id,
      title: "Renewal canceled by the admin",
      note: change.note,
    });
  }

  // Removing monthly alone leaves the renewal of a season pass bought ahead on.
  let season: WaitingRenewal | null = null;
  if (cancel && periodId !== "all") {
    season = await loadWaitingRenewal(admin, change.userId, now).catch((err) => {
      console.error("[membership] season renewal read failed", err instanceof Error ? err.message : err);
      return null;
    });
  }

  const removed = targets.length === 1 ? "1 period" : `${targets.length} periods`;
  return {
    ok: true,
    message: [
      `Removed ${removed}.`,
      cancel ? "The card renewal was canceled." : "",
      season ? seasonStillOnWords(season) : "",
      codeFailed ? "A review code could not be switched off: turn it off under Orders, Coupons." : "",
      "No money was refunded.",
      historyWords(saved),
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/* -------------------------------------------------------------------------- */
/* Changing a renewal                                                          */
/* -------------------------------------------------------------------------- */

const seasonStillOnWords = (season: WaitingRenewal) =>
  `The season pass renewal is still on: ${chargeWords(season)}.`;

/** Stripe may still have made a change that is unconfirmed, so it never reads as "nothing changed". */
const UNCONFIRMED =
  "We could not confirm that change. Reload this page to see where it stands.";

const notChanged = (failed: { unconfirmed?: true; message?: string }): AdminResult => ({
  ok: false,
  error: failed.unconfirmed
    ? UNCONFIRMED
    : (failed.message ?? "Stripe did not accept the change. Nothing was changed."),
});

/**
 * Email the member about a change the admin made, once per change, and say in
 * words whether it went out. `key` names the change. The change stands whatever
 * happens here, so nothing is thrown.
 */
async function tellMember(
  admin: Client,
  args: {
    userId: string;
    subscriptionId: string | null;
    template: MembershipEmailArgs["template"];
    key: string;
    email: () => BuiltEmail | Promise<BuiltEmail>;
  },
): Promise<string> {
  try {
    const { key } = args;
    await sendMembershipEmail(admin, { ...args, email: await args.email() });
    const { data, error } = await admin
      .from("membership_events")
      .select("data")
      .eq("kind", "email_sent")
      .eq("data->>key", key)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(20);
    if (error) throw new Error(error.message);
    const statuses = (data ?? []).map((row) => (row.data as { status?: string } | null)?.status);
    if (statuses.includes("sent")) return "The member was emailed.";
    if (statuses.includes("sending")) return "An email to the member is being sent.";
  } catch (err) {
    console.error("[membership] admin change email failed", err instanceof Error ? err.message : err);
  }
  return "No email to the member is confirmed, so tell them yourself.";
}

/** Names one change: a renewal's row gets a new updated_at with every change to it. */
const changeKey = (what: string, renewal: SubscriptionRow) =>
  `admin-${what}:${renewal.id}:${renewal.updated_at}`;

/** What monthly still charges after the season pass renewal alone was stopped. */
function monthlyLeftOn(renewal: SubscriptionRow | null): AdminRenewalOff["monthlyStillOn"] {
  if (!renewal || renewal.plan !== "monthly") return null;
  const stopsAt = scheduledEnd(renewal);
  if (!stopsAt && renewal.cancel_at_period_end) return null;
  const next = renewal.status === "past_due" ? null : renewal.current_period_end;
  const ahead =
    next !== null && Date.parse(next) > Date.now() && (!stopsAt || Date.parse(next) < Date.parse(stopsAt));
  return {
    stopsAt,
    charge: ahead ? { renewsAt: next, amountCents: renewal.renewal_amount_cents } : null,
  };
}

/**
 * Turn the card renewal on or off. Turning it off follows the member's own rule:
 * a season pass renewal waiting for monthly to stop stays on unless `scope` is
 * "both", or "season" to stop that one alone. `scope` means nothing when `on`.
 */
export async function setMemberRenewal(
  admin: Client,
  change: Change,
  on: boolean,
  scope: CancelScope = "current",
): Promise<AdminResult> {
  const renewal = await loadLiveRenewal(admin, change.userId);
  const by = { actor: "admin" as const, actorUserId: change.adminId };
  let saved = true;
  const record = async (title: string, orderId: string | null = null) => {
    const recorded = await recordMembershipEvent(admin, {
      userId: change.userId,
      kind: "admin_renewal_change",
      ...by,
      subscriptionId: renewal?.id,
      orderId,
      title,
      note: change.note,
    });
    saved = saved && recorded;
  };
  if (on) {
    if (!renewal) return { ok: false, error: "This account has no card renewal." };
    const hold = await readCardHold(admin, change.userId);
    if (hold) return { ok: false, error: renewalRefusalAdmin(hold) };
    const stops = scheduledEnd(renewal);
    if (stops) {
      return {
        ok: false,
        error: `Monthly is set to stop ${formatEasternLongDate(stops)} for a season pass and cannot be turned back on. If the pass was refunded, the member can buy any plan again.`,
      };
    }
    if (!renewal.cancel_at_period_end) return { ok: false, error: "The renewal is already on." };
    const renewsAt = renewal.current_period_end;
    // The member is told the next charge, so one must be coming.
    if (!renewsAt || Date.parse(renewsAt) <= Date.now()) {
      return {
        ok: false,
        error: "This renewal has no coming charge date, so it cannot be turned back on. The member can buy a plan again.",
      };
    }
    const resumed = await resumeRenewal(admin, renewal, by);
    if (!resumed.ok) return notChanged(resumed);
    await record("Admin turned renewal back on");
    const charge = { renewsAt, amountCents: renewal.renewal_amount_cents };
    const emailed = await tellMember(admin, {
      userId: change.userId,
      subscriptionId: renewal.id,
      template: "admin_renewal_on",
      key: changeKey("on", renewal),
      email: () => buildAdminRenewalOnEmail(charge),
    });
    return {
      ok: true,
      message: joined(
        `Renewal turned back on. ${chargeWords(charge)}.`,
        emailed,
        historyWords(saved),
      ),
    };
  }

  const season = await loadWaitingRenewal(admin, change.userId);
  const offEmail = async (
    off: AdminRenewalOff["off"],
    left: Pick<AdminRenewalOff, "seasonStillOn" | "seasonUnconfirmed" | "monthlyStillOn">,
    paidThrough: string | null = null,
  ) => {
    const now = new Date();
    const access = accessOutline(await loadPeriods(admin, change.userId), now, paidThrough);
    return buildAdminRenewalOffEmail({ off, access, ...left }, now);
  };
  const stopSeasonAlone = async (waiting: WaitingRenewal): Promise<AdminResult> => {
    if (!(await stopWaitingRenewal(admin, change.userId, waiting.orderId, by))) {
      return {
        ok: false,
        error: "The season pass renewal is not confirmed as turned off. Try again.",
      };
    }
    await record("Admin turned the season pass renewal off", waiting.orderId);
    const emailed = await tellMember(admin, {
      userId: change.userId,
      subscriptionId: renewal?.id ?? null,
      template: "admin_renewal_off",
      // It is turned off once and for good, so the order names the change.
      key: `admin-season-off:${waiting.orderId}`,
      email: () => offEmail("season", { seasonStillOn: null, monthlyStillOn: monthlyLeftOn(renewal) }),
    });
    return {
      ok: true,
      message: joined("Season pass renewal turned off.", emailed, historyWords(saved)),
    };
  };

  if (season && (scope === "season" || (scope === "both" && !renewal))) return stopSeasonAlone(season);
  if (!renewal || (scope === "season" && renewal.plan !== "season")) {
    return {
      ok: false,
      error: season
        ? `Monthly has already stopped. ${seasonStillOnWords(season)}`
        : "This account has no card renewal to turn off.",
    };
  }
  // Off for now, for an open chargeback: turning it off makes it stay off.
  const held =
    renewal.cancel_at_period_end &&
    !scheduledEnd(renewal) &&
    renewal.status !== "past_due" &&
    !!renewal.renewal_held_at;
  if (renewal.cancel_at_period_end && !scheduledEnd(renewal) && !held) {
    if (season && scope === "both") return stopSeasonAlone(season);
    return {
      ok: false,
      error: joined("The renewal is already off.", season ? seasonStillOnWords(season) : ""),
    };
  }

  if (held && !(await keepRenewalOff(admin, renewal, by))) {
    return { ok: false, error: UNCONFIRMED };
  }
  const canceled = held
    ? { ok: true as const, atOnce: false, paidThrough: null }
    : await cancelRenewal(admin, renewal, by);
  if (!canceled.ok) return notChanged(canceled);
  await record("Admin turned renewal off");
  const stopSeason = season !== null && scope === "both";
  let seasonLeft = season;
  if (season && stopSeason && (await stopWaitingRenewal(admin, change.userId, season.orderId, by))) {
    await record("Admin turned the season pass renewal off", season.orderId);
    seasonLeft = null;
  }

  // The stop may have gone through, so neither message says the season pass is still on.
  const seasonUnconfirmed = stopSeason && seasonLeft !== null;
  const off = !season ? "renewal" : seasonLeft ? "monthly" : "both";
  const emailed = await tellMember(admin, {
    userId: change.userId,
    subscriptionId: renewal.id,
    // Ended at once, Stripe's own event also sends a "membership ended" email.
    // Claiming that one's key means the member gets one email and not two.
    ...(canceled.atOnce
      ? { template: "membership_ended" as const, key: `ended:${renewal.id}` }
      : { template: "admin_renewal_off" as const, key: changeKey("off", renewal) }),
    email: () =>
      offEmail(
        off,
        { seasonStillOn: seasonLeft, seasonUnconfirmed, monthlyStillOn: null },
        canceled.paidThrough,
      ),
  });
  return {
    ok: true,
    message: joined(
      off === "renewal"
        ? "Renewal turned off."
        : off === "both"
          ? "Monthly and season pass renewals turned off."
          : "Monthly renewal turned off.",
      renewal.status === "past_due"
        ? "The card had been declined, so the renewal ended at once and any grace days of access are over."
        : "",
      seasonUnconfirmed
        ? "We could not confirm that the season pass renewal was turned off. Reload this page to see where it stands."
        : seasonLeft
          ? seasonStillOnWords(seasonLeft)
          : "",
      emailed,
      historyWords(saved),
    ),
  };
}

/** Plans as they read in an email's sentence. */
const PLAN_WORDS: Record<MembershipPlan, string> = {
  monthly: "monthly",
  season: "the season pass",
  yearly: "yearly",
};

export async function setMemberRenewalPlan(
  admin: Client,
  change: Change,
  plan: MembershipPlan,
): Promise<AdminResult> {
  const renewal = await loadLiveRenewal(admin, change.userId);
  if (!renewal) return { ok: false, error: "This account has no card renewal." };
  const by = { actor: "admin" as const, actorUserId: change.adminId };
  const result = await changeRenewalPlan(admin, renewal, plan, by);
  if (!result.ok) {
    if (result.unconfirmed) return { ok: false, error: UNCONFIRMED };
    const error = {
      "not-lower": "A renewal can only move to a smaller plan.",
      "not-active": "Only an active renewal with a coming charge date can change plan.",
      failed: "Stripe did not accept the change. Try again.",
    }[result.reason];
    return { ok: false, error: result.message ?? error };
  }
  const saved = await recordMembershipEvent(admin, {
    userId: change.userId,
    kind: "admin_plan_change",
    ...by,
    subscriptionId: renewal.id,
    title: `Admin changed the renewal to ${PLAN_LABELS[plan]}`,
    note: change.note,
  });
  // Read back: the date and the amount are what the change just stored.
  const next = await loadLiveRenewal(admin, change.userId).catch((err) => {
    console.error("[membership] renewal read failed", err instanceof Error ? err.message : err);
    return null;
  });
  const charge = next?.current_period_end
    ? { renewsAt: next.current_period_end, amountCents: next.renewal_amount_cents }
    : null;
  const emailed = await tellMember(admin, {
    userId: change.userId,
    subscriptionId: renewal.id,
    template: "admin_plan_change",
    key: changeKey("plan", renewal),
    email: () => {
      if (!charge) throw new Error("The next charge could not be read.");
      return buildAdminPlanChangeEmail({ plan: PLAN_WORDS[plan], ...charge });
    },
  });
  return {
    ok: true,
    message: joined(
      `The renewal is now ${PLAN_LABELS[plan]}.`,
      charge ? `${chargeWords(charge)}.` : "",
      emailed,
      historyWords(saved),
    ),
  };
}

/** The mode of the key in use, or null with none. */
const keyLivemode = () =>
  [true, false].find((livemode) => stripeMode(livemode) === "same") ?? null;

/**
 * Allow card payments again after a lost chargeback, or turn them back off. The
 * event is the choice itself (open-chargebacks.ts), so one that is not saved
 * changes nothing. `shown` is the lost chargebacks the admin was looking at: one
 * lost since is not covered by their choice. A renewal is never started or stopped
 * here.
 */
export async function setCardBlock(
  admin: Client,
  change: Change,
  allowed: boolean,
  shown: string[],
): Promise<AdminResult> {
  const [{ lost, blocked }, chargebackOpen] = await Promise.all([
    readCardBlock(admin, change.userId),
    hasOpenChargeback(admin, change.userId),
  ]);
  if (lost.length === 0) {
    return { ok: false, error: "This account has no lost chargeback, so card payments are not blocked." };
  }
  if (lost.length !== shown.length || lost.some((id) => !shown.includes(id))) {
    return {
      ok: false,
      error:
        "This member's lost chargebacks changed since the page loaded, so nothing was changed. Reload the page and look at them first.",
    };
  }
  if (allowed !== blocked) {
    return { ok: false, error: `Card payments are already ${allowed ? "allowed" : "off"} for this member.` };
  }
  const saved = await recordMembershipEvent(admin, {
    userId: change.userId,
    kind: allowed ? CARD_BLOCK_EVENTS.lifted : CARD_BLOCK_EVENTS.restored,
    actor: "admin",
    actorUserId: change.adminId,
    title: allowed
      ? "Card payments allowed again by the admin after a lost chargeback"
      : "Card payments turned off again by the admin",
    note: change.note,
    data: { disputes: lost, livemode: keyLivemode() },
  });
  if (!saved) return { ok: false, error: "The change was not saved. Try again." };
  if (allowed) {
    return {
      ok: true,
      message: `Card payments are allowed. The member can buy a membership by card again${chargebackOpen ? " once the open chargeback closes" : ""}. No renewal was turned on.`,
    };
  }
  // Saved by now, so a failed read here must not read as a failure.
  const renewal = await loadLiveRenewal(admin, change.userId).catch((err) => {
    console.error("[membership] renewal read failed", err instanceof Error ? err.message : err);
    return "unknown" as const;
  });
  const running =
    renewal === "unknown"
      ? "Whether a card renewal is on could not be checked: reload the page to see."
      : renewal && !renewal.cancel_at_period_end
        ? "A card renewal is still on and will charge. Turn it off under Card renewal if you want it stopped."
        : "";
  return { ok: true, message: joined("Card payments are off for this member.", running) };
}
