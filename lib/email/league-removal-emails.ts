/**
 * The owner's alert that deleting leagues Sleeper no longer has reached its
 * daily cap. lib/league-removal.ts sends it at most once a day.
 */

import { formatEastern } from "../datetime";
import { CRON_HEALTH_ALERT_TO } from "./cron-health-emails";
import { buildBrandedEmail, emailHeading, emailParagraph, esc } from "./layout";
import { sendEmail, type SendEmailResult } from "./send";

export async function sendLeagueRemovalCapEmail(notice: {
  occurredAt: string;
  cap: number;
}): Promise<SendEmailResult> {
  const headline = "League deletions reached the daily limit";
  const lead = `${notice.cap} leagues were deleted in the last day and cannot be restored in full. Sleeper reports them as gone.`;
  const lines = [
    `Time: ${formatEastern(notice.occurredAt)}`,
    `The others are kept for now. If Sleeper still reports them as gone after a day, up to ${notice.cap} more are deleted.`,
    "If you think Sleeper is wrong, have the daily deletion limit set to 0 and deploy. That stops every deletion, including those started by page views.",
  ];
  const { html, text } = buildBrandedEmail({
    title: "FF Beacon league deletions",
    preheader: lead,
    innerHtml: [
      emailHeading(headline),
      emailParagraph(esc(lead)),
      ...lines.map((line) => emailParagraph(esc(line))),
    ].join(""),
    textBody: [headline, "", lead, "", ...lines].join("\n"),
  });
  return sendEmail({
    to: CRON_HEALTH_ALERT_TO,
    subject: "FF Beacon: league deletion daily limit reached",
    html,
    text,
  });
}
