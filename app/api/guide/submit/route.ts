import { NextResponse, after } from "next/server";
import { claimRateLimitSlot } from "@/lib/rate-limit-claim";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { hashClientIp, hashPrivateValue } from "@/lib/rate-limit-actor";
import { validateSubmissionInput } from "@/lib/guide/validate";
import { sendEmail } from "@/lib/email/send";
import { EMAIL_SITE_URL } from "@/lib/email/layout";
import {
  buildAdminNotificationEmail,
  buildAskerConfirmationEmail,
  isContactPage,
} from "@/lib/email/guide-emails";
import { toFormKind, type FormKind } from "@/lib/guide/form-kind";
import { suspendedJson } from "@/lib/account-tracking/reader-access";

/**
 * POST /api/guide/submit
 *
 * Public intake for the Signal Guide "I couldn't find my answer" form. Runs
 * entirely server-side with the service-role client (guide_question_submissions
 * has no client write policy). Defenses, in order:
 *   1. Same-origin check (cheap CSRF/forgery guard for this state-changing POST).
 *   2. Honeypot: a non-empty hidden `company` field means a bot; we reject with a
 *      deliberately generic message and never persist or email.
 *   3. Server-side validation mirroring the DB CHECK constraints.
 *   4. Per-network rate limit (salted IP hash, 10-minute window), claimed in one
 *      database call, after a cap on the declared body size.
 * On success it queues the row and fires two emails (team always; asker only when
 * they provided an address, and only a few a day to any one address). Email
 * failures never fail the request: the queue is the source of truth, and the
 * admin overview counts what is waiting in it.
 */

export const runtime = "nodejs";

/** Messages one network may send in ten minutes. */
const RATE_BUCKET = "guide-submit-network";
const RATE_WINDOW_SECONDS = 10 * 60;
const RATE_MAX = 5;

/**
 * The largest declared body read. A 2,000 character message with a name and an
 * address is under this even when every character is escaped to six bytes.
 */
const MAX_BODY_BYTES = 32_768;

/** Confirmations one address is sent in a day, whoever typed it. */
const CONFIRMATIONS_PER_ADDRESS = 3;
const DAY_SECONDS = 24 * 60 * 60;

const HONEYPOT_MESSAGE =
  "Unable to complete request. Please contact our support team at michael@ffbeacon.com or join our Discord for assistance.";

const ADMIN_EMAIL = process.env.ADMIN_NOTIFICATION_EMAIL ?? "michael@ffbeacon.com";

function sameOrigin(req: Request): boolean {
  const selfHost = new URL(req.url).host;
  const origin = req.headers.get("origin");
  if (origin) {
    try {
      return new URL(origin).host === selfHost;
    } catch {
      return false;
    }
  }
  // Some browsers omit Origin on same-origin POSTs; fall back to the Referer host.
  const referer = req.headers.get("referer");
  if (referer) {
    try {
      return new URL(referer).host === selfHost;
    } catch {
      return false;
    }
  }
  // Neither header present: a real browser form POST always sends at least one, so
  // reject. This state-changing endpoint also sends email, so we fail closed.
  return false;
}

/** The answer when the network limit cannot be applied. */
function cannotSend() {
  return NextResponse.json(
    {
      ok: false,
      error: "We could not send your message. Please try again, or email michael@ffbeacon.com.",
    },
    { status: 503 },
  );
}

export async function POST(req: Request) {
  if (!sameOrigin(req)) {
    return NextResponse.json({ ok: false, error: "Request blocked." }, { status: 403 });
  }

  if (Number(req.headers.get("content-length")) > MAX_BODY_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "That message is too long to send. Shorten it, or email michael@ffbeacon.com.",
      },
      { status: 413 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request." }, { status: 400 });
  }

  const raw = (body ?? {}) as Record<string, unknown>;

  // Honeypot. Real users never see or fill this field. Generic message on trip so
  // we don't teach a bot what tripped it.
  if (typeof raw.company === "string" && raw.company.trim().length > 0) {
    return NextResponse.json({ ok: false, error: HONEYPOT_MESSAGE }, { status: 400 });
  }

  const v = validateSubmissionInput({
    pageKey: raw.pageKey,
    name: raw.name,
    email: raw.email,
    question: raw.question,
  });
  if (!v.ok) {
    return NextResponse.json({ ok: false, error: v.error }, { status: 400 });
  }

  // Which form sent it. A page with no contact form can only have sent a
  // question. On a page with both, a tab opened before the forms said which is
  // not recorded.
  const contactPage = isContactPage(v.value.pageKey);
  const kind: FormKind | null = contactPage ? toFormKind(raw.kind) : "question";

  // A suspended account may not post a question. The contact forms share this
  // route and stay open: the suspension notice sends people to them.
  if (!contactPage || kind === "question") {
    const blocked = await suspendedJson();
    if (blocked) return blocked;
  }

  // The salted hash follows the network, signed in or not. It is the limit's key
  // only and is not saved with the message. It throws without a salt: nothing
  // can be limited then, so nothing is saved or emailed.
  let ipHash: string;
  try {
    ipHash = hashClientIp(req, "guide-submit");
  } catch (err) {
    console.error("[guide/submit] rate-limit key failed", err);
    return cannotSend();
  }

  const admin = createAdminClient();

  // One database call counts and claims the slot, so requests sent at the same
  // moment cannot all pass. The rpc is called here, not through
  // claimRateLimitSlot, because a failed call and a full limit need different
  // answers.
  const { data: claimed, error: claimError } = await admin.rpc(
    "try_claim_rate_limit" as never,
    {
      p_bucket: RATE_BUCKET,
      p_key: ipHash,
      p_max_requests: RATE_MAX,
      p_window_seconds: RATE_WINDOW_SECONDS,
    } as never,
  );
  // A failed claim is not a free slot: nothing is saved or emailed.
  if (claimError) {
    console.error("[guide/submit] rate-limit claim failed", claimError.message);
    return cannotSend();
  }
  if (!claimed) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "You have sent several messages in a short time. Please wait a few minutes and try again.",
      },
      { status: 429 },
    );
  }

  // Capture the signed-in user for provenance (never trusted for authorization).
  let submittedUserId: string | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    submittedUserId = user?.id ?? null;
  } catch {
    submittedUserId = null;
  }

  const { data: inserted, error } = await admin
    .from("guide_question_submissions")
    // kind is from migration 0425; the generated types do not have it yet.
    .insert({
      page_key: v.value.pageKey,
      name: v.value.name,
      email: v.value.email,
      question: v.value.question,
      submitted_user_id: submittedUserId,
      kind,
    } as never)
    .select("id")
    .single();

  if (error || !inserted) {
    console.error("[guide/submit] insert failed", error);
    return NextResponse.json(
      { ok: false, error: "Something went wrong saving your question. Please try again." },
      { status: 500 },
    );
  }

  // Send emails AFTER responding so a slow/down email provider never adds latency
  // to the user's request. The submission row is already persisted (the source of
  // truth); email is best-effort and never fails the request. after() keeps the
  // work alive past the response on serverless instead of being killed mid-flight.
  const emailData = {
    name: v.value.name,
    email: v.value.email,
    question: v.value.question,
    pageKey: v.value.pageKey,
    kind,
  };
  const isQuestion = kind === "question";

  // A message is private, so its link opens the list, never the publish form.
  const reviewUrl = isQuestion
    ? `${EMAIL_SITE_URL}/admin/signal-guide/${encodeURIComponent(
        v.value.pageKey,
      )}?submission=${inserted.id}`
    : `${EMAIL_SITE_URL}/admin/signal-guide/submissions`;

  after(async () => {
    const adminMail = buildAdminNotificationEmail({ ...emailData, reviewUrl });
    const notice = {
      to: ADMIN_EMAIL,
      subject: isQuestion
        ? `New Signal question from ${v.value.name}`
        : `New contact message from ${v.value.name}`,
      html: adminMail.html,
      text: adminMail.text,
    };
    const notifyTeam = async () => {
      // Let the team reply straight to the asker when an address was given.
      const sent = await sendEmail({ ...notice, replyTo: v.value.email ?? undefined });
      // The typed address can be what the provider refused. A refusal (4xx) sent
      // nothing, so one more try without it cannot make a second copy. A timeout
      // or a server error might have been accepted, so neither is retried.
      if (
        v.value.email &&
        !sent.ok &&
        !sent.skipped &&
        /^Resend error 4\d\d$/.test(sent.error)
      ) {
        await sendEmail(notice);
      }
    };
    const tasks: Promise<unknown>[] = [notifyTeam()];

    // A refusal or a failed key skips only the confirmation, never the row or
    // the team's notice. The ledger holds a keyed hash, not the address.
    let confirm = false;
    if (v.value.email) {
      try {
        confirm = await claimRateLimitSlot({
          bucket: "guide-confirmation-address",
          max: CONFIRMATIONS_PER_ADDRESS,
          windowSeconds: DAY_SECONDS,
          sharedKey: `email:${hashPrivateValue(v.value.email.trim().toLowerCase(), "guide-confirmation")}`,
        });
      } catch (err) {
        console.error("[guide/submit] confirmation key failed", err);
      }
    }

    if (v.value.email && confirm) {
      const askerMail = buildAskerConfirmationEmail(emailData);
      tasks.push(
        sendEmail({
          to: v.value.email,
          subject: isQuestion
            ? "We received your question | FF Beacon"
            : "We received your message | FF Beacon",
          html: askerMail.html,
          text: askerMail.text,
        }),
      );
    }

    await Promise.allSettled(tasks);
  });

  return NextResponse.json({ ok: true });
}
