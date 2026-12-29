/**
 * The Beacon Brief alert emails.
 *
 * Three kinds: a queue job exhausted its retries, an upstream integration went
 * down, and that integration came back. Each reuses the shared branded shell
 * (lib/email/layout) and the Resend sender (lib/email/send), so they match every
 * other FF Beacon email. Never throws: sendEmail returns a structured result and
 * no-ops if RESEND is unconfigured.
 *
 * Throttling is NOT decided here. lib/beacon-brief/health.ts owns the cooldown
 * and only calls these when an email should actually go out; these functions
 * just render what they are given, including how many alerts the cooldown
 * swallowed since the last one.
 */

import { formatEastern } from "@/lib/datetime";
import {
  buildBrandedEmail,
  emailButton,
  emailHeading,
  emailParagraph,
  emailQuoteCard,
  EMAIL_SITE_URL,
} from "@/lib/email/layout";
import { sendEmail } from "@/lib/email/send";
import { endSentence } from "@/lib/end-sentence";

export const BEACON_BRIEF_ALERT_TO =
  process.env.BEACON_BRIEF_ALERT_TO ?? "michael@ffbeacon.com";

export interface BeaconBriefFailure {
  jobType: string;
  jobId: string;
  attempts: number;
  error: string;
  /** The headline or edition title of an unconfirmed Discord send. */
  messageName?: string;
  /** Its Moderation item could not be written. */
  unsaved?: boolean;
  /** Other jobs that failed during the cooldown and did not get their own email. */
  suppressedSince?: number;
}

export async function sendBeaconBriefFailureEmail(
  failure: BeaconBriefFailure,
): Promise<void> {
  // "categorize" is not a queue job: it is one post set aside by the curator.
  const isPost = failure.jobType === "categorize";
  // "discord_unknown" is a send Discord never confirmed.
  if (failure.jobType === "discord_unknown") return sendUnknownSendEmail(failure);
  if (failure.jobType === "unsaved_post") return sendUnsavedPostEmail(failure);
  const title = isPost
    ? "A Beacon Brief post was set aside"
    : "A Beacon Brief job failed";
  const lead = isPost
    ? "A post could not be sorted, so it was set aside and has not been published. It waits in the Moderation queue, where you can retry it or skip it."
    : "A Beacon Brief queue job hit its maximum retry attempts and was marked failed. Details below. It now waits in the Moderation queue, where you can retry it or skip it.";
  const idLabel = isPost ? "Post id" : "Job id";
  const moderationUrl = `${EMAIL_SITE_URL}/admin/beacon-brief/moderation`;
  const suppressed = failure.suppressedSince ?? 0;
  const alsoLine =
    suppressed > 0
      ? ` ${suppressed} other job${
          suppressed === 1 ? "" : "s"
        } failed since the last alert and are waiting there too.`
      : "";

  const rows = [
    { label: "Job type", value: isPost ? "Sort the post" : failure.jobType },
    { label: idLabel, value: failure.jobId },
    { label: "Attempts", value: String(failure.attempts) },
    { label: "Error", value: failure.error.slice(0, 400) },
  ];
  if (suppressed > 0) {
    rows.push({
      label: "Other failures since last alert",
      value: String(suppressed),
    });
  }

  const innerHtml = [
    emailHeading(title),
    emailParagraph(`${lead}${alsoLine}`),
    emailQuoteCard(rows),
    emailButton("Retry or skip in Moderation", moderationUrl),
  ].join("");

  const textBody = [
    lead,
    "",
    `Job type: ${isPost ? "Sort the post" : failure.jobType}`,
    `${idLabel}: ${failure.jobId}`,
    `Attempts: ${failure.attempts}`,
    `Error: ${failure.error}`,
    suppressed > 0 ? `Other failures since last alert: ${suppressed}` : "",
    "",
    `Retry or skip: ${moderationUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const { html, text } = buildBrandedEmail({
    title: isPost ? "Beacon Brief post set aside" : "Beacon Brief job failed",
    preheader: isPost
      ? "One post could not be sorted and is waiting in Moderation."
      : `A ${failure.jobType} job failed after ${failure.attempts} attempts.`,
    innerHtml,
    textBody,
  });

  await sendEmail({
    to: BEACON_BRIEF_ALERT_TO,
    subject: isPost ? "Beacon Brief: a post was set aside" : "Beacon Brief: a job failed",
    html,
    text,
  });
}

async function sendUnknownSendEmail(failure: BeaconBriefFailure): Promise<void> {
  const title = "Check Discord for a message that was never confirmed";
  const lead = failure.unsaved
    ? "Discord did not confirm the send, and the item for it could not be saved in Moderation. Look at the channel. If the message is not there, post it by hand."
    : "Discord did not confirm the send, so it is not known whether a message reached the channel. It has not been sent again. Look at the channel, then open Moderation to send it again or skip it.";
  const moderationUrl = `${EMAIL_SITE_URL}/admin/beacon-brief/moderation`;
  const rows = [{ label: "Error", value: failure.error.slice(0, 400) }];
  if (failure.messageName) rows.unshift({ label: "Message", value: failure.messageName });
  if (failure.suppressedSince) {
    rows.push({ label: "Other failures since last alert", value: String(failure.suppressedSince) });
  }
  const { html, text } = buildBrandedEmail({
    title,
    preheader: "A Discord message may or may not have been posted.",
    innerHtml: [
      emailHeading(title),
      emailParagraph(lead),
      emailQuoteCard(rows),
      failure.unsaved ? "" : emailButton("Open Moderation", moderationUrl),
    ].join(""),
    textBody: [
      lead,
      "",
      ...(failure.messageName ? [`Message: ${failure.messageName}`] : []),
      `Error: ${failure.error}`,
      ...(failure.unsaved ? [] : ["", `Open Moderation: ${moderationUrl}`]),
    ].join("\n"),
  });
  await sendEmail({ to: BEACON_BRIEF_ALERT_TO, subject: `Beacon Brief: ${title}`, html, text });
}

async function sendUnsavedPostEmail(failure: BeaconBriefFailure): Promise<void> {
  const title = "A Beacon Brief post could not be saved";
  const lead =
    "The database refuses one post, even with its words alone. Its source is stopped at that post, and each run downloads it again. Check the Logs page.";
  const logsUrl = `${EMAIL_SITE_URL}/admin/beacon-brief/logs`;
  const rows = [
    { label: "Post id", value: failure.jobId },
    { label: "Error", value: failure.error.slice(0, 400) },
  ];
  const { html, text } = buildBrandedEmail({
    title,
    preheader: "One source is stopped at a post the database refuses.",
    innerHtml: [
      emailHeading(title),
      emailParagraph(lead),
      emailQuoteCard(rows),
      emailButton("Open Logs", logsUrl),
    ].join(""),
    textBody: [
      lead,
      "",
      `Post id: ${failure.jobId}`,
      `Error: ${failure.error}`,
      "",
      `Open Logs: ${logsUrl}`,
    ].join("\n"),
  });
  await sendEmail({ to: BEACON_BRIEF_ALERT_TO, subject: `Beacon Brief: ${title}`, html, text });
}

export interface BeaconBriefVolumeCap {
  playerName: string;
  /** Articles that player already had inside the 24-hour window. */
  count: number;
  cap: number;
  /** Posts capped during the cooldown that did not get their own email. */
  suppressedSince?: number;
}

/**
 * The per-player daily article cap tripped.
 *
 * This is the alert that would have turned the 2026-08 duplicate incident into an
 * email on day one instead of a four-day, twenty-three-article backlog. It says what
 * was held and where to release it, and it goes out once per cooldown window however
 * many posts the cap catches.
 */
export async function sendBeaconBriefVolumeCapEmail(
  cap: BeaconBriefVolumeCap,
): Promise<void> {
  const filteredUrl = `${EMAIL_SITE_URL}/admin/beacon-brief/filtered`;
  const suppressed = cap.suppressedSince ?? 0;
  const alsoLine =
    suppressed > 0
      ? ` ${suppressed} other post${
          suppressed === 1 ? " was" : "s were"
        } held since the last alert and are waiting there too.`
      : "";

  const rows = [
    { label: "Player", value: cap.playerName },
    { label: "Articles in the last 24 hours", value: String(cap.count) },
    { label: "Daily cap", value: String(cap.cap) },
  ];
  if (suppressed > 0) {
    rows.push({ label: "Other posts held since last alert", value: String(suppressed) });
  }

  const innerHtml = [
    emailHeading("The Beacon Brief held an article back"),
    emailParagraph(
      `A post about ${cap.playerName} would have been that player's article number ${
        cap.count + 1
      } in 24 hours, past the cap of ${cap.cap}, so it was not written. The Discord card went out as normal and nothing was deleted. The post is waiting in the Filtered queue, where one click publishes it anyway.${alsoLine}`,
    ),
    emailParagraph(
      "A cap that fires usually means a story is arriving in many separate posts and the duplicate matcher is not folding them together. Worth a look at the Logs page if it keeps happening.",
    ),
    emailQuoteCard(rows),
    emailButton("Review in the Filtered queue", filteredUrl),
  ].join("");

  const textBody = [
    endSentence(`The Beacon Brief held back an article about ${cap.playerName}`),
    "",
    `Articles in the last 24 hours: ${cap.count}`,
    `Daily cap: ${cap.cap}`,
    suppressed > 0 ? `Other posts held since last alert: ${suppressed}` : "",
    "",
    "The Discord card was posted as normal. Nothing was deleted.",
    "",
    `Review or publish anyway: ${filteredUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const { html, text } = buildBrandedEmail({
    title: "Beacon Brief held an article back",
    preheader: `${cap.playerName} hit the daily article cap of ${cap.cap}.`,
    innerHtml,
    textBody,
  });

  await sendEmail({
    to: BEACON_BRIEF_ALERT_TO,
    subject: `Beacon Brief: daily article cap reached for ${cap.playerName}`,
    html,
    text,
  });
}

/**
 * Plain-language cause and next step per classified failure kind, so the alert
 * says what to do rather than only what broke. The credits case is the one that
 * actually happened: HTTP 402 with no explanation anywhere in the logs.
 */
const OUTAGE_GUIDANCE: Record<string, { cause: string; action: string }> = {
  credits: {
    cause:
      "The X developer account has no API credits left, so X is refusing every request.",
    action:
      "Top up the balance at console.x.com under Billing, and turn on auto-refill so it cannot run dry again. Nothing needs restarting: the pipeline probes X on its own and resumes within minutes of the balance returning.",
  },
  auth: {
    cause:
      "X rejected the credentials. The bearer token is missing, expired, revoked, or lacks access to this endpoint.",
    action:
      "Regenerate the bearer token at console.x.com and update X_BEARER_TOKEN in the Vercel environment, then redeploy.",
  },
  rate_limit: {
    cause:
      "X is throttling the app for making too many requests in the current window.",
    action:
      "This clears on its own. If it keeps recurring, lower the polling frequency or the deletion sweep batch ceiling on the Beacon Brief settings page.",
  },
  transient: {
    cause:
      "X has been unreachable or returning errors for a sustained stretch. This is usually an outage on their side.",
    action:
      "No action needed yet. The pipeline keeps probing and will resume by itself. If it persists for hours, check status.x.com.",
  },
};

export interface BeaconBriefOutage {
  /** Human-facing component name, e.g. "X (Twitter) API". */
  component: string;
  kind: string;
  httpStatus: number | null;
  detail: string;
  failingSince: string | null;
  consecutiveFailures: number;
  /** Failures the cooldown swallowed since the previous alert. */
  suppressedSince: number;
  /** False on the first alert of an incident, true on a repeat within one outage. */
  alreadyDown: boolean;
}

/**
 * One email when an upstream integration goes down, then silence until the
 * cooldown elapses. Replaces the previous behavior of one email per failed job,
 * which turned a single billing event into 30 identical alerts.
 */
export async function sendBeaconBriefOutageEmail(
  outage: BeaconBriefOutage,
): Promise<void> {
  const guidance = OUTAGE_GUIDANCE[outage.kind] ?? OUTAGE_GUIDANCE.transient;
  const settingsUrl = `${EMAIL_SITE_URL}/admin/beacon-brief/settings`;
  const headline = outage.alreadyDown
    ? `${outage.component} is still down`
    : `${outage.component} is down`;

  const rows = [
    { label: "What happened", value: guidance.cause },
    { label: "What to do", value: guidance.action },
    {
      label: "Reported by X",
      value: outage.httpStatus
        ? `${outage.detail}`
        : outage.detail || "no detail",
    },
    { label: "Failing since", value: formatEastern(outage.failingSince) },
    {
      label: "Failed calls",
      value: String(outage.consecutiveFailures),
    },
  ];
  if (outage.suppressedSince > 0) {
    rows.push({
      label: "Alerts held back",
      value: `${outage.suppressedSince} since the last email`,
    });
  }

  const innerHtml = [
    emailHeading(headline),
    emailParagraph(
      "The Beacon Brief has paused its calls to this service and is checking every few minutes for it to come back. No new articles will publish until it does, and nothing already published is affected.",
    ),
    emailQuoteCard(rows),
    emailButton("Beacon Brief settings", settingsUrl),
  ].join("");

  const textBody = [
    `${headline}.`,
    "",
    "The Beacon Brief has paused its calls to this service and is checking every few minutes for it to come back. No new articles will publish until it does, and nothing already published is affected.",
    "",
    `What happened: ${guidance.cause}`,
    `What to do: ${guidance.action}`,
    `Reported by X: ${outage.detail}`,
    `Failing since: ${formatEastern(outage.failingSince)}`,
    `Failed calls: ${outage.consecutiveFailures}`,
    outage.suppressedSince > 0
      ? `Alerts held back: ${outage.suppressedSince} since the last email`
      : "",
    "",
    `Settings: ${settingsUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const { html, text } = buildBrandedEmail({
    title: headline,
    preheader: guidance.cause,
    innerHtml,
    textBody,
  });

  await sendEmail({
    to: BEACON_BRIEF_ALERT_TO,
    subject: `Beacon Brief: ${outage.component} is down (${outage.kind})`,
    html,
    text,
  });
}

export interface BeaconBriefRecovery {
  component: string;
  downSince: string | null;
  recoveredAt: string;
}

/** One email when the integration answers again, so the incident visibly closes. */
export async function sendBeaconBriefRecoveryEmail(
  recovery: BeaconBriefRecovery,
): Promise<void> {
  const headline = `${recovery.component} is back`;
  const rows = [
    { label: "Down since", value: formatEastern(recovery.downSince) },
    { label: "Recovered", value: formatEastern(recovery.recoveredAt) },
  ];

  const innerHtml = [
    emailHeading(headline),
    emailParagraph(
      "A recovery probe succeeded, so the Beacon Brief has resumed normal polling. Posts published while the service was down are still queued and will be worked through on the next few runs.",
    ),
    emailQuoteCard(rows),
    emailButton("Open the Brief", `${EMAIL_SITE_URL}/brief`),
  ].join("");

  const textBody = [
    `${headline}.`,
    "",
    "A recovery probe succeeded, so the Beacon Brief has resumed normal polling. Posts published while the service was down are still queued and will be worked through on the next few runs.",
    "",
    `Down since: ${formatEastern(recovery.downSince)}`,
    `Recovered: ${formatEastern(recovery.recoveredAt)}`,
  ].join("\n");

  const { html, text } = buildBrandedEmail({
    title: headline,
    preheader: `Normal polling resumed at ${formatEastern(recovery.recoveredAt)}.`,
    innerHtml,
    textBody,
  });

  await sendEmail({
    to: BEACON_BRIEF_ALERT_TO,
    subject: `Beacon Brief: ${recovery.component} is back`,
    html,
    text,
  });
}

/** What to do about each kind of AI failure (lib/beacon-brief/ai.ts). */
const AI_GUIDANCE: Record<string, string> = {
  billing:
    "The Anthropic account is out of credit or has reached a spend limit. Add credit or raise the limit at console.anthropic.com. The reported error below says which.",
  auth: "The AI service rejected the API key. Check ANTHROPIC_API_KEY in the Vercel environment, then redeploy.",
  config:
    "The AI service does not recognize the request, usually a model name that was retired or mistyped. Check the triage model on the Beacon Brief settings page.",
  rate_limit:
    "The AI service is refusing calls because of a rate or spend limit. Check the limits at console.anthropic.com.",
  rejected:
    "The AI service is refusing the request. Check the Logs page for the message, then the prompt and model on the settings page.",
  transient:
    "The AI service is unreachable, timing out or overloaded. No action is needed yet. If it lasts for hours, check status.anthropic.com.",
};

function heldPostsValue(count: number | null): string {
  return count === null ? "Count not available" : String(count);
}

/** The AI service is failing and new posts are being held. */
export async function sendBeaconBriefAiOutageEmail(input: {
  kind: string;
  detail: string;
  failingSince: string | null;
  heldPosts: number | null;
  /** True for a reminder inside an outage already announced. */
  alreadyDown: boolean;
}): Promise<boolean> {
  const logsUrl = `${EMAIL_SITE_URL}/admin/beacon-brief/logs`;
  const headline = input.alreadyDown
    ? "The AI service is still failing"
    : "The AI service is failing";
  const action = AI_GUIDANCE[input.kind] ?? AI_GUIDANCE.transient;
  const explain =
    "The Beacon Brief cannot sort new posts, so it is holding them. None are dropped for age. Once the service answers again they go through the normal checks and publish.";
  const rows = [
    { label: "What to do", value: action },
    { label: "Reported error", value: input.detail.slice(0, 400) || "no detail" },
    { label: "Failing since", value: formatEastern(input.failingSince) },
    { label: "Posts held", value: heldPostsValue(input.heldPosts) },
  ];

  const { html, text } = buildBrandedEmail({
    title: headline,
    preheader: action,
    innerHtml: [
      emailHeading(headline),
      emailParagraph(explain),
      emailQuoteCard(rows),
      emailButton("Open the Logs page", logsUrl),
    ].join(""),
    textBody: [
      `${headline}.`,
      "",
      explain,
      "",
      ...rows.map((r) => `${r.label}: ${r.value}`),
      "",
      `Logs: ${logsUrl}`,
    ].join("\n"),
  });

  const sent = await sendEmail({
    to: BEACON_BRIEF_ALERT_TO,
    subject: `Beacon Brief: ${headline.charAt(0).toLowerCase()}${headline.slice(1)}`,
    html,
    text,
  });
  return sent.ok;
}

/** The AI service answers again, so the incident visibly closes. */
export async function sendBeaconBriefAiRecoveryEmail(input: {
  downSince: string | null;
  recoveredAt: string;
  heldPosts: number | null;
}): Promise<void> {
  const headline = "The AI service is back";
  const explain =
    "The Beacon Brief is sorting posts again. Any posts still held go through the normal checks over the next few runs, oldest first.";
  const rows = [
    { label: "Down since", value: formatEastern(input.downSince) },
    { label: "Recovered", value: formatEastern(input.recoveredAt) },
    { label: "Posts still held", value: heldPostsValue(input.heldPosts) },
  ];

  const { html, text } = buildBrandedEmail({
    title: headline,
    preheader: explain,
    innerHtml: [
      emailHeading(headline),
      emailParagraph(explain),
      emailQuoteCard(rows),
      emailButton("Open the Brief", `${EMAIL_SITE_URL}/brief`),
    ].join(""),
    textBody: [
      `${headline}.`,
      "",
      explain,
      "",
      ...rows.map((r) => `${r.label}: ${r.value}`),
    ].join("\n"),
  });

  await sendEmail({
    to: BEACON_BRIEF_ALERT_TO,
    subject: "Beacon Brief: the AI service is back",
    html,
    text,
  });
}

export interface BriefReadyInput {
  editionId: string;
  title: string;
  wordCount: number;
  warningCount: number;
  /** Plain words for what the edition is missing, if anything. */
  missingData?: string[];
  /** "2026, week 2" or "off-season period through Jul 16, 2026". */
  periodLabel: string;
}

/**
 * A Brief draft landed in review (plan section 9.3). Built the way the match
 * digest below is and sent to the same recipient: the title, the word count,
 * how many validator warnings the owner will find, and the review link. It
 * says nothing about who or what drafted it.
 */
export async function sendBriefReadyEmail(input: BriefReadyInput): Promise<void> {
  const reviewUrl = `${EMAIL_SITE_URL}/admin/brief-desk/editions/${input.editionId}`;
  const warnings = input.warningCount;
  const rows = [
    { label: "Title", value: input.title },
    { label: "Period", value: input.periodLabel },
    { label: "Words", value: input.wordCount.toLocaleString("en-US") },
    { label: "Validator warnings", value: String(warnings) },
    ...(input.missingData?.length ? [{ label: "Missing data", value: input.missingData.join(" ") }] : []),
  ];

  const innerHtml = [
    emailHeading("A Brief is ready for review"),
    emailParagraph(
      `A draft edition of The Beacon Brief passed validation and is waiting in review. Nothing is published until you approve it on the review page.${
        warnings > 0 ? ` The validator left ${warnings} warning${warnings === 1 ? "" : "s"} for you to clear first.` : ""
      }`,
    ),
    emailQuoteCard(rows),
    emailButton("Open the review page", reviewUrl),
  ].join("");

  const textBody = [
    "A draft edition of The Beacon Brief is waiting in review.",
    "",
    `Title: ${input.title}`,
    `Period: ${input.periodLabel}`,
    `Words: ${input.wordCount}`,
    `Validator warnings: ${warnings}`,
    ...(input.missingData?.length ? [`Missing data: ${input.missingData.join(" ")}`] : []),
    "",
    "Nothing is published until you approve it.",
    "",
    `Review: ${reviewUrl}`,
  ].join("\n");

  const { html, text } = buildBrandedEmail({
    title: "Brief ready for review",
    preheader: `${input.title} (${input.wordCount} words) is waiting for your approval.`,
    innerHtml,
    textBody,
  });

  await sendEmail({
    to: BEACON_BRIEF_ALERT_TO,
    subject: "Brief ready for review",
    html,
    text,
  });
}

/** One reference (player/team) name that did not confidently auto-match. */
export interface BeaconBriefMatchReview {
  kind: "player" | "team";
  rawName: string;
  candidateCount: number;
}

/**
 * One batched digest per curation run listing the player/team references that
 * could not be confidently matched (and so were NOT auto-linked). Links to the
 * Moderation page where the admin resolves each in one click. Reuses the same
 * branded shell as the failure alert. No-ops if there is nothing to review.
 */
export async function sendBeaconBriefMatchDigestEmail(input: {
  reviews: BeaconBriefMatchReview[];
}): Promise<void> {
  const { reviews } = input;
  if (reviews.length === 0) return;

  const moderationUrl = `${EMAIL_SITE_URL}/admin/beacon-brief/moderation`;
  const shown = reviews.slice(0, 25);
  const overflow = reviews.length - shown.length;
  const overflowNote = overflow > 0 ? ` and ${overflow} more` : "";
  const plural = reviews.length === 1 ? "" : "s";

  const rows = shown.map((r) => ({
    label: r.kind === "player" ? "Player" : "Team",
    value: `${r.rawName} (${r.candidateCount} suggestion${
      r.candidateCount === 1 ? "" : "s"
    })`,
  }));

  const innerHtml = [
    emailHeading("Beacon Brief: references need your review"),
    emailParagraph(
      `This curation run could not confidently match ${reviews.length} player or team reference${plural}${overflowNote}. They were NOT auto-linked to any profile. Open the Moderation page to pick the correct player or team (or dismiss) so the news shows on the right profile.`,
    ),
    emailQuoteCard(rows),
    emailButton("Resolve in Moderation", moderationUrl),
  ].join("");

  const textBody = [
    `Beacon Brief: ${reviews.length} reference${plural} need manual review.`,
    "",
    ...shown.map(
      (r) => `- ${r.kind}: ${r.rawName} (${r.candidateCount} suggestions)`,
    ),
    overflow > 0 ? `...${overflow} more` : "",
    "",
    `Resolve: ${moderationUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const { html, text } = buildBrandedEmail({
    title: "Beacon Brief references need review",
    preheader: `${reviews.length} player/team reference${plural} need manual matching.`,
    innerHtml,
    textBody,
  });

  await sendEmail({
    to: BEACON_BRIEF_ALERT_TO,
    subject: `Beacon Brief: ${reviews.length} reference${plural} need review`,
    html,
    text,
  });
}
