"use client";

/**
 * What the admin needs to know about one membership order: a payment that gave no
 * access, a refund that did not end it, warnings recorded against it, and a season payment applied to a later season (it landed late, or
 * the season was already held), with the one button that tells the customer. The email goes only when that button is pressed.
 */

import type { Route } from "next";
import Link from "next/link";
import { sendLatePaymentEmailAction } from "@/app/admin/orders/actions";
import type { MembershipNotice } from "@/app/admin/orders/membership-order-reads";
import { lastCoveredInstant } from "@/lib/commerce/describe";
import { formatEastern, formatEasternDate } from "@/lib/datetime";
import { ActionStatus, ADMIN_PRIMARY, useOrderAction } from "./order-action";

export interface LatePayment {
  fromSeasonYear: number;
  toSeasonYear: number;
  /** The account already had the season it paid for. */
  alreadyHeld: boolean;
  startsAt: string;
  /** Exclusive, as stored. */
  endsAt: string;
}

function LatePaymentNotice({
  orderId,
  late,
  sentAt,
}: {
  orderId: string;
  late: LatePayment;
  sentAt: string | null;
}) {
  const { run, pending, status, failed } = useOrderAction();
  const why = late.alreadyHeld
    ? `This account already had the ${late.fromSeasonYear} season when this was paid.`
    : `Paid after the ${late.fromSeasonYear} season ended.`;
  return (
    <div className="space-y-2 border-l-4 border-line pl-3">
      <p className="text-sm font-semibold leading-relaxed text-ink">
        {`${why} Access covers the ${late.toSeasonYear} season, ${formatEasternDate(late.startsAt)} through ${formatEasternDate(lastCoveredInstant(late.endsAt))}.`}
      </p>
      {sentAt ? (
        <p className="text-sm text-ink-muted">Email about the later season sent {formatEastern(sentAt)}.</p>
      ) : (
        <button
            type="button"
            disabled={pending}
            onClick={() => run(() => sendLatePaymentEmailAction(orderId))}
            className={ADMIN_PRIMARY}
          >
            Email the customer about the later season
          </button>
      )}
      <ActionStatus status={status} failed={failed} />
    </div>
  );
}

export function MembershipOrderNotices({
  orderId,
  userId,
  notices,
  late,
}: {
  orderId: string;
  /** Null for a deleted account, which has no member page. */
  userId: string | null;
  /** Null when they could not be read, so nothing is offered to send. */
  notices: MembershipNotice[] | null;
  late: LatePayment | null;
}) {
  if (notices === null) {
    return (
      <p className="mb-3 text-sm font-semibold text-signal-danger">
        Membership warnings could not be loaded. Refresh the page to try again.
      </p>
    );
  }
  const sent = notices.find((n) => n.kind === "late_payment_email");
  const warnings = notices.filter((n) => n.kind !== "late_payment_email");
  if (!late && warnings.length === 0) return null;
  return (
    <div className="mb-4 space-y-3">
      {warnings.map((warning) => (
        <div key={warning.id} className="border-l-4 border-line pl-3 text-sm leading-relaxed">
          <p className="font-semibold text-signal-danger">{warning.title}</p>
          {warning.note && <p className="break-words text-ink">{warning.note}</p>}
          {warning.onMemberPage && userId && (
            <Link
              href={`/admin/membership/${userId}` as Route}
              className="ss-link inline-flex min-h-11 items-center"
            >
              Open the member&apos;s page
            </Link>
          )}
        </div>
      ))}
      {late && <LatePaymentNotice orderId={orderId} late={late} sentAt={sent?.created_at ?? null} />}
    </div>
  );
}
