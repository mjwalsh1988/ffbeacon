/**
 * Everything a paid membership order gets: the period, the included review code
 * and the renewal. Each step is its own: one failing is logged and the code still
 * goes out, and all three are safe to run again. The renewal waits for the grant,
 * which can move the renewal date. A credit conflict, or a monthly charge
 * for time a season pass covers, stops everything, because the admin has to settle
 * the payment first; the monthly charge has its own event in place of a failure.
 * So does an order refunded meanwhile, which is not a failure.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { readOrder } from "@/lib/commerce/orders";
import { isMembershipContext } from "@/lib/commerce/types";
import { insertMembershipEvent } from "./events";
import {
  CreditConflictError,
  CreditDisputedError,
  grantPeriodForOrder,
  OrderNotPaidError,
  SeasonHeldError,
} from "./grants";
import { issuePerkCodeForOrder, type IssuedPerkCode } from "./perk-codes";
import { startRenewalForOrder, type RenewalStart } from "./renewal-start";
import { loadMembershipSettingsStrict } from "./settings";

type Client = SupabaseClient<Database>;

export type FulfillmentStep = "grant" | "code" | "renewal";

export interface MembershipFulfillment {
  periodId: string | null;
  perkCode: IssuedPerkCode | null;
  renewal: RenewalStart | null;
  failed: FulfillmentStep[];
}

/** Null when the order is not a paid membership order. */
export async function fulfillMembershipOrder(
  admin: Client,
  orderId: string,
): Promise<MembershipFulfillment | null> {
  const order = await readOrder(admin, orderId);
  if (!order || order.payment_status !== "paid" || !isMembershipContext(order.context)) return null;

  const result: MembershipFulfillment = {
    periodId: null,
    perkCode: null,
    renewal: null,
    failed: [],
  };
  let conflict = false;
  let notPaid = false;
  const step = async (name: FulfillmentStep, work: () => Promise<void>) => {
    try {
      await work();
    } catch (err) {
      if (err instanceof OrderNotPaidError) {
        notPaid = true;
        return;
      }
      if (err instanceof CreditConflictError || err instanceof SeasonHeldError) conflict = true;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[membership] ${name} failed`, orderId, message);
      result.failed.push(name);
      // Each has its own event, written once. The hourly run reads the open
      // chargeback's one, and a monthly charge has no failed step to try again.
      if (err instanceof SeasonHeldError || err instanceof CreditDisputedError) return;
      await insertMembershipEvent(admin, {
        userId: order.user_id,
        kind: "fulfillment_failed",
        orderId,
        title: `The ${name} step failed`,
        note: message,
      });
    }
  };

  await step("grant", async () => {
    result.periodId = (await grantPeriodForOrder(admin, order)).id;
  });
  if (notPaid) return null;
  if (conflict) return result;

  // The grant wrote the window and the renewal date it really gave.
  const granted = result.periodId ? await readOrder(admin, orderId) : null;
  await step("code", async () => {
    const settings = await loadMembershipSettingsStrict(admin);
    result.perkCode = await issuePerkCodeForOrder(admin, granted ?? order, settings);
    if (result.perkCode?.swapError) {
      throw new Error(`The replaced review codes are still on: ${result.perkCode.swapError}`);
    }
  });
  await step("renewal", async () => {
    if (!granted) throw new Error("The renewal waits for the granted period.");
    result.renewal = await startRenewalForOrder(admin, granted);
  });
  return result;
}
