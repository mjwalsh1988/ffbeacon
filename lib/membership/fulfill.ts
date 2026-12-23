/**
 * Everything a paid membership order gets: the period, the included review code
 * and the renewal. Each step is its own: one failing is logged and the others
 * still run, and all three are safe to run again.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { readOrder } from "@/lib/commerce/orders";
import { isMembershipContext } from "@/lib/commerce/types";
import { insertMembershipEvent } from "./events";
import { grantPeriodForOrder } from "./grants";
import { issuePerkCodeForOrder, type IssuedPerkCode } from "./perk-codes";
import { startRenewalForOrder, type RenewalStart } from "./renewal-start";
import { loadMembershipSettings } from "./settings";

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
  const step = async (name: FulfillmentStep, work: () => Promise<void>) => {
    try {
      await work();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[membership] ${name} failed`, orderId, message);
      result.failed.push(name);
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
  await step("code", async () => {
    result.perkCode = await issuePerkCodeForOrder(admin, order, await loadMembershipSettings(admin));
  });
  await step("renewal", async () => {
    result.renewal = await startRenewalForOrder(admin, order);
  });
  return result;
}
