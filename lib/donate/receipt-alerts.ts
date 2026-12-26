import type { SupabaseClient } from "@supabase/supabase-js";
import { sendEmail } from "@/lib/email/send";
import { buildStuckReceiptsAlert } from "@/lib/email/donation-emails";

/**
 * Donation receipts that never went out, and donations under dispute, so the
 * owner hears about them without reading the server log.
 *
 * The columns owner_alerted_at, disputed_at, dispute_status and
 * dispute_closed_at come from migration 0413, so the client is untyped until
 * lib/database.types.ts is regenerated.
 */

/** A receipt still unsent after this long is worth reporting. */
export const STUCK_AFTER_MS = 60 * 60 * 1000;

/** One alert lists no more than this; the next run takes the rest. */
const ALERT_BATCH = 50;

const UNSENT_STATUSES = ["pending", "sending", "failed", "deferred"];

function unsent(db: SupabaseClient, columns: string, head: boolean, now: Date) {
  return (
    db
      .from("donation_receipts")
      .select(columns, head ? { count: "exact", head: true } : undefined)
      .is("receipt_sent_at", null)
      .in("status", UNSENT_STATUSES)
      // A test-mode row is not a donation.
      .not("livemode", "is", false)
      .lt("created_at", new Date(now.getTime() - STUCK_AFTER_MS).toISOString())
  );
}

/**
 * Email the owner about stuck receipts not yet reported. A row is stamped only
 * after the email was accepted, so a failed alert is tried again next run.
 */
export async function alertStuckReceipts(
  admin: unknown,
  to: string,
  now: Date = new Date(),
): Promise<{ alerted: number }> {
  const db = admin as SupabaseClient;
  const { data, error } = await unsent(
    db,
    "id, stripe_session_id, amount_total_cents, status",
    false,
    now,
  )
    .is("owner_alerted_at", null)
    .order("created_at", { ascending: true })
    .limit(ALERT_BATCH);
  if (error) throw new Error(`The unsent receipts could not be read: ${error.message}`);
  const rows = (data ?? []) as unknown as Array<{
    id: string;
    stripe_session_id: string;
    amount_total_cents: number;
    status: string;
  }>;
  if (rows.length === 0) return { alerted: 0 };

  const email = buildStuckReceiptsAlert(
    rows.map((r) => ({
      reference: r.stripe_session_id,
      amountCents: r.amount_total_cents,
      status: r.status,
    })),
  );
  const sent = await sendEmail({ to, ...email });
  if (!sent.ok) {
    throw new Error(`The alert about ${rows.length} unsent donation receipts was not sent.`);
  }

  const { error: stampError } = await db
    .from("donation_receipts")
    .update({ owner_alerted_at: now.toISOString() })
    .in(
      "id",
      rows.map((r) => r.id),
    );
  if (stampError) throw new Error(`The alert was not recorded: ${stampError.message}`);
  return { alerted: rows.length };
}

/** Counts for the admin overview. Null means the read failed, never zero. */
export async function loadDonationHealth(
  admin: unknown,
  now: Date = new Date(),
): Promise<{ unsentReceipts: number | null; openDisputes: number | null }> {
  const db = admin as SupabaseClient;
  const [receipts, disputes] = await Promise.all([
    unsent(db, "id", true, now),
    db
      .from("donation_receipts")
      .select("id", { count: "exact", head: true })
      .not("dispute_status", "is", null)
      .not("livemode", "is", false)
      .is("dispute_closed_at", null),
  ]);
  return {
    unsentReceipts: receipts.error ? null : (receipts.count ?? null),
    openDisputes: disputes.error ? null : (disputes.count ?? null),
  };
}
