import type { SupabaseClient } from "@supabase/supabase-js";
import type { Json } from "@/lib/database.types";
import { sendDonationFailedNotice } from "@/lib/email/donation-emails";

/**
 * Tell a donor once that a payment which settles later did not go through.
 *
 * The ledger row is 'skipped', so no receipt, replay or stuck-receipt alert ever
 * picks it up. `last_error` holds where the notice stands, and moving it from
 * pending to sending is the claim that lets one delivery send.
 */

export const NOTICE_PENDING = "payment_failed_notice_pending";
export const NOTICE_SENDING = "payment_failed_notice_sending";
export const NOTICE_SENT = "payment_failed_notice_sent";

/** A claim older than this was left by a delivery that died, and can be retaken. */
const STALE_MS = 5 * 60 * 1000;

export type FailedDonation = {
  sessionId: string;
  paymentIntentId: string | null;
  amountCents: number;
  currency: string;
  livemode: boolean | null;
  surface: string | null;
  email: string | null;
  metadata: Json;
};

/** `status` is the answer to give Stripe: 500 asks for the event again. */
export async function notifyFailedDonation(
  admin: unknown,
  donation: FailedDonation,
): Promise<{ status: 200 | 500; reason: string }> {
  const db = admin as SupabaseClient;
  const { sessionId, email } = donation;
  const table = () => db.from("donation_receipts");

  const { error: insertError } = await table().upsert(
    {
      stripe_session_id: sessionId,
      stripe_payment_intent_id: donation.paymentIntentId,
      amount_total_cents: donation.amountCents,
      currency: donation.currency,
      livemode: donation.livemode,
      surface: donation.surface,
      status: "skipped",
      last_error: email ? NOTICE_PENDING : "payment failed, no email address on the session",
      metadata: donation.metadata,
    },
    { onConflict: "stripe_session_id", ignoreDuplicates: true },
  );
  if (insertError) {
    console.error("[donate] could not record the failed payment", insertError.message);
    return { status: 500, reason: "not-recorded" };
  }
  if (!email) {
    console.warn("[donate] session", sessionId, "failed and had no email address");
    return { status: 200, reason: "no-email" };
  }

  const staleBefore = new Date(Date.now() - STALE_MS).toISOString();
  const { data: claimed, error: claimError } = await table()
    .update({ last_error: NOTICE_SENDING, updated_at: new Date().toISOString() })
    .eq("stripe_session_id", sessionId)
    .eq("status", "skipped")
    .or(
      `last_error.eq.${NOTICE_PENDING},and(last_error.eq.${NOTICE_SENDING},updated_at.lt."${staleBefore}")`,
    )
    .select("id");
  if (claimError) {
    console.error("[donate] failed payment claim failed", claimError.message);
    return { status: 500, reason: "claim-failed" };
  }
  if (!claimed || claimed.length === 0) {
    const { data: row, error: readError } = await table()
      .select("last_error")
      .eq("stripe_session_id", sessionId)
      .maybeSingle();
    if (readError || row?.last_error === NOTICE_SENDING) {
      return { status: 500, reason: "in-flight" };
    }
    return { status: 200, reason: "already-handled" };
  }

  const result = await sendDonationFailedNotice({
    to: email,
    amountCents: donation.amountCents,
    currency: donation.currency,
    reference: sessionId,
  });

  const mark = () =>
    table()
      .update({
        last_error: result.ok ? NOTICE_SENT : NOTICE_PENDING,
        updated_at: new Date().toISOString(),
      })
      .eq("stripe_session_id", sessionId);
  let { error: markError } = await mark();
  if (markError) ({ error: markError } = await mark());
  if (markError) {
    console.error("[donate] could not record the failed payment notice", markError.message);
  }

  if (result.ok) return { status: 200, reason: "failure-notice-sent" };
  // Email is not configured. No script or alert picks up a 'skipped' row, so
  // Stripe's retries (up to three days) are what send this once the key is back.
  if (result.skipped) {
    console.error("[donate] email is not configured; failed payment notice waits for session", sessionId);
    return { status: 500, reason: "email-disabled" };
  }
  console.error("[donate] failed payment notice not sent for session", sessionId);
  return { status: 500, reason: "send-failed" };
}
