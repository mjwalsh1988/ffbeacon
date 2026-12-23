/**
 * Membership emails that belong to no order. Every attempt is recorded as an
 * "email_sent" membership event, keyed so one occasion is emailed once.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { customerEmailFor } from "@/lib/commerce/orders";
import { sendEmail } from "@/lib/email/send";
import type { BuiltEmail } from "@/lib/email/order-emails";
import { insertMembershipEvent } from "./events";

type Client = SupabaseClient<Database>;

export async function sendMembershipEmail(
  admin: Client,
  args: {
    userId: string;
    subscriptionId: string;
    template: "payment_failed" | "membership_ended";
    /** The occasion, such as an invoice id. A sent or skipped one is never repeated. */
    key: string;
    email: BuiltEmail;
  },
): Promise<void> {
  const earlier = await admin
    .from("membership_events")
    .select("data")
    .eq("kind", "email_sent")
    .eq("data->>key", args.key);
  if (earlier.error) throw new Error(earlier.error.message);
  const done = (earlier.data ?? []).some(
    (row) => (row.data as { status?: string } | null)?.status !== "failed",
  );
  if (done) return;

  const { subject, html, text } = args.email;
  const to = await customerEmailFor(admin, args.userId);
  let status: "sent" | "failed" | "skipped" = "failed";
  let error: string | null = "No email address on the account";
  if (to) {
    const sent = await sendEmail({ to, subject, html, text });
    status = sent.ok ? "sent" : sent.skipped ? "skipped" : "failed";
    error = sent.ok
      ? null
      : sent.skipped
        ? "RESEND_API_KEY is not configured"
        : sent.error;
  }
  await insertMembershipEvent(admin, {
    userId: args.userId,
    kind: "email_sent",
    subscriptionId: args.subscriptionId,
    title: `Email ${status}: ${subject}`,
    data: { template: args.template, key: args.key, status, error },
  });
}
