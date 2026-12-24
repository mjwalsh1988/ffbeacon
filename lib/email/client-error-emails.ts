/**
 * The owner's alert for an error a reader's browser reported.
 *
 * Throttling lives in lib/client-errors/alert.ts; this file renders and sends.
 * Goes to the same address as the other owner alerts.
 */

import { formatEastern } from "../datetime";
import { CRON_HEALTH_ALERT_TO } from "./cron-health-emails";
import { buildBrandedEmail, emailHeading, emailParagraph, emailQuoteCard, esc } from "./layout";
import { sendEmail, type SendEmailResult } from "./send";

export type ClientErrorAlert = {
  kind: "hydration" | "error" | "rejection";
  message: string;
  path: string;
  occurredAt: string;
  extensionIds: string[];
  extensionDetected: boolean;
  unexpectedTags: string[];
  userAgent: string;
  /** Earlier reports of this error on this page that were not emailed. */
  suppressed: number;
  /** Saved reports from the last day, of any error, with no email. */
  unsentLastDay: number;
  /** Every script URL in the stack is on another host. */
  outsideScript: boolean;
};

const WHAT: Record<ClientErrorAlert["kind"], string> = {
  hydration: "A page did not match between the server and the browser (hydration error)",
  error: "A script error happened in a reader's browser",
  rejection: "A background task failed in a reader's browser",
};

const WHERE = "Every report is saved in the client_error_reports table.";

function unsentLine(count: number): string {
  return `Reports in the last 24 hours with no email, all errors: ${count}.`;
}

/** A short browser and system name from a user agent. */
export function browserName(userAgent: string): string {
  const browser =
    /(?:Edg|EdgA|EdgiOS)\//.test(userAgent) ? "Edge"
    : /OPR\//.test(userAgent) ? "Opera"
    : /SamsungBrowser\//.test(userAgent) ? "Samsung Internet"
    : /(?:Firefox|FxiOS)\//.test(userAgent) ? "Firefox"
    : /(?:Chrome|CriOS)\//.test(userAgent) ? "Chrome"
    : /Safari\//.test(userAgent) ? "Safari"
    : "Unknown browser";
  const system =
    /iPhone|iPad|iPod/.test(userAgent) ? "iOS"
    : /Android/.test(userAgent) ? "Android"
    : /Windows/.test(userAgent) ? "Windows"
    : /Mac OS X/.test(userAgent) ? "macOS"
    : /Linux/.test(userAgent) ? "Linux"
    : "unknown system";
  return `${browser} on ${system}`;
}

export function buildClientErrorEmail(alert: ClientErrorAlert): {
  subject: string;
  html: string;
  text: string;
} {
  const headline = WHAT[alert.kind];
  const extensionFound = alert.extensionDetected || alert.unexpectedTags.length > 0;
  const verdict = extensionFound
    ? "This looks like a browser extension: content we did not put there was on the page."
    : alert.outsideScript
      ? "This came from an outside script."
      : "This looks like our code: no extension content was found on the page. An extension that only edits text or attributes would not show here.";

  const rows = [
    { label: "Page", value: alert.path },
    { label: "Time", value: formatEastern(alert.occurredAt) },
    { label: "Error", value: alert.message },
    {
      label: "Browser extension detected",
      value: alert.extensionDetected ? "Yes" : "No",
    },
    { label: "Extension ids", value: alert.extensionIds.join(", ") || "None" },
    { label: "Unexpected tags", value: alert.unexpectedTags.join(", ") || "None" },
    { label: "Browser", value: browserName(alert.userAgent) },
  ];
  const repeats =
    alert.suppressed > 0
      ? `It also happened ${alert.suppressed} other ${alert.suppressed === 1 ? "time" : "times"} on this page without an email.`
      : "";
  const unsent = unsentLine(alert.unsentLastDay);
  const where = `${unsent} ${WHERE}`;

  const innerHtml = [
    emailHeading(headline),
    emailParagraph(esc(verdict)),
    emailQuoteCard(rows),
    repeats ? emailParagraph(esc(repeats)) : "",
    emailParagraph(esc(where)),
  ].join("");

  const textBody = [
    headline,
    "",
    verdict,
    "",
    ...rows.map((row) => `${row.label}: ${row.value}`),
    "",
    ...(repeats ? [repeats] : []),
    where,
  ].join("\n");

  const { html, text } = buildBrandedEmail({
    title: "FF Beacon browser error",
    preheader: `${alert.path}: ${alert.message.slice(0, 100)}`,
    innerHtml,
    textBody,
  });

  return { subject: `FF Beacon: browser error on ${alert.path.slice(0, 80)}`, html, text };
}

export async function sendClientErrorEmail(alert: ClientErrorAlert): Promise<SendEmailResult> {
  return sendEmail({ to: CRON_HEALTH_ALERT_TO, ...buildClientErrorEmail(alert) });
}

export function buildClientErrorLimitEmail(notice: { occurredAt: string; unsent: number }): {
  subject: string;
  html: string;
  text: string;
} {
  const headline = "Browser error emails reached the daily limit";
  const lead = "Daily limit reached, more errors are in the table.";
  const lines = [`Time: ${formatEastern(notice.occurredAt)}`, unsentLine(notice.unsent), WHERE];
  const { html, text } = buildBrandedEmail({
    title: "FF Beacon browser errors",
    preheader: lead,
    innerHtml: [
      emailHeading(headline),
      emailParagraph(esc(lead)),
      ...lines.map((line) => emailParagraph(esc(line))),
    ].join(""),
    textBody: [headline, "", lead, "", ...lines].join("\n"),
  });
  return { subject: "FF Beacon: browser error daily limit reached", html, text };
}

export async function sendClientErrorLimitEmail(notice: {
  occurredAt: string;
  unsent: number;
}): Promise<SendEmailResult> {
  return sendEmail({ to: CRON_HEALTH_ALERT_TO, ...buildClientErrorLimitEmail(notice) });
}
