/**
 * The owner's alert for an error a reader's browser reported.
 *
 * Throttling lives in lib/client-errors/alert.ts; this file renders and sends.
 * Goes to the same address as the other owner alerts.
 */

import { NO_ELEMENT, type RebuiltReport } from "../client-errors/diagnostics";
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
  /** The part of the page React rebuilt after a hydration error, when known. */
  rebuilt: RebuiltReport | null;
  /** The browser was translating the page. */
  translated: boolean;
};

/** Between an element and the one inside it. Words, so a screen reader reads a path. */
const INSIDE = ", then ";

const elementWords =(descriptor: string) => (descriptor === NO_ELEMENT ? "nothing" : descriptor);

/** The rows that say which part of the page was rebuilt. Hydration errors only. */
function rebuiltRows(alert: ClientErrorAlert): Array<{ label: string; value: string }> {
  if (alert.kind !== "hydration") return [];
  const { rebuilt } = alert;
  if (!rebuilt) return [{ label: "Part of the page rebuilt", value: "Not captured" }];
  const difference = rebuilt.difference
    ? `Inside ${rebuilt.difference.path.join(INSIDE) || "the rebuilt part"}: the server sent ${elementWords(rebuilt.difference.server)}, the browser built ${elementWords(rebuilt.difference.browser)}.`
    : "No difference found in the elements compared. It may be in text, in an attribute, or further down the page.";
  return [
    { label: "Part of the page rebuilt", value: rebuilt.where.join(INSIDE) || "The top of the page" },
    { label: "Server sent", value: rebuilt.server.join(", ") || "Nothing" },
    { label: "Browser built", value: rebuilt.browser.join(", ") || "Nothing" },
    { label: "First difference", value: difference },
  ];
}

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
  const verdict = alert.translated && alert.kind === "hydration"
    ? "The browser was translating this page. Translation rewrites the page and may be the cause of this error."
    : extensionFound
      ? "This looks like a browser extension: content we did not put there was on the page."
      : alert.outsideScript
        ? "This came from an outside script."
        : "This may be our code: no extension content was found at the top level of the page. An extension that changes something deeper in the page would not show here.";

  const rows = [
    { label: "Page", value: alert.path },
    { label: "Time", value: formatEastern(alert.occurredAt) },
    { label: "Error", value: alert.message },
    ...rebuiltRows(alert),
    { label: "Page being translated", value: alert.translated ? "Yes" : "No" },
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
