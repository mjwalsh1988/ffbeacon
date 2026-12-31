/**
 * Membership emails that belong to no order, and the notice the admin gets when
 * Stripe and this site disagree about a renewal.
 *
 * A member email is claimed before it is sent: its "email_sent" membership event
 * is written first with status "sending" and finished after. Two runs for one
 * occasion can both pass the first read, so each looks again after claiming and
 * the earliest claim sends. A failed attempt gives the occasion back, and so does a
 * claim whose run died before it finished. The hourly run tries the declined card
 * and membership ended emails again, and the ones that confirm a member's own change
 * (unsentMembershipEmails).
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

/** The emails that confirm a change the member made (change-emails.ts). */
export const CHANGE_TEMPLATES = [
  "renewal_canceled",
  "renewal_resumed",
  "plan_change",
  "plan_kept",
] as const;
export type ChangeTemplate = (typeof CHANGE_TEMPLATES)[number];

/** The ones the hourly run builds and sends again. */
type RetriedTemplate = "payment_failed" | "membership_ended" | ChangeTemplate;

export const isChangeTemplate = (template: string | undefined): template is ChangeTemplate =>
  (CHANGE_TEMPLATES as readonly (string | undefined)[]).includes(template);

export interface MembershipEmailArgs {
  userId: string;
  /** Null when the email is about a renewal that has not been set up yet. */
  subscriptionId: string | null;
  /** An admin_ email that fails is not sent again: the admin is told to write. */
  template: RetriedTemplate | "admin_renewal_on" | "admin_renewal_off" | "admin_plan_change";
  /** The occasion, such as an invoice id. A sent or skipped one is never repeated. */
  key: string;
  email: BuiltEmail;
}

const DAY_MS = 86_400_000;
const PAGE = 500;
/** No run lives this long, so whatever claimed the email is gone. */
const STALE_CLAIM_MS = 15 * 60 * 1000;
/** The hourly run leaves a claim alone for this long. */
const RETRY_CLAIM_AFTER_MS = 60 * 60 * 1000;
/** An email is tried again for this many days after its first attempt. */
const RETRY_DAYS = 3;

const title = (status: EmailStatus, subject: string) => `Email ${status}: ${subject}`.slice(0, 160);

const record = (args: MembershipEmailArgs, status: EmailStatus, error: string | null) => ({
  title: title(status, args.email.subject),
  data: { template: args.template, key: args.key, status, error } as Json,
});

interface Attempt {
  id: string;
  title: string;
  data: { status?: string } | null;
  created_at: string;
}

/** The attempts for one occasion that did not fail, earliest first. */
async function standingAttempts(admin: Client, key: string): Promise<Attempt[]> {
  const { data, error } = await admin
    .from("membership_events")
    .select("id, title, data, created_at")
    .eq("kind", "email_sent")
    .eq("data->>key", key)
    .order("created_at")
    .order("id")
    .limit(100);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Attempt[]).filter((row) => row.data?.status !== "failed");
}

/** Mark a claim whose run died as failed, which gives the occasion back. */
async function releaseClaim(admin: Client, claim: Attempt): Promise<void> {
  const { error } = await admin
    .from("membership_events")
    .update({
      title: claim.title.replace(/^Email sending:/, "Email failed:"),
      data: { ...claim.data, status: "failed", error: "The run sending it stopped" } as Json,
    })
    .eq("id", claim.id)
    .eq("data->>status", "sending");
  if (error) throw new Error(error.message);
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
  for (const attempt of await standingAttempts(admin, args.key)) {
    const stale = Date.now() - Date.parse(attempt.created_at) > STALE_CLAIM_MS;
    if (attempt.data?.status !== "sending" || !stale) return null;
    // It may have gone out just before the run died. Twice is better than never.
    await releaseClaim(admin, attempt);
  }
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
  if ((await standingAttempts(admin, args.key))[0]?.id === data.id) return data.id;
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

export interface UnsentEmail {
  key: string;
  template: RetriedTemplate;
  userId: string;
  /** Null only for a season pass renewal stopped with no other renewal running. */
  subscriptionId: string | null;
  /** ISO instant of the first attempt. */
  firstAt: string;
}

/** The emails whose every attempt so far failed or was cut off, oldest first. */
export async function unsentMembershipEmails(admin: Client, now: Date): Promise<UnsentEmail[]> {
  const ago = (ms: number) => now.getTime() - ms;
  const found = new Map<string, UnsentEmail & { settled: boolean }>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from("membership_events")
      .select("id, user_id, subscription_id, data, created_at")
      .eq("kind", "email_sent")
      .in("data->>template", ["payment_failed", "membership_ended", ...CHANGE_TEMPLATES])
      // Twice as far back, so a retry is not taken for the first attempt.
      .gte("created_at", new Date(ago(2 * RETRY_DAYS * DAY_MS)).toISOString())
      .order("created_at")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const { key, status, template } = (row.data ?? {}) as Record<string, string | undefined>;
      if (!key) continue;
      if (isChangeTemplate(template)) {
        // One written before each change had its own key cannot be told from the next.
        if (!row.user_id || !key.startsWith(`${template}:`)) continue;
      } else if (!row.subscription_id) continue;
      const at = Date.parse(row.created_at);
      const email = found.get(key) ?? {
        key,
        template: template as UnsentEmail["template"],
        userId: row.user_id as string,
        subscriptionId: row.subscription_id,
        firstAt: row.created_at,
        settled: false,
      };
      const cutOff = status === "sending" && at < ago(RETRY_CLAIM_AFTER_MS);
      if (status !== "failed" && !cutOff) email.settled = true;
      found.set(key, email);
    }
    if ((data?.length ?? 0) < PAGE) break;
  }
  return [...found.values()]
    .filter((email) => !email.settled && Date.parse(email.firstAt) > ago(RETRY_DAYS * DAY_MS))
    .map(({ settled: _settled, ...email }) => email);
}

/** A renewal the admin has to look at in Stripe. Never throws. True when it was sent. */
export async function notifyMembershipAdmin(
  settings: CommerceSettings | null,
  notice: { subject: string; lines: string[] },
): Promise<boolean> {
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
  return sent.ok;
}
