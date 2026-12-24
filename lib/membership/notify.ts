/**
 * Membership emails that belong to no order, and the notice the admin gets when
 * Stripe and this site disagree about a renewal.
 *
 * A member email is claimed before it is sent: its "email_sent" membership event
 * is written first with status "sending" and finished after. Two runs for one
 * occasion can both pass the first read, so each looks again after claiming and
 * the earliest claim sends. A failed attempt gives the occasion back.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import type { CommerceSettings } from "@/lib/commerce/default-settings";
import { adminEmailFor } from "@/lib/commerce/notify";
import { customerEmailFor } from "@/lib/commerce/orders";
import { buildBrandedEmail, emailParagraph, esc } from "@/lib/email/layout";
import { sendEmail } from "@/lib/email/send";
import type { BuiltEmail } from "@/lib/email/order-emails";

type Client = SupabaseClient<Database>;
type EmailStatus = "sending" | "sent" | "failed" | "skipped";

export interface MembershipEmailArgs {
  userId: string;
  subscriptionId: string;
  template: "payment_failed" | "membership_ended";
  /** The occasion, such as an invoice id. A sent or skipped one is never repeated. */
  key: string;
  email: BuiltEmail;
}

const title = (status: EmailStatus, subject: string) => `Email ${status}: ${subject}`.slice(0, 160);

const record = (args: MembershipEmailArgs, status: EmailStatus, error: string | null) => ({
  title: title(status, args.email.subject),
  data: { template: args.template, key: args.key, status, error } as Json,
});

/** The attempts for one occasion that did not fail, earliest first. */
async function standingAttempts(admin: Client, key: string): Promise<string[]> {
  const { data, error } = await admin
    .from("membership_events")
    .select("id, data")
    .eq("kind", "email_sent")
    .eq("data->>key", key)
    .order("created_at")
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((row) => (row.data as { status?: string } | null)?.status !== "failed")
    .map((row) => row.id);
}

async function finish(
  admin: Client,
  id: string,
  args: MembershipEmailArgs,
  status: EmailStatus,
  error: string | null,
): Promise<void> {
  const { error: writeError } = await admin
    .from("membership_events")
    .update(record(args, status, error))
    .eq("id", id);
  if (writeError) console.error("[membership] email record failed", id, writeError.message);
}

/** The id of the claim that may send, or null when another run has the occasion. */
async function claimEmail(admin: Client, args: MembershipEmailArgs): Promise<string | null> {
  if ((await standingAttempts(admin, args.key)).length > 0) return null;
  const { data, error } = await admin
    .from("membership_events")
    .insert({
      user_id: args.userId,
      kind: "email_sent",
      actor: "system",
      subscription_id: args.subscriptionId,
      ...record(args, "sending", null),
    })
    .select("id")
    .single();
  // A unique index on the key refuses the second claim outright.
  if (error?.code === "23505") return null;
  if (error || !data) throw new Error(error?.message ?? "The email was not claimed.");
  if ((await standingAttempts(admin, args.key))[0] === data.id) return data.id;
  await finish(admin, data.id, args, "failed", "Another run was already sending it");
  return null;
}

export async function sendMembershipEmail(
  admin: Client,
  args: MembershipEmailArgs,
): Promise<void> {
  const claim = await claimEmail(admin, args);
  if (!claim) return;

  const { subject, html, text } = args.email;
  let status: EmailStatus = "failed";
  let error: string | null = "No email address on the account";
  try {
    const to = await customerEmailFor(admin, args.userId);
    if (to) {
      const sent = await sendEmail({ to, subject, html, text });
      status = sent.ok ? "sent" : sent.skipped ? "skipped" : "failed";
      error = sent.ok ? null : sent.skipped ? "RESEND_API_KEY is not configured" : sent.error;
    }
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
  }
  await finish(admin, claim, args, status, error);
}

/** A renewal the admin has to look at in Stripe. Always sent; never throws. */
export async function notifyMembershipAdmin(
  settings: CommerceSettings | null,
  notice: { subject: string; lines: string[] },
): Promise<void> {
  const { html, text } = buildBrandedEmail({
    title: notice.subject,
    preheader: notice.lines[0],
    innerHtml: notice.lines.map((line) => emailParagraph(esc(line))).join(""),
    textBody: notice.lines.join("\n\n"),
  });
  const sent = await sendEmail({
    to: adminEmailFor(settings),
    subject: `[Beacon Plus] ${notice.subject}`,
    html,
    text,
  });
  if (!sent.ok && !sent.skipped) console.error("[membership] admin notice failed", sent.error);
}
