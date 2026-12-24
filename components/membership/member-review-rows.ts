/**
 * The included review rows (docs/beacon-plus-design.md 6.8). Pure: the codes,
 * the orders and the periods are read by the caller.
 */

import { formatEasternLongDate as day } from "@/lib/datetime";
import { effectiveEnd } from "@/lib/membership/periods";
import type { PerkCodeListItem } from "@/lib/membership/perk-codes";
import type { MembershipPeriod } from "@/lib/membership/types";
import type { PeriodOrder } from "./member-data";
import type { ReviewRow } from "./member-reviews-panel";

export function memberReviewRows({
  codes,
  periods,
  orders,
  used,
  now,
}: {
  codes: PerkCodeListItem[];
  periods: MembershipPeriod[];
  orders: Record<string, PeriodOrder>;
  /** By order number. */
  used: Record<string, { id: string; createdAt: string }>;
  now: Date;
}): { rows: ReviewRow[]; note: string | null } {
  const rows: ReviewRow[] = [];
  const running = periods.filter((p) => !p.revokedAt && effectiveEnd(p) > now);

  for (const period of running) {
    const order = period.orderId ? orders[period.orderId] : undefined;
    if (!order?.includedReview) continue;
    if (codes.some((c) => c.sourceOrderId === period.orderId)) continue;
    rows.push({
      key: `pending-${period.id}`,
      name: order.includedReview === "premium" ? "Premium Review" : "Basic Review",
      chip: { word: "On its way", tone: "muted" },
      sentence: "Your code will be here and in your email within the hour.",
      code: null,
      ready: false,
      orderId: null,
    });
  }

  for (const code of codes) {
    const row = {
      key: code.couponId,
      name: code.productName,
      code: code.code,
      ready: false,
      orderId: null as string | null,
    };
    const expiry = code.expiresAt ? day(code.expiresAt) : null;
    if (code.state === "available") {
      rows.push({
        ...row,
        ready: true,
        chip: { word: "Ready to use", tone: "positive" },
        sentence: expiry ? `Works on one team through ${expiry}.` : "Works on one team.",
      });
    } else if (code.state === "used") {
      const order = code.usedOnOrderNumber ? used[code.usedOnOrderNumber] : undefined;
      rows.push({
        ...row,
        orderId: order?.id ?? null,
        chip: { word: "Used", tone: "muted" },
        sentence: order ? `Used on ${day(order.createdAt)}.` : "This code has been used.",
      });
    } else if (code.state === "expired") {
      rows.push({
        ...row,
        chip: { word: "Expired", tone: "muted" },
        sentence: expiry ? `Expired ${expiry}.` : "This code has expired.",
      });
    } else {
      // "replaced" covers every switched-off code, a refunded one included.
      const upgraded = periods.some(
        (p) => p.orderId === code.sourceOrderId && p.revokedReason === "upgrade",
      );
      rows.push({
        ...row,
        chip: { word: "Replaced", tone: "muted" },
        sentence: upgraded
          ? "Replaced by a Premium Review when you moved to yearly."
          : "This code no longer works.",
      });
    }
  }

  const reduced = running.find((period) => {
    const order = period.orderId ? orders[period.orderId] : undefined;
    return (
      period.plan === "season" &&
      order !== undefined &&
      !order.includedReview &&
      order.reductionCents > 0 &&
      !order.freeByCoupon
    );
  });
  const note =
    reduced?.seasonYear != null
      ? "Your season pass was bought at a reduced price, so it did not include a review. A season pass at full price does."
      : null;
  return { rows, note };
}
