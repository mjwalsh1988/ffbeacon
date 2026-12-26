/**
 * Service-role reads the admin order page and its actions share for a membership
 * order. Callers have already passed requireAdmin. Every read throws on failure,
 * so a failed read is never mistaken for "nothing there".
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Order } from "@/lib/commerce/types";
import type { Database } from "@/lib/database.types";
import { renewalHoldWords } from "@/lib/membership/admin";
import { CODE_NOT_ISSUED_KIND } from "@/lib/membership/admin-alerts";
import { CODE_WAITING_KIND } from "@/lib/membership/perk-codes";
import {
  CREDIT_DISPUTED_KIND,
  CREDIT_KEPT_KIND,
  REVIEW_USED_LATE_KIND,
} from "@/lib/membership/grants";
import { readCardBlock } from "@/lib/membership/open-chargebacks";
import type { MembershipContext } from "@/lib/membership/types";

type Client = SupabaseClient<Database>;

export const LATE_PAYMENT_EMAIL_KIND = "late_payment_email";
/** Written by grants.ts on a monthly charge inside a season pass. */
const INSIDE_SEASON = "monthly_inside_season";

export interface CreditAlreadyGiven {
  /** Null when the upgrade order could not be found. */
  creditCents: number | null;
  upgradeOrderNumber: string | null;
}

/** The access this order gave, or null when it gave none. */
export async function loadOrderPeriod(
  admin: Client,
  orderId: string,
): Promise<{ starts_at: string; ends_at: string; revoked_at: string | null } | null> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("starts_at, ends_at, revoked_at")
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/** Null unless an upgrade ended this order's access and credited its unused time. */
export async function loadCreditAlreadyGiven(
  admin: Client,
  orderId: string,
): Promise<CreditAlreadyGiven | null> {
  const period = await admin
    .from("membership_periods")
    .select("revoked_reason, replaced_by_order_id")
    .eq("order_id", orderId)
    .maybeSingle();
  if (period.error) throw new Error(period.error.message);
  if (period.data?.revoked_reason !== "upgrade") return null;

  const upgradeId = period.data.replaced_by_order_id;
  if (!upgradeId) return { creditCents: null, upgradeOrderNumber: null };
  const upgrade = await admin
    .from("orders")
    .select("order_number, context")
    .eq("id", upgradeId)
    .maybeSingle();
  if (upgrade.error) throw new Error(upgrade.error.message);
  const context = upgrade.data?.context as unknown as Partial<MembershipContext> | null | undefined;
  return {
    creditCents: context?.creditCents ?? null,
    upgradeOrderNumber: upgrade.data?.order_number ?? null,
  };
}

export interface MembershipNotice {
  id: string;
  kind: string;
  title: string;
  note: string | null;
  created_at: string;
  /** Settled on the member's page, so the notice links there. */
  onMemberPage?: boolean;
}

const COLUMNS = "id, kind, title, note, created_at";

/** What the open chargeback on this order has done to the account's card renewal. */
async function chargebackRenewalNote(admin: Client, userId: string): Promise<string> {
  const { data, error } = await admin
    .from("membership_subscriptions")
    .select("renewal_held_at, cancel_at_period_end")
    .eq("user_id", userId)
    .neq("status", "canceled")
    .order("created_at", { ascending: false })
    .order("id")
    .limit(1);
  if (error) throw new Error(error.message);
  const renewal = data?.[0];
  return (
    (renewal && renewalHoldWords(renewal, true)) ??
    "The member has no card renewal running, and cannot start one until the chargeback closes."
  );
}

/** Each failure, and the event a later run that worked writes. */
const FINISHED_BY: Record<string, string> = {
  fulfillment_failed: "fulfillment_completed",
  revoke_failed: "revoke_completed",
};

/**
 * What the admin order page shows: what is wrong with this order's access now,
 * the warnings recorded against it, and the late payment email. The first is read
 * from the access itself, so it shows even when no event was written and goes
 * away once the access is right.
 */
export async function loadMembershipNotices(
  admin: Client,
  order: Pick<Order, "id" | "user_id" | "payment_status" | "dispute_status">,
  now: Date,
): Promise<MembershipNotice[]> {
  const [period, warnings, steps] = await Promise.all([
    loadOrderPeriod(admin, order.id),
    admin
      .from("membership_events")
      .select(COLUMNS)
      .eq("order_id", order.id)
      .in("kind", [
        "refund_after_upgrade",
        "credit_conflict",
        CREDIT_DISPUTED_KIND,
        INSIDE_SEASON,
        "monthly_overlaps_season",
        CREDIT_KEPT_KIND,
        REVIEW_USED_LATE_KIND,
        LATE_PAYMENT_EMAIL_KIND,
        CODE_NOT_ISSUED_KIND,
        CODE_WAITING_KIND,
      ])
      .order("created_at")
      .order("id")
      .limit(50),
    // A step that keeps failing is recorded every hour, so the newest are read.
    admin
      .from("membership_events")
      .select(COLUMNS)
      .eq("order_id", order.id)
      .in("kind", [...Object.keys(FINISHED_BY), ...Object.values(FINISHED_BY)])
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(50),
  ]);
  if (warnings.error) throw new Error(warnings.error.message);
  if (steps.error) throw new Error(steps.error.message);
  const all: MembershipNotice[] = warnings.data ?? [];
  // Told below while the order has no access. Once it has some, it is out of date.
  const insideSeason = all.some((n) => n.kind === INSIDE_SEASON);
  const creditDisputed = all.some((n) => n.kind === CREDIT_DISPUTED_KIND);
  // Told below only while the code is still missing and still owed.
  const codeMissing = all.some((n) => n.kind === CODE_NOT_ISSUED_KIND);
  const codeWaiting = all.some((n) => n.kind === CODE_WAITING_KIND);
  const recorded = all.filter(
    (n) =>
      n.kind !== INSIDE_SEASON &&
      n.kind !== CREDIT_DISPUTED_KIND &&
      n.kind !== CODE_NOT_ISSUED_KIND &&
      n.kind !== CODE_WAITING_KIND,
  );
  const failures = openFailures(steps.data ?? []);

  const notices: MembershipNotice[] = [];
  const state = (kind: string, title: string, note: string) =>
    notices.push({
      id: kind,
      kind,
      title,
      note,
      created_at: now.toISOString(),
      onMemberPage: true,
    });
  const paid = order.payment_status === "paid";
  // A deleted account takes its access with it, which is nothing to put right.
  const noAccess = paid && order.user_id !== null && period === null;
  if (noAccess && insideSeason) {
    state(
      "no_access",
      "Monthly was charged for time a season pass already covers",
      "The member's season pass already covers this time, so this order gave no extra access and none is missing. Turn the monthly renewal off on the member's page if it is still running, and refund this order if nothing was owed. If you have already done both, nothing more is needed.",
    );
  } else if (noAccess) {
    const conflict = recorded.some((n) => n.kind === "credit_conflict");
    const reason = failures.find((f) => f.kind === "fulfillment_failed" && f.note);
    state(
      "no_access",
      "This order is paid, but it gave no access",
      conflict
        ? "It was credited for time that something else had already ended, or for a payment that has since lost a chargeback, so trying again does not help. Grant the access by hand on the member's page, or refund the order. If you have already granted it, nothing more is needed."
        : creditDisputed
          ? "It used credit from an earlier payment that had an open chargeback. While that is open no access is given. If it closes without a loss, the hourly check gives the full access, starting then, even if you have given some by hand. So if the member needs access sooner, give only a short bridge on the member's page, or refund this order instead."
          : `The hourly check tries again. If this is still here after a few hours, grant the access by hand on the member's page, or refund the order. If you have already granted it, nothing more is needed.${reason ? ` What went wrong: ${reason.note}` : ""}`,
    );
  }
  if (
    order.payment_status === "refunded" &&
    period &&
    !period.revoked_at &&
    Date.parse(period.ends_at) > now.getTime()
  ) {
    state(
      "access_still_on",
      "This order was refunded, but its access is still on",
      "The hourly check tries again. If this is still here after a few hours, remove the access by hand on the member's page.",
    );
  }
  // No code is made under a dispute, and a lost one ends it for good. One that
  // only waited for a dispute that has closed is made within the hour.
  const disputed = order.dispute_status === "open";
  if (
    (codeMissing || (codeWaiting && disputed)) &&
    order.dispute_status !== "lost" &&
    paid &&
    order.user_id !== null &&
    period &&
    !period.revoked_at
  ) {
    const code = await admin
      .from("coupons")
      .select("id")
      .eq("source_order_id", order.id)
      .maybeSingle();
    if (code.error) throw new Error(code.error.message);
    if (!code.data) {
      state(
        "code_missing",
        "This order includes a team review code that was not made",
        disputed
          ? "No code is made while this payment has an open chargeback. If the chargeback closes without a loss, the hourly check makes the code. Do not create one by hand, or the member would have two."
          : "The review product is missing or switched off. Switch it back on, and the hourly check makes the code, however long ago the payment was. Do not create one by hand, or the member would have two.",
      );
    }
  }
  if (order.dispute_status === "open" && order.user_id) {
    state(
      "chargeback_renewal",
      "Card renewal while this chargeback is open",
      await chargebackRenewalNote(admin, order.user_id),
    );
  }
  if (order.dispute_status === "lost" && order.user_id) {
    if ((await readCardBlock(admin, order.user_id)).blocked) {
      state(
        "card_block",
        "Card payments are off for this member",
        "The member cannot buy a membership by card or turn a renewal back on. You can allow card payments again on the member's page.",
      );
    }
  }
  for (const failure of failures) {
    const wrong = failure.note ? ` What went wrong: ${failure.note}` : "";
    if (failure.kind === "revoke_failed") {
      notices.push({
        ...failure,
        onMemberPage: true,
        note: `The hourly check tries again. If this is still here after a few hours, check on the member's page that this order's access and review code are off, and that an earlier plan it replaced is back.${wrong}`,
      });
    } else if (paid && !noAccess) {
      notices.push({ ...failure, note: `The hourly check tries again.${wrong}` });
    }
  }
  return [...notices, ...recorded];
}

/** The latest of each failure, newest first, without the ones finished since. */
function openFailures(newestFirst: MembershipNotice[]): MembershipNotice[] {
  const open = new Map<string, MembershipNotice>();
  const finished = new Set<string>();
  for (const event of newestFirst) {
    const finishedBy = FINISHED_BY[event.kind];
    if (!finishedBy) finished.add(event.kind);
    else if (!finished.has(finishedBy) && !open.has(event.title)) open.set(event.title, event);
  }
  return [...open.values()];
}

/** Which of this account's review codes an upgrade swapped for a newer one. */
export async function loadReplacedCodes(admin: Client, userId: string): Promise<Set<string>> {
  const { data, error } = await admin
    .from("membership_events")
    .select("data")
    .eq("user_id", userId)
    .eq("kind", "codes_replaced")
    .order("created_at")
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  return new Set(
    (data ?? []).flatMap((row) => (row.data as { codes?: string[] } | null)?.codes ?? []),
  );
}
