/**
 * A history entry in plain words. Most events are stored with a title that reads
 * well. These three are written by the renewal code for its own use, in terms such
 * as "past_due", so the admin's page words them here.
 */

import { PLAN_LABELS } from "@/lib/membership/admin";
import type { PeriodPlan } from "@/lib/membership/types";

interface StoredEvent {
  kind: string;
  title: string;
  note: string | null;
  data: unknown;
}

const STATUS_WORDS: Record<string, string> = {
  pending: "waiting for its first payment",
  active: "active",
  past_due: "payment declined",
  canceled: "canceled",
};

export function eventWords(event: StoredEvent): { title: string; note: string | null } {
  const { kind, title, note } = event;
  const data = (event.data ?? {}) as { from?: string; to?: string };
  const from = data.from ?? "";
  const to = data.to ?? "";

  if (kind === "plan_change_asked") {
    const [old, next] = [from, to].map((plan) => PLAN_LABELS[plan as PeriodPlan]);
    return {
      title: old && next ? `Plan change requested: ${old} to ${next}` : "Plan change requested",
      // Written before Stripe is asked, so it never says the change went through.
      note: note ?? "This records the request only. Card renewal on this page shows the plan as it is now.",
    };
  }
  if (kind === "revoke_completed") {
    return {
      title: "Refund finished: the membership from the refunded order is fully removed",
      note: note ?? "An earlier try had failed partway. Nothing more is needed.",
    };
  }
  if (kind === "renewal_corrected") {
    const [before, after] = [STATUS_WORDS[from], STATUS_WORDS[to]];
    return {
      title:
        before && after
          ? `Renewal status corrected from "${before}" to "${after}"`
          : "Renewal status corrected",
      note: "The hourly check found the change at Stripe, but no notice of it had arrived. Check that the Stripe webhook is delivering renewal events.",
    };
  }
  return { title, note };
}
