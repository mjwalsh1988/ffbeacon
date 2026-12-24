/**
 * Whether the credit a waiting PayPal or Venmo upgrade was priced with still
 * stands. Asked before the admin records the money, so an order that could give no
 * access is never marked paid (grants.ts has the same checks for a payment that
 * arrives by itself).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isMembershipContext, type Order } from "@/lib/commerce/types";
import { loadCreditedPeriods, loadDisputedCredit, loadPeriods } from "./store";

type Client = SupabaseClient<Database>;

export interface CreditCheck {
  /** The numbers of the credited orders with an open chargeback. */
  open: string[];
  /** The same for a lost one, whose money was still in the price. */
  lost: string[];
  /** The credited time was already ended, or credited to another order. */
  ended: boolean;
}

/** Throws on a failed read. */
export async function checkOrderCredit(
  admin: Client,
  order: Pick<Order, "id" | "user_id" | "context">,
): Promise<CreditCheck> {
  const { context, user_id: userId } = order;
  const fine: CreditCheck = { open: [], lost: [], ended: false };
  if (!userId || !isMembershipContext(context) || context.replacesPeriodIds.length === 0) {
    return fine;
  }
  const periods = await loadPeriods(admin, userId);
  const elsewhere = await loadCreditedPeriods(admin, periods);
  const ended = periods.some(
    (p) =>
      context.replacesPeriodIds.includes(p.id) &&
      (p.revokedAt !== null || (elsewhere.get(p.id) ?? order.id) !== order.id),
  );
  if (!(context.creditCents > 0)) return { ...fine, ended };
  const { open, lost } = await loadDisputedCredit(admin, periods, context);
  if (open.length + lost.length === 0) return { ...fine, ended };
  const { data, error } = await admin
    .from("orders")
    .select("id, order_number")
    .in("id", [...open, ...lost]);
  if (error) throw new Error(error.message);
  const numbers = (ids: string[]) =>
    (data ?? []).filter((o) => ids.includes(o.id)).map((o) => o.order_number);
  return { open: numbers(open), lost: numbers(lost), ended };
}
