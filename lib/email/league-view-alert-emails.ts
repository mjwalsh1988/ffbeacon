/**
 * Alert email for a league page cap that is being hit repeatedly.
 *
 * The league page budget (lib/league-view-gate.ts) turns readers away when a
 * cap is spent. One refusal is the budget working. Dozens in an hour on the
 * same cap is a crawl, or a limit set too low for real traffic, and either way
 * the owner wants to look at the request log while it is still happening.
 *
 * This file only renders and sends. The counting, the threshold and the
 * cooldown live in lib/league-view-alerts.ts and the league-view-alerts cron.
 * Reuses the branded shell in ./layout and the Resend sender in ./send, so it
 * no-ops cleanly when Resend is unconfigured.
 */

import {
  buildBrandedEmail,
  emailButton,
  emailHeading,
  emailParagraph,
  emailQuoteCard,
  emailSubheading,
  esc,
  EMAIL_SITE_URL,
} from "./layout";
import { sendEmail, type SendEmailResult } from "./send";
import { formatEastern } from "../datetime";
import { CRON_HEALTH_ALERT_TO } from "./cron-health-emails";
import { describeCap, OTHER_LEAGUES_ID } from "../league-view-alerts";

/** The platform request log, where the addresses and user agents are. */
export const LEAGUE_VIEW_ALERT_LOGS_URL = "https://vercel.com/mjwalsh/ffbeacon/logs";

/** How many leagues the email lists. */
export const LEAGUE_VIEW_ALERT_TOP_LEAGUES = 5;

/**
 * Where the alert goes: the address saved in admin, or the one the schedule
 * health and job failure emails use when none is saved.
 */
export function resolveLeagueViewAlertRecipient(saved: string | null | undefined): string {
  const trimmed = (saved ?? "").trim();
  return trimmed || CRON_HEALTH_ALERT_TO;
}

export type LeagueViewAlert = {
  reason: string;
  audience: string;
  /** Refusals of this cap in the last 60 minutes. */
  refusals: number;
  /** The most refused leagues, already cut to the top few. Name is null when the league has no row. */
  leagues: Array<{ sleeperLeagueId: string; name: string | null; refusals: number }>;
  /** The alert threshold in force, refusals per hour. */
  threshold: number;
  /** Hours before another alert for the same cap can go out. */
  cooldownHours: number;
  /** When the count was taken, ISO. */
  checkedAt: string;
  /**
   * For a signed-in cap only: the accounts most active on league pages in the
   * last day, already cut to the top few. Left out, or empty, the email has no
   * accounts section.
   */
  accounts?: LeagueViewAlertAccount[];
};

/** How many accounts the email lists. */
export const LEAGUE_VIEW_ALERT_TOP_ACCOUNTS = 5;

/** One account in the member cap alert (lib/account-tracking/store.ts). */
export type LeagueViewAlertAccount = {
  userId: string;
  /** Null when the address could not be read. The id is shown then. */
  email: string | null;
  /** All-time totals, not daily ones. */
  capRefusals: number;
  leagueViews: number;
  distinctLeagues: number;
  suspended: boolean;
  /** Plain-language suspicion reasons (lib/account-tracking/suspicion.ts). */
  reasons: string[];
};

function accountLines(account: LeagueViewAlertAccount): { title: string; detail: string } {
  const refusals =
    account.capRefusals === 1
      ? "turned away by a cap 1 time"
      : `turned away by a cap ${account.capRefusals} times`;
  const views =
    account.leagueViews === 1 ? "1 league page opened" : `${account.leagueViews} league pages opened`;
  const leagues =
    account.distinctLeagues === 1 ? "1 league" : `${account.distinctLeagues} leagues`;
  const title = `${account.email ?? `Account ${account.userId}`}: ${refusals}, ${views}, ${leagues}${account.suspended ? ". Suspended from league pages" : ""}`;
  const detail =
    account.reasons.length > 0
      ? `Signals: ${account.reasons.join("; ")}.`
      : "No suspicion signals.";
  return { title, detail };
}

function times(n: number): string {
  return n === 1 ? "1 time" : `${n} times`;
}

function leagueLine(league: LeagueViewAlert["leagues"][number]): string {
  const count = league.refusals === 1 ? "1 refusal" : `${league.refusals} refusals`;
  if (league.sleeperLeagueId === OTHER_LEAGUES_ID) {
    return `Other leagues, counted together: ${count}`;
  }
  return league.name
    ? `${league.name} (league ${league.sleeperLeagueId}): ${count}`
    : `League ${league.sleeperLeagueId}: ${count}`;
}

/** Render the alert. Pure, so the test reads the copy without a send. */
export function buildLeagueViewAlertEmail(alert: LeagueViewAlert): {
  subject: string;
  html: string;
  text: string;
} {
  const cap = describeCap(alert.reason, alert.audience);
  const when = formatEastern(alert.checkedAt);
  const settingsUrl = `${EMAIL_SITE_URL}/admin/system/league-view-alerts`;
  const leagues = alert.leagues.slice(0, LEAGUE_VIEW_ALERT_TOP_LEAGUES);

  const headline = `A league page cap was hit ${times(alert.refusals)} in the last hour`;
  const lead = `${cap.traffic} readers were shown the "wait or sign in" page in place of a league ${times(alert.refusals)} in the 60 minutes before ${when}, because the cap below was spent.`;
  const estimate =
    "Refusals are counted by clock hour, so the figure for the last 60 minutes is weighted from the current hour and the one before it and can be off by a few.";
  const limitText = cap.limit ?? "Not listed for this cap. See lib/league-view-gate.ts.";
  const facts: Array<{ label: string; value: string }> = [
    { label: "Cap", value: cap.label },
    { label: "Traffic", value: `${cap.traffic} readers` },
    { label: "Refusals in the last 60 minutes", value: String(alert.refusals) },
    { label: "Current limit", value: limitText },
    { label: "Alert threshold", value: `${alert.threshold} refusals an hour` },
  ];
  const leagueLines = leagues.map(leagueLine);
  const leaguesHeading =
    leagues.length === 1 ? "League refused most" : `Top ${leagues.length} leagues by refusals`;
  const noLeagues = "No single league stands out in the counters for this hour.";
  const logs = "The request log shows the addresses and user agents behind these requests.";
  const where = `The limits are the constants at the top of lib/league-view-gate.ts. The alert threshold, cooldown and recipient are at ${settingsUrl}.`;
  const cooldown = `The next alert for this cap waits ${alert.cooldownHours === 1 ? "1 hour" : `${alert.cooldownHours} hours`}, even if the refusals continue.`;

  // Signed-in caps only: which accounts are behind the traffic.
  const accountsUrl = `${EMAIL_SITE_URL}/admin/system/accounts`;
  const accounts =
    alert.audience === "member"
      ? (alert.accounts ?? []).slice(0, LEAGUE_VIEW_ALERT_TOP_ACCOUNTS).map(accountLines)
      : [];
  const accountsHeading =
    accounts.length === 1
      ? "Account most active on league pages in the last day"
      : `Top ${accounts.length} accounts on league pages in the last day`;
  const accountsNote =
    "These accounts opened a league page in the last 24 hours. The counts are totals since each account signed up. The signals are advisory and nothing is blocked on them.";
  const accountsWhere = `You can suspend an account from league pages at ${accountsUrl}.`;
  const accountsHtml =
    accounts.length > 0
      ? [
          emailSubheading(accountsHeading),
          ...accounts.map((a) => emailParagraph(`${esc(a.title)}<br />${esc(a.detail)}`)),
          emailParagraph(esc(accountsNote)),
          emailParagraph(
            `You can suspend an account from league pages on the <a href="${esc(accountsUrl)}">accounts page</a> in admin.`,
          ),
        ]
      : [];
  const accountsText =
    accounts.length > 0
      ? [
          `${accountsHeading}:`,
          ...accounts.flatMap((a) => [`- ${a.title}`, `  ${a.detail}`]),
          "",
          accountsNote,
          accountsWhere,
          "",
        ]
      : [];

  const innerHtml = [
    emailHeading(headline),
    emailParagraph(esc(lead)),
    emailQuoteCard(facts),
    emailSubheading(leagues.length > 0 ? leaguesHeading : "Leagues"),
    emailParagraph(
      leagueLines.length > 0 ? leagueLines.map(esc).join("<br />") : esc(noLeagues),
    ),
    emailParagraph(esc(estimate)),
    ...accountsHtml,
    emailParagraph(esc(logs)),
    emailButton("Open the request log", LEAGUE_VIEW_ALERT_LOGS_URL),
    emailParagraph(
      `The limits are the constants at the top of lib/league-view-gate.ts. The alert threshold, cooldown and recipient are on the <a href="${esc(settingsUrl)}">league view alerts page</a> in admin.`,
    ),
    emailParagraph(esc(cooldown)),
  ].join("");

  const textBody = [
    headline,
    "",
    lead,
    "",
    ...facts.map((f) => `${f.label}: ${f.value}`),
    "",
    leagues.length > 0 ? `${leaguesHeading}:` : "Leagues:",
    ...(leagueLines.length > 0 ? leagueLines.map((line) => `- ${line}`) : [noLeagues]),
    "",
    estimate,
    "",
    ...accountsText,
    `${logs} ${LEAGUE_VIEW_ALERT_LOGS_URL}`,
    "",
    where,
    cooldown,
  ].join("\n");

  const { html, text } = buildBrandedEmail({
    title: "FF Beacon league page cap alert",
    preheader: `${cap.label}: ${alert.refusals} refusals in the last hour.`,
    innerHtml,
    textBody,
  });

  return {
    subject: `FF Beacon: league page cap hit ${times(alert.refusals)} in the last hour (${cap.label})`,
    html,
    text,
  };
}

/** Send one alert for one cap. Never throws; the result says what happened. */
export async function sendLeagueViewAlertEmail(
  alert: LeagueViewAlert,
  recipient: string,
): Promise<SendEmailResult> {
  const { subject, html, text } = buildLeagueViewAlertEmail(alert);
  return sendEmail({ to: recipient, subject, html, text });
}
