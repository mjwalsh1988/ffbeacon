import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/email/send";
import { buildDonationDisputeAlert } from "@/lib/email/donation-emails";
import { retrievePaymentIntent } from "@/lib/stripe/client";

/**
 * A refund or a chargeback on a donation. Both arrive at the orders webhook,
 * which hands them here when no order matches the payment.
 *
 * Each function returns null when the payment is not a donation, and throws on
 * any failed read or write so the webhook answers 500 and Stripe sends it again.
 * Every write is safe to repeat.
 *
 * A donation can have no row yet (its own webhook is late or broken), so the tag
 * createDonationCheckout puts on the payment decides: a refund is retried until
 * the row exists, and a new dispute is emailed without one.
 *
 * The columns written here come from migration 0413, so the client is untyped
 * until lib/database.types.ts is regenerated.
 */

export type DonationMoneyResult = { handled: boolean; reason: string };

const DONATION_TAG = "ffbeacon_donation";

type Found = {
  id: string;
  stripe_session_id: string;
  dispute_id: string | null;
  dispute_closed_at: string | null;
};

async function findDonation(
  db: SupabaseClient,
  paymentIntentId: string,
  columns: string,
): Promise<Found | null> {
  const { data, error } = await db
    .from("donation_receipts")
    .select(columns)
    .eq("stripe_payment_intent_id", paymentIntentId)
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`The donation lookup failed: ${error.message}`);
  return (data as unknown as Found | null) ?? null;
}

export async function recordDonationRefund(
  admin: unknown,
  params: {
    paymentIntentId: string;
    refundedCents: number;
    atIso: string;
    /** The product tag on the charge, copied there from the payment intent. */
    product: string | null;
  },
): Promise<DonationMoneyResult | null> {
  const db = admin as SupabaseClient;
  const found = await findDonation(db, params.paymentIntentId, "id");
  if (!found) {
    if (params.product === DONATION_TAG) {
      throw new Error("A donation was refunded before it was recorded.");
    }
    return null;
  }

  // The charge carries the running total, so an older event arriving late never
  // lowers it.
  const { error } = await db
    .from("donation_receipts")
    .update({
      refunded_cents: params.refundedCents,
      refunded_at: params.atIso,
      updated_at: new Date().toISOString(),
    })
    .eq("id", found.id)
    .lt("refunded_cents", params.refundedCents);
  if (error) throw new Error(`The donation refund was not recorded: ${error.message}`);
  return { handled: true, reason: "donation-refunded" };
}

type DisputeParams = {
  eventType: string;
  paymentIntentId: string;
  disputeId: string | null;
  status: string | null;
  amountCents: number;
  /** Unix seconds: Stripe's deadline for evidence. */
  dueBy: number | null;
  atIso: string;
  livemode: boolean | null;
  to: string;
  dashboardUrl: string;
};

/** Email the owner. Throws only when nothing was sent and a retry could help. */
async function alertOwner(params: DisputeParams, reference: string): Promise<void> {
  // A test-mode dispute has nothing to answer.
  if (params.livemode === false) return;
  const email = buildDonationDisputeAlert({
    reference,
    amountCents: params.amountCents,
    dueByIso: params.dueBy ? new Date(params.dueBy * 1000).toISOString() : null,
    dashboardUrl: params.dashboardUrl,
  });
  const sent = await sendEmail({ to: params.to, ...email });
  if (!sent.ok) {
    // With no email provider a retry cannot help.
    if (!sent.skipped) throw new Error("The dispute alert was not sent.");
    console.error("[donate] a donation is disputed and no alert could be sent", reference);
  }
}

/**
 * The row holds the newest dispute only. Its id is what tells a second dispute
 * from a late copy of an event about the first.
 */
export async function recordDonationDispute(
  admin: unknown,
  params: DisputeParams,
): Promise<DonationMoneyResult | null> {
  const db = admin as SupabaseClient;
  const opened = params.eventType === "charge.dispute.created";
  const closed = params.eventType === "charge.dispute.closed";

  const found = await findDonation(
    db,
    params.paymentIntentId,
    "id, stripe_session_id, dispute_id, dispute_closed_at",
  );
  if (!found) {
    const intent = await retrievePaymentIntent(params.paymentIntentId);
    if (!intent.ok) throw new Error("The disputed payment could not be read from Stripe.");
    if (intent.data.metadata?.product !== DONATION_TAG) return null;
    // Nothing below may throw once the email is out, or each retry sends it again.
    if (opened) await alertOwner(params, params.paymentIntentId);
    return { handled: true, reason: "donation-dispute-no-row" };
  }

  const known = found.dispute_id ?? null;
  const same = known === params.disputeId;
  // Another dispute's later events say nothing about the one the row holds.
  if (!opened && known !== null && !same) {
    return { handled: false, reason: "donation-dispute-not-current" };
  }
  const settled = same && found.dispute_closed_at != null;
  // A late copy of an earlier event must not reopen a closed dispute.
  if (!opened && !closed && settled) {
    return { handled: false, reason: "donation-dispute-closed" };
  }

  const patch = {
    dispute_id: params.disputeId,
    ...(opened && settled ? {} : { dispute_status: params.status ?? "unknown" }),
    ...(opened ? { disputed_at: params.atIso } : {}),
    ...(closed ? { dispute_closed_at: params.atIso } : {}),
    // A new dispute starts open, whatever happened to the one before it.
    ...(opened && !same ? { dispute_closed_at: null } : {}),
    updated_at: new Date().toISOString(),
  };
  let write = db.from("donation_receipts").update(patch).eq("id", found.id);
  write = known === null ? write.is("dispute_id", null) : write.eq("dispute_id", known);
  // A dispute that closed since the read stays closed, and the retry sees it.
  if (!closed && !settled && (same || known === null)) {
    write = write.is("dispute_closed_at", null);
  }
  const { data, error } = await write.select("id");
  if (error) throw new Error(`The donation dispute was not recorded: ${error.message}`);
  if (!data || data.length === 0) {
    throw new Error("The donation changed while its dispute was being recorded.");
  }

  if (opened && !settled) await alertOwner(params, found.stripe_session_id);
  return { handled: true, reason: "donation-dispute" };
}
