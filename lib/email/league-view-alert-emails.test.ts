/**
 * The league page cap alert email, for one realistic case: a crawl of
 * signed-out requests spread over several leagues that spent the site-wide
 * cap.
 */

import { describe, expect, it } from "vitest";
import {
  buildLeagueViewAlertEmail,
  resolveLeagueViewAlertRecipient,
  type LeagueViewAlert,
} from "./league-view-alert-emails";
import { CRON_HEALTH_ALERT_TO } from "./cron-health-emails";
import { formatEastern } from "../datetime";
import { ANON_SITE_MAX } from "../league-view-gate";

const CHECKED_AT = "2026-11-28T15:15:00.000Z";

const alert: LeagueViewAlert = {
  reason: "site",
  audience: "anonymous",
  refusals: 212,
  leagues: [
    { sleeperLeagueId: "1180226388123", name: "Dynasty & Sons", refusals: 80 },
    { sleeperLeagueId: "1180226388456", name: null, refusals: 61 },
    { sleeperLeagueId: "other", name: null, refusals: 40 },
    { sleeperLeagueId: "1180226388789", name: "Sunday League", refusals: 20 },
    { sleeperLeagueId: "1180226388999", name: null, refusals: 1 },
    { sleeperLeagueId: "1180226388000", name: "Sixth League", refusals: 1 },
  ],
  threshold: 25,
  cooldownHours: 6,
  checkedAt: CHECKED_AT,
};

describe("buildLeagueViewAlertEmail", () => {
  const { subject, html, text } = buildLeagueViewAlertEmail(alert);

  it("names the cap and the count in the subject", () => {
    expect(subject).toBe(
      "FF Beacon: league page cap hit 212 times in the last hour (Signed-out readers, site-wide cap)",
    );
  });

  it("states the cap, the traffic, the count, the limit and the threshold", () => {
    expect(text).toContain("Cap: Signed-out readers, site-wide cap");
    expect(text).toContain("Traffic: Signed-out readers");
    expect(text).toContain("Refusals in the last 60 minutes: 212");
    expect(text).toContain(
      `Current limit: ${ANON_SITE_MAX} signed-out league page loads across the whole site every 5 minutes`,
    );
    expect(text).toContain("Alert threshold: 25 refusals an hour");
  });

  it("lists the top five leagues, by name where there is one and by id where there is not", () => {
    expect(text).toContain("Top 5 leagues by refusals:");
    expect(text).toContain("- Dynasty & Sons (league 1180226388123): 80 refusals");
    expect(text).toContain("- League 1180226388456: 61 refusals");
    expect(text).toContain("- Other leagues, counted together: 40 refusals");
    expect(text).toContain("- Sunday League (league 1180226388789): 20 refusals");
    expect(text).toContain("- League 1180226388999: 1 refusal");
    expect(text).not.toContain("Sixth League");
    expect(html).not.toContain("Sixth League");
  });

  it("shows the time in Eastern with its zone label", () => {
    expect(text).toContain(formatEastern(CHECKED_AT));
    expect(formatEastern(CHECKED_AT)).toMatch(/EST/);
  });

  it("links the request log and says where the limits and alert settings are", () => {
    expect(text).toContain("https://vercel.com/mjwalsh/ffbeacon/logs");
    expect(html).toContain('href="https://vercel.com/mjwalsh/ffbeacon/logs"');
    expect(text).toContain("lib/league-view-gate.ts");
    expect(text).toContain("/admin/system/league-view-alerts");
    expect(html).toContain("/admin/system/league-view-alerts");
    expect(text).toContain("The next alert for this cap waits 6 hours");
  });

  it("escapes a league name in the HTML", () => {
    expect(html).toContain("Dynasty &amp; Sons");
    expect(html).not.toContain("Dynasty & Sons");
  });

  it("uses plain ASCII punctuation in the copy", () => {
    // The shell's own markup is not under test here, only what this email adds.
    expect(text).not.toMatch(/[^\x00-\x7F]/);
    expect(subject).not.toMatch(/[^\x00-\x7F]/);
  });

  it("says so when no league stands out, and handles a single refusal count", () => {
    const quiet = buildLeagueViewAlertEmail({ ...alert, refusals: 1, leagues: [], cooldownHours: 1 });
    expect(quiet.subject).toContain("hit 1 time in the last hour");
    expect(quiet.text).toContain("No single league stands out");
    expect(quiet.text).toContain("waits 1 hour,");
  });

  it("describes signed-in traffic as signed-in", () => {
    const member = buildLeagueViewAlertEmail({ ...alert, reason: "member", audience: "member" });
    expect(member.text).toContain("Cap: Signed-in members, per-account cap");
    expect(member.text).toContain("Traffic: Signed-in readers");
  });
});

describe("the accounts section of a signed-in cap alert", () => {
  const accounts = [
    {
      userId: "11111111-1111-4111-8111-111111111111",
      email: "crawler@mailinator.com",
      capRefusals: 40,
      leagueViews: 2600,
      distinctLeagues: 60,
      suspended: false,
      reasons: ["Email domain is on the disposable mail list", "Opened 60 or more different leagues"],
    },
    {
      userId: "22222222-2222-4222-8222-222222222222",
      email: null,
      capRefusals: 1,
      leagueViews: 1,
      distinctLeagues: 1,
      suspended: true,
      reasons: [],
    },
    ...[3, 4, 5, 6].map((n) => ({
      userId: `${n}0000000-0000-4000-8000-000000000000`,
      email: `member${n}@example.com`,
      capRefusals: 0,
      leagueViews: 10 * n,
      distinctLeagues: 2,
      suspended: false,
      reasons: [],
    })),
  ];
  const member = buildLeagueViewAlertEmail({
    ...alert,
    reason: "member",
    audience: "member",
    accounts,
  });

  it("lists up to five accounts with their counts and suspicion reasons", () => {
    expect(member.text).toContain("Top 5 accounts on league pages in the last day:");
    expect(member.text).toContain(
      "- crawler@mailinator.com: turned away by a cap 40 times, 2600 league pages opened, 60 leagues",
    );
    expect(member.text).toContain(
      "  Signals: Email domain is on the disposable mail list; Opened 60 or more different leagues.",
    );
    expect(member.text).toContain(
      "- Account 22222222-2222-4222-8222-222222222222: turned away by a cap 1 time, 1 league page opened, 1 league. Suspended from league pages",
    );
    expect(member.text).toContain("  No suspicion signals.");
    expect(member.text).toContain("member5@example.com");
    expect(member.text).not.toContain("member6@example.com");
    expect(member.html).not.toContain("member6@example.com");
  });

  it("links the admin accounts page and says the signals are advisory", () => {
    expect(member.text).toContain("/admin/system/accounts");
    expect(member.html).toContain('/admin/system/accounts"');
    expect(member.text).toContain("The signals are advisory and nothing is blocked on them.");
    expect(member.text).not.toMatch(/[^\x00-\x7F]/);
  });

  it("escapes what it prints in the HTML", () => {
    const odd = buildLeagueViewAlertEmail({
      ...alert,
      reason: "site",
      audience: "member",
      accounts: [{ ...accounts[0], email: "a<b>@example.com", reasons: ["x & y"] }],
    });
    expect(odd.html).toContain("a&lt;b&gt;@example.com");
    expect(odd.html).toContain("x &amp; y");
    expect(odd.text).toContain("Account most active on league pages in the last day:");
  });

  it("has no accounts section for a signed-out cap, or when no account is given", () => {
    const anonymous = buildLeagueViewAlertEmail({ ...alert, accounts });
    expect(anonymous.text).not.toContain("accounts on league pages");
    expect(anonymous.text).not.toContain("crawler@mailinator.com");
    expect(anonymous.html).not.toContain("crawler@mailinator.com");
    const none = buildLeagueViewAlertEmail({
      ...alert,
      reason: "member",
      audience: "member",
      accounts: [],
    });
    expect(none.text).not.toContain("/admin/system/accounts");
  });
});

describe("resolveLeagueViewAlertRecipient", () => {
  it("uses the saved address, and the schedule health address when none is saved", () => {
    expect(resolveLeagueViewAlertRecipient(" owner@example.com ")).toBe("owner@example.com");
    expect(resolveLeagueViewAlertRecipient("")).toBe(CRON_HEALTH_ALERT_TO);
    expect(resolveLeagueViewAlertRecipient(null)).toBe(CRON_HEALTH_ALERT_TO);
  });
});
