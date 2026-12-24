import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { recordCronRun } from "@/lib/cron-runs";
import { decideLeagueViewAlert, summarizeRefusals } from "@/lib/league-view-alerts";
import {
  loadAlertSends,
  loadLeagueNames,
  loadLeagueViewAlertSettings,
  loadRecentRefusals,
  pruneRefusals,
  recordAlertSend,
} from "@/lib/league-view-alert-store";
import { loadMostActiveAccounts, pruneLoginEvents } from "@/lib/account-tracking/store";
import { pruneClientErrorReports } from "@/lib/client-errors/prune";
import {
  LEAGUE_VIEW_ALERT_TOP_ACCOUNTS,
  LEAGUE_VIEW_ALERT_TOP_LEAGUES,
  resolveLeagueViewAlertRecipient,
  sendLeagueViewAlertEmail,
} from "@/lib/email/league-view-alert-emails";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type CapOutcome = {
  capKey: string;
  refusals: number;
  /** "emailed", or why no email went out. */
  outcome: string;
};

type RunResult = {
  ok: true;
  threshold: number;
  cooldownHours: number;
  caps: CapOutcome[];
  emailed: string[];
  pruned: number;
  /** Login events deleted for being older than 90 days. */
  prunedLoginEvents: number;
  /** Browser error reports deleted for being older than 90 days. */
  prunedClientErrorReports: number;
  failedSteps?: string[];
};

/**
 * GET /api/cron/league-view-alerts
 *
 * Emails the owner when one league page cap (lib/league-view-gate.ts) has been
 * hit repeatedly. Every 15 minutes it totals the refusal counters for the last
 * 60 minutes per cap, a cap being the refusal reason plus whether the reader
 * was signed in. A cap at or over the threshold sends ONE email, and then
 * stays quiet for the cooldown. Threshold, cooldown and recipient are set at
 * /admin/system/league-view-alerts.
 *
 * It also deletes counter rows older than 7 days on every run, which is the
 * table's only retention, and login events older than 90 days
 * (account_login_events, migration 0383), which is that table's only
 * retention too, and browser error reports older than 90 days
 * (client_error_reports, migration 0408), likewise. An alert for a signed-in cap lists the up to five accounts
 * most active on league pages in the last day.
 *
 * This is not the per-league cron the League Pulse rules forbid. It reads a
 * few hundred counter rows and, when an alert is about to go out, the names of
 * the five leagues that alert lists. It never walks leagues and never syncs.
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` only.
 */
export async function GET(req: Request) {
  const cronAuth = verifyCronRequest(req);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  const admin = createAdminClient();
  try {
    const result = await recordCronRun(
      admin,
      "league-view-alerts",
      async (): Promise<RunResult> => {
        const nowMs = Date.now();
        const settings = await loadLeagueViewAlertSettings(admin);
        const recipient = resolveLeagueViewAlertRecipient(settings.recipient);
        const failedSteps: string[] = [];

        const summaries = summarizeRefusals(await loadRecentRefusals(admin, nowMs), nowMs);
        const over = summaries.filter((s) => s.refusals >= settings.refusalsPerHourThreshold);
        // Only read the cooldown record when something is over the threshold,
        // which on almost every run nothing is.
        const lastSent = over.length > 0 ? await loadAlertSends(admin) : new Map<string, number>();

        const caps: CapOutcome[] = [];
        const emailed: string[] = [];
        for (const summary of summaries) {
          const decision = decideLeagueViewAlert({
            refusals: summary.refusals,
            threshold: settings.refusalsPerHourThreshold,
            cooldownHours: settings.cooldownHours,
            lastSentAtMs: lastSent.get(summary.capKey) ?? null,
            nowMs,
          });
          if (!decision.send) {
            caps.push({ capKey: summary.capKey, refusals: summary.refusals, outcome: decision.reason });
            continue;
          }

          // Loud in the platform log as well as in the mailbox, so the alert
          // does not depend on one delivery channel.
          console.error(
            `[cron/league-view-alerts] ${summary.capKey} refused ${summary.refusals} league page loads in the last hour (threshold ${settings.refusalsPerHourThreshold})`,
          );

          const top = summary.leagues.slice(0, LEAGUE_VIEW_ALERT_TOP_LEAGUES);
          const names = await loadLeagueNames(
            admin,
            top.map((l) => l.sleeperLeagueId),
          );
          // A signed-in cap is spent by accounts, so name the ones most active
          // on league pages in the last day. One small read, only when an
          // alert is about to go out, and an empty list if it fails.
          const accounts =
            summary.audience === "member"
              ? await loadMostActiveAccounts(admin, nowMs, LEAGUE_VIEW_ALERT_TOP_ACCOUNTS)
              : [];
          const sent = await sendLeagueViewAlertEmail(
            {
              reason: summary.reason,
              audience: summary.audience,
              refusals: summary.refusals,
              accounts,
              leagues: top.map((l) => ({
                sleeperLeagueId: l.sleeperLeagueId,
                name: names.get(l.sleeperLeagueId) ?? null,
                refusals: l.refusals,
              })),
              threshold: settings.refusalsPerHourThreshold,
              cooldownHours: settings.cooldownHours,
              checkedAt: new Date(nowMs).toISOString(),
            },
            recipient,
          );

          if (sent.ok) {
            emailed.push(summary.capKey);
            caps.push({ capKey: summary.capKey, refusals: summary.refusals, outcome: "emailed" });
            // Only a real send starts a cooldown, or an outage at the email
            // provider would silence hours of refusals.
            try {
              await recordAlertSend(admin, {
                capKey: summary.capKey,
                sentAtMs: nowMs,
                refusals: summary.refusals,
              });
            } catch (err) {
              failedSteps.push(
                `cooldown ${summary.capKey}: ${err instanceof Error ? err.message : String(err)}`,
              );
            }
          } else if (sent.skipped) {
            caps.push({
              capKey: summary.capKey,
              refusals: summary.refusals,
              outcome: "over the threshold, but email is not configured",
            });
          } else {
            caps.push({
              capKey: summary.capKey,
              refusals: summary.refusals,
              outcome: "over the threshold, but the email failed",
            });
            failedSteps.push(`email ${summary.capKey}: ${sent.error}`);
          }
        }

        // Retention last and on its own boundary: a housekeeping problem must
        // not stop an alert that was ready to go.
        let pruned = 0;
        try {
          pruned = await pruneRefusals(admin, nowMs);
        } catch (err) {
          failedSteps.push(`prune: ${err instanceof Error ? err.message : String(err)}`);
        }
        // The login log's only retention (lib/account-tracking/store.ts).
        let prunedLoginEvents = 0;
        try {
          prunedLoginEvents = await pruneLoginEvents(admin, nowMs);
        } catch (err) {
          failedSteps.push(
            `prune login events: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
        // Browser error reports' only retention (lib/client-errors/prune.ts).
        let prunedClientErrorReports = 0;
        try {
          prunedClientErrorReports = await pruneClientErrorReports(admin, nowMs);
        } catch (err) {
          failedSteps.push(
            `prune client errors: ${err instanceof Error ? err.message : String(err)}`,
          );
        }

        return {
          ok: true,
          threshold: settings.refusalsPerHourThreshold,
          cooldownHours: settings.cooldownHours,
          caps,
          emailed,
          pruned,
          prunedLoginEvents,
          prunedClientErrorReports,
          ...(failedSteps.length > 0 ? { failedSteps } : {}),
        };
      },
      {
        // A run with no refusals at all, nothing sent and nothing pruned has
        // nothing to record. The ledger still gets one row an hour (this job
        // ticks at minute 0), which is what the schedule health check reads.
        quietWhen: (r: RunResult) =>
          r.caps.length === 0 &&
          r.emailed.length === 0 &&
          r.pruned === 0 &&
          r.prunedLoginEvents === 0 &&
          r.prunedClientErrorReports === 0 &&
          !r.failedSteps,
      },
    );
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/league-view-alerts] failed", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
