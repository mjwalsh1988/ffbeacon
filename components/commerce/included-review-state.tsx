/**
 * The review code a membership order came with, and what has become of it.
 * Shared by the customer's order sheet and the admin order page. The caller has
 * already proved the order belongs to the reader; nothing is looked up here.
 */

import { formatEasternDate } from "@/lib/datetime";
import type { IncludedReview } from "@/lib/membership/types";
import type { PaymentStatus } from "@/lib/commerce/types";

export type OrderPerkCode = {
  code: string;
  productName: string;
  expiresAt: string | null;
  state: "available" | "used" | "expired" | "replaced";
  /** Set only by a caller that knows an upgrade swapped this code for a newer one. */
  replacedByNewer?: boolean;
  usedOnOrderNumber: string | null;
};

/** The code, null when none was issued, "unavailable" when the read failed. */
export type OrderPerk = OrderPerkCode | null | "unavailable";

const REVIEW_NAME: Record<IncludedReview, string> = {
  basic: "Basic Review",
  premium: "Premium Review",
};

function codeSentence(perk: OrderPerkCode): string {
  switch (perk.state) {
    case "available":
      return perk.expiresAt
        ? `Good for one ${perk.productName}. Use it by ${formatEasternDate(perk.expiresAt)}.`
        : `Good for one ${perk.productName}.`;
    case "used":
      return perk.usedOnOrderNumber ? `Used on order ${perk.usedOnOrderNumber}.` : "This code has been used.";
    case "expired":
      return perk.expiresAt ? `Expired on ${formatEasternDate(perk.expiresAt)}.` : "This code has expired.";
    case "replaced":
      // "replaced" covers every switched-off code, a refunded one included.
      return perk.replacedByNewer
        ? "This code was replaced by a newer one and no longer works."
        : "This code no longer works.";
  }
}

function missingSentence(included: IncludedReview, status: PaymentStatus): string {
  const name = REVIEW_NAME[included];
  if (status === "paid") return `This order includes one ${name}. The code has not been issued yet and arrives by email.`;
  if (status === "refunded" || status === "cancelled") return "No code was issued on this order.";
  return `This order includes one ${name}. The code arrives by email after the payment is confirmed.`;
}

export function IncludedReviewState({
  included,
  perk,
  paymentStatus,
}: {
  included: IncludedReview | null;
  perk: OrderPerk;
  paymentStatus: PaymentStatus;
}) {
  if (perk === "unavailable") {
    return (
      <p className="text-sm leading-relaxed text-ink-muted">
        The review code could not be loaded. Refresh the page to try again.
      </p>
    );
  }
  if (!perk) {
    return (
      <p className="text-sm leading-relaxed text-ink-muted">
        {included ? missingSentence(included, paymentStatus) : "This order does not include a review."}
      </p>
    );
  }
  return (
    <>
      <p className="break-all font-mono text-xl font-bold text-ink">{perk.code}</p>
      <p className="mt-1 text-sm leading-relaxed text-ink-muted">{codeSentence(perk)}</p>
    </>
  );
}
