/**
 * The short Beacon Plus block on the Orders page. A plain async function, not a
 * component, so a failed read only leaves the block out.
 */

import type { Route } from "next";
import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Panel } from "@/components/dashboard-panel";
import { formatMoney } from "@/lib/commerce/constants";
import type { Database } from "@/lib/database.types";
import { formatEasternLongDate as day } from "@/lib/datetime";
import { lastCoveredDay } from "@/lib/email/membership-change-emails";
import { MONTHLY_RENEWAL_HELD, RENEWAL_HELD } from "@/lib/membership/open-chargebacks";
import { loadPeriods } from "@/lib/membership/store";
import { loadWaitingRenewal } from "@/lib/membership/waiting-renewal";
import { readMemberSubscription, readRenewing } from "./member-data";
import {
  accessAhead,
  coveredThrough,
  isLiveRenewal,
  keptUntil,
  seasonRenewalWords,
  takeoverStart,
} from "./member-state";

export async function memberOrdersSummary(session: SupabaseClient<Database>) {
  let line: string;
  try {
    const {
      data: { user },
    } = await session.auth.getUser();
    if (!user) return null;
    const [periods, sub, waiting] = await Promise.all([
      loadPeriods(session, user.id),
      readMemberSubscription(session, user.id),
      loadWaitingRenewal(session, user.id),
    ]);
    const now = new Date();
    const through = coveredThrough(periods, now);
    const stopsAt = keptUntil(sub, now);
    if (isLiveRenewal(sub) && sub.status === "past_due") {
      line = "Your payment was declined on your last Beacon Plus renewal.";
    } else if (await readRenewing(session, user.id, periods, sub, now)) {
      line = "Your membership renewal is being processed.";
    } else if (isLiveRenewal(sub) && sub.held && sub.cancelAtPeriodEnd && through) {
      const held = waiting
        ? `${MONTHLY_RENEWAL_HELD} Your season pass ${seasonRenewalWords(waiting)}.`
        : RENEWAL_HELD;
      line = `Your access runs through ${lastCoveredDay(through.toISOString())}. ${held}`;
    } else if (stopsAt) {
      // Its last charge is a part month, or already made, so no amount is named.
      const pass = takeoverStart(periods, stopsAt);
      line = `Monthly stops ${day(stopsAt)}${pass ? ", then your season pass takes over" : ""}.`;
    } else if (
      isLiveRenewal(sub) &&
      !sub.cancelAtPeriodEnd &&
      sub.currentPeriodEnd &&
      Date.parse(sub.currentPeriodEnd) > now.getTime()
    ) {
      line = `Your membership renews ${day(sub.currentPeriodEnd)} for ${formatMoney(sub.renewalAmountCents)}.`;
    } else if (waiting) {
      const runs = through ? `Your access runs through ${lastCoveredDay(through.toISOString())}.${accessAhead(periods, now)} ` : "";
      line = `${runs}Your season pass ${seasonRenewalWords(waiting)}.`;
    } else if (through) {
      line = `Your access runs through ${lastCoveredDay(through.toISOString())}. It does not renew.${accessAhead(periods, now)}`;
    } else {
      return null;
    }
  } catch (err) {
    console.error("[membership] orders summary failed", err instanceof Error ? err.message : err);
    return null;
  }
  return (
    <Panel title="Beacon Plus">
      <p className="text-base text-ink">{line}</p>
      <Link href={"/my-beacon/membership" as Route} className="ss-btn ss-btn-outline ss-btn-sm mt-3">
        Manage your membership
      </Link>
    </Panel>
  );
}
