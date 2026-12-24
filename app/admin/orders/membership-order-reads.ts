/**
 * Service-role reads the admin order page and its actions share for a membership
 * order. Callers have already passed requireAdmin. Every read throws on failure,
 * so a failed read is never mistaken for "nothing there".
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Order } from "@/lib/commerce/types";
import type { Database } from "@/lib/database.types";
import { CREDIT_KEPT_KIND } from "@/lib/membership/grants";
import type { MembershipContext } from "@/lib/membership/types";

type Client = SupabaseClient<Database>;

export const LATE_PAYMENT_EMAIL_KIND = "late_payment_email";

export interface CreditAlreadyGiven {
  /** Null when the upgrade order could not be found. */
  creditCents: number | null;
  upgradeOrderNumber: string | null;
}

/** The access this order gave, or null when it gave none. */
export async function loadOrderPeriod(
  admin: Client,
  orderId: string,
): Promise<{ ends_at: string; revoked_at: string | null } | null> {
  const { data, error } = await admin
    .from("membership_periods")
    .select("ends_at, revoked_at")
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
  order: Pick<Order, "id" | "user_id" | "payment_status">,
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
        CREDIT_KEPT_KIND,
        LATE_PAYMENT_EMAIL_KIND,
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
  const recorded: MembershipNotice[] = warnings.data ?? [];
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
  if (noAccess) {
    const conflict = recorded.some((n) => n.kind === "credit_conflict");
    const reason = failures.find((f) => f.kind === "fulfillment_failed" && f.note);
    state(
      "no_access",
      "This order is paid, but it gave no access",
      conflict
        ? "It was credited for time that something else had already ended, so trying again does not help while that time is gone. Grant the access by hand on the member's page, or refund the order. If you have already granted it, nothing more is needed."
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
