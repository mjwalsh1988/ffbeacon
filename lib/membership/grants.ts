/**
 * Giving and taking away access for an order.
 *
 * One period per order (a unique index), so running a grant twice is safe. The
 * window is worked out here, with the periods an upgrade replaces treated as
 * already ended, which is what lets the new one start now. The database function
 * grant_membership_period then ends those and writes the new period in one
 * transaction, and refuses when the account's periods changed since they were
 * read. The order's context records the window that was really granted, which the
 * receipt, the order page and the renewal read.
 *
 * A season pass paid for after its season ended is given the next season.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { JsonColumn } from "@/lib/json-column";
import { formatMoney } from "@/lib/commerce/constants";
import { membershipSummary } from "@/lib/commerce/describe";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import type { MembershipSettings } from "./default-settings";
import { insertMembershipEvent } from "./events";
import { deactivatePerkCodes, reactivateUnusedPerkCodes } from "./perk-codes";
import { heldSeasonYears, nextPeriodWindow } from "./periods";
import { seasonForPayment, seasonWindow } from "./seasons";
import { loadMembershipSettingsStrict } from "./settings";
import { loadPeriodBasis, toPeriod } from "./store";
import { cancelRenewalForOrder } from "./stripe";
import type { MembershipContext, MembershipPeriod } from "./types";

type Client = SupabaseClient<Database>;
type PeriodRow = Database["public"]["Tables"]["membership_periods"]["Row"];
type GrantArgs = Database["public"]["Functions"]["grant_membership_period"]["Args"];

type GrantResult =
  | { status: "existing" | "granted"; period: PeriodRow }
  | { status: "stale" }
  | { status: "replaced_elsewhere"; periodIds: string[] };

const STALE_RETRIES = 3;

/** The order was credited for time that something else has already ended. */
export class CreditConflictError extends Error {}

async function periodForOrder(admin: Client, orderId: string): Promise<MembershipPeriod | null> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("*")
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toPeriod(data) : null;
}

/** The order's context as the period makes it true. */
function grantedContext(
  context: MembershipContext,
  period: MembershipPeriod,
  settings: MembershipSettings,
): MembershipContext {
  const { seasonYear } = period;
  const moved = seasonYear !== null && seasonYear !== context.seasonYear;
  return {
    ...context,
    seasonYear: seasonYear ?? context.seasonYear,
    windowStartsAt: period.startsAt,
    windowEndsAt: period.endsAt,
    // A season renews on the next season's first day, the other plans at the end.
    renewsAt: !context.autoRenew
      ? null
      : context.plan === "season" && seasonYear !== null
        ? seasonWindow(seasonYear + 1, settings).startsAt.toISOString()
        : period.endsAt,
    summary: membershipSummary(context.plan, period.startsAt, period.endsAt),
    ...(moved ? { movedFromSeasonYear: context.movedFromSeasonYear ?? context.seasonYear } : {}),
  };
}

/** Throws, because the renewal date is read from the context. */
async function writeContext(
  admin: Client,
  orderId: string,
  context: MembershipContext,
): Promise<void> {
  const { error } = await admin
    .from("orders")
    .update({ context: context as unknown as JsonColumn })
    .eq("id", orderId);
  if (error) throw new Error(`The granted dates were not saved on the order: ${error.message}`);
}

const sameInstant = (a: string | null, b: string) => a !== null && Date.parse(a) === Date.parse(b);

/** Finish a grant whose period was written but whose order was not updated. */
async function repairContext(
  admin: Client,
  orderId: string,
  context: MembershipContext,
  period: MembershipPeriod,
): Promise<void> {
  if (period.revokedAt) return;
  if (
    sameInstant(context.windowStartsAt, period.startsAt) &&
    sameInstant(context.windowEndsAt, period.endsAt)
  ) {
    return;
  }
  const settings = await loadMembershipSettingsStrict(admin);
  await writeContext(admin, orderId, grantedContext(context, period, settings));
}

export async function grantPeriodForOrder(admin: Client, order: Order): Promise<MembershipPeriod> {
  const context = order.context;
  const userId = order.user_id;
  const paidAtIso = order.paid_at;
  if (!isMembershipContext(context) || order.payment_status !== "paid" || !paidAtIso) {
    throw new Error("Only a paid membership order can be granted.");
  }
  if (!userId) throw new Error("The order has no account.");

  const existing = await periodForOrder(admin, order.id);
  if (existing) {
    await repairContext(admin, order.id, context, existing);
    return existing;
  }

  const settings = await loadMembershipSettingsStrict(admin);
  const paidAt = new Date(paidAtIso);

  const attempt = async (): Promise<GrantResult> => {
    const basis = await loadPeriodBasis(admin, userId);
    const periods = basis.periods.map((p) =>
      context.replacesPeriodIds.includes(p.id) && !p.revokedAt
        ? { ...p, revokedAt: paidAtIso, revokedReason: "upgrade" as const }
        : p,
    );
    const seasonYear =
      context.plan === "season" && context.seasonYear !== null
        ? seasonForPayment(context.seasonYear, paidAt, heldSeasonYears(periods, paidAt), settings)
        : context.seasonYear;
    const window = nextPeriodWindow({ plan: context.plan, periods, paidAt, settings, seasonYear });
    // A window that starts later (a season pass applied to a coming season)
    // replaces nothing yet: ending the current access now would leave a gap.
    const replaces = window.startsAt > paidAt ? [] : context.replacesPeriodIds;
    const args = {
      p_order_id: order.id,
      p_user_id: userId,
      p_plan: context.plan,
      p_starts_at: window.startsAt.toISOString(),
      p_ends_at: window.endsAt.toISOString(),
      p_season_year: window.seasonYear,
      p_subscription_id: order.subscription_id,
      p_replaces: replaces,
      p_revoked_at: paidAtIso,
      p_basis_count: basis.count,
      p_basis_updated_at: basis.updatedAt,
    };
    // The generated types do not say which arguments may be null.
    const { data, error } = await admin.rpc(
      "grant_membership_period",
      args as unknown as GrantArgs,
    );
    if (error) throw new Error(error.message);
    if (!data) throw new Error("The period was not written.");
    return data as unknown as GrantResult;
  };

  let result = await attempt();
  for (let retry = 0; result.status === "stale" && retry < STALE_RETRIES; retry += 1) {
    result = await attempt();
  }
  if (result.status === "stale") {
    throw new Error("The account's periods kept changing during the grant.");
  }

  if (result.status === "replaced_elsewhere") {
    await insertMembershipEvent(admin, {
      userId,
      kind: "credit_conflict",
      orderId: order.id,
      title: "Not granted: this order was credited for time that had already ended elsewhere",
      note: `The order used ${formatMoney(context.creditCents)} of upgrade credit.`,
      data: { periodIds: result.periodIds, creditCents: context.creditCents },
    });
    throw new CreditConflictError(
      "The membership this order was credited for was already ended by something else.",
    );
  }

  const period = toPeriod(result.period);
  if (result.status === "existing") {
    await repairContext(admin, order.id, context, period);
    return period;
  }

  const granted = grantedContext(context, period, settings);
  await insertMembershipEvent(admin, {
    userId,
    kind: "period_granted",
    orderId: order.id,
    periodId: period.id,
    subscriptionId: order.subscription_id,
    title: `${granted.summary} granted`,
    data: {
      plan: context.plan,
      renewal: context.renewal,
      replaced: context.replacesPeriodIds,
      amountCents: order.amount_cents,
    },
  });
  if (granted.seasonYear !== context.seasonYear) {
    await insertMembershipEvent(admin, {
      userId,
      kind: "payment_applied_late",
      orderId: order.id,
      periodId: period.id,
      title: `Paid after the ${context.seasonYear} season ended, applied to ${granted.seasonYear}`,
      data: {
        fromSeasonYear: context.seasonYear,
        toSeasonYear: granted.seasonYear,
        startsAt: period.startsAt,
        endsAt: period.endsAt,
      },
    });
  }
  await writeContext(admin, order.id, granted);
  return period;
}

async function orderWasRefunded(admin: Client, orderId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("orders")
    .select("payment_status")
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.payment_status === "refunded";
}

/**
 * Give back what an undone upgrade ended: each period that still has time left,
 * and its unused included review code. A period whose own order was refunded too
 * stays ended, and what THAT order had replaced is looked at in its place.
 */
async function restoreReplacedPeriods(
  admin: Client,
  orderId: string,
  atIso: string,
): Promise<void> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("id, user_id, order_id, ends_at")
    .eq("replaced_by_order_id", orderId)
    .eq("revoked_reason", "upgrade");
  if (error) throw new Error(error.message);

  for (const period of data ?? []) {
    if (period.order_id && (await orderWasRefunded(admin, period.order_id))) {
      await restoreReplacedPeriods(admin, period.order_id, atIso);
      continue;
    }
    if (Date.parse(period.ends_at) <= Date.parse(atIso)) continue;
    const cleared = await admin
      .from("membership_periods")
      .update({ revoked_at: null, revoked_reason: null, replaced_by_order_id: null })
      .eq("id", period.id);
    if (cleared.error) throw new Error(cleared.error.message);
    await insertMembershipEvent(admin, {
      userId: period.user_id,
      kind: "period_restored",
      orderId,
      periodId: period.id,
      title: "Earlier access restored: the upgrade that replaced it was refunded",
      note: "Its renewal was canceled by the upgrade and does not come back.",
    });
    if (period.order_id) await reactivateUnusedPerkCodes(admin, [period.order_id]);
  }
}

/** The refunded time had already been credited to an upgrade: tell the admin. */
async function noteRefundAfterUpgrade(
  admin: Client,
  orderId: string,
  period: { id: string; user_id: string; replaced_by_order_id: string | null },
  reason: "refund" | "dispute",
): Promise<void> {
  let creditCents: number | null = null;
  let upgradeOrderNumber: string | null = null;
  if (period.replaced_by_order_id) {
    const { data, error } = await admin
      .from("orders")
      .select("order_number, context")
      .eq("id", period.replaced_by_order_id)
      .maybeSingle();
    if (error) console.error("[membership] upgrade order read failed", orderId, error.message);
    const context = data?.context as unknown as Partial<MembershipContext> | null | undefined;
    creditCents = context?.creditCents ?? null;
    upgradeOrderNumber = data?.order_number ?? null;
  }
  const credit = creditCents === null ? "an unknown amount" : formatMoney(creditCents);
  await insertMembershipEvent(admin, {
    userId: period.user_id,
    kind: "refund_after_upgrade",
    orderId,
    periodId: period.id,
    title: `${reason === "refund" ? "Refunded" : "Charged back"} after an upgrade had credited it`,
    note: `The upgrade order ${upgradeOrderNumber ?? "(not found)"} used ${credit} of credit, and its access is still on.`,
    data: { creditCents, upgradeOrderId: period.replaced_by_order_id, reason },
  });
}

async function endPeriod(
  admin: Client,
  orderId: string,
  reason: "refund" | "dispute",
  atIso: string,
): Promise<void> {
  const { data, error } = await admin
    .from("membership_periods")
    .update({ revoked_at: atIso, revoked_reason: reason })
    .eq("order_id", orderId)
    .is("revoked_at", null)
    .select("id, user_id")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (data) {
    await insertMembershipEvent(admin, {
      userId: data.user_id,
      kind: "period_revoked",
      orderId,
      periodId: data.id,
      title: reason === "refund" ? "Access ended by a refund" : "Access ended by a chargeback",
    });
  } else {
    const earlier = await admin
      .from("membership_periods")
      .select("id, user_id, revoked_reason, replaced_by_order_id")
      .eq("order_id", orderId)
      .maybeSingle();
    if (earlier.error) throw new Error(earlier.error.message);
    if (earlier.data?.revoked_reason === "upgrade") {
      // What this order replaced was credited onward too, so nothing comes back.
      await noteRefundAfterUpgrade(admin, orderId, earlier.data, reason);
      return;
    }
  }
  await restoreReplacedPeriods(admin, orderId, atIso);
}

/**
 * A full refund or a lost chargeback: the access stops, its included review code
 * stops with it, and what an upgrade had replaced comes back. Never throws, so a
 * refund is never undone by it; a failure is recorded for the admin.
 */
export async function revokePeriodForOrder(
  admin: Client,
  orderId: string,
  reason: "refund" | "dispute",
  atIso: string,
): Promise<void> {
  const step = async (what: string, work: () => Promise<void>) => {
    try {
      await work();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error("[membership] revoke failed", orderId, what, message);
      await insertMembershipEvent(admin, {
        userId: null,
        kind: "revoke_failed",
        orderId,
        title: `After a refund, the ${what} step failed. Check this membership by hand.`,
        note: message,
      });
    }
  };
  await step("access", () => endPeriod(admin, orderId, reason, atIso));
  await step("review code", () => deactivatePerkCodes(admin, orderId));
  await cancelRenewalForOrder(admin, orderId);
}
