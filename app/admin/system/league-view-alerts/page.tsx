import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { formatEastern } from "@/lib/datetime";
import { describeCap } from "@/lib/league-view-alerts";
import { loadAlertSends, loadLeagueViewAlertSettings } from "@/lib/league-view-alert-store";
import { resolveLeagueViewAlertRecipient } from "@/lib/email/league-view-alert-emails";
import { LeagueViewAlertSettingsForm } from "./league-view-alert-settings-form";

export const metadata: Metadata = { title: "League view alerts" };
export const dynamic = "force-dynamic";

export default async function LeagueViewAlertsPage() {
  await requireAdmin("/admin/system/league-view-alerts");
  const admin = createAdminClient();
  const settings = await loadLeagueViewAlertSettings(admin);

  // The cooldown record is a convenience on this page. A failed read must not
  // take the settings form down with it.
  let sends: Array<{ capKey: string; label: string; sentAt: string }> = [];
  let sendsError = false;
  try {
    sends = [...(await loadAlertSends(admin)).entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([capKey, ms]) => {
        const [reason = "", audience = ""] = capKey.split(":");
        return {
          capKey,
          label: describeCap(reason, audience).label,
          sentAt: new Date(ms).toISOString(),
        };
      });
  } catch {
    sendsError = true;
  }

  return (
    <div className="space-y-8">
      <div>
        <p className="ss-kicker">
          System Settings
        </p>
        <h1 className="ss-display text-[clamp(40px,5vw,64px)] mt-2">
          League view alerts
        </h1>
        <p className="mt-4 max-w-3xl text-sm text-ink-muted">
          League pages have caps on how often they can be loaded. When a cap is spent, the reader
          gets a short page that says to wait or sign in. This alert emails you when one cap has
          turned readers away many times in an hour, so you can check the request log for a crawl.
          The caps themselves are set in code, in lib/league-view-gate.ts.
        </p>
      </div>

      <section aria-labelledby="lva-settings">
        <h2 id="lva-settings" className="ss-display text-[28px] sm:text-[32px]">
          Alert settings
        </h2>
        <div className="mt-6">
          <LeagueViewAlertSettingsForm
            initialSettings={settings}
            defaultRecipient={resolveLeagueViewAlertRecipient("")}
          />
        </div>
      </section>

      <section aria-labelledby="lva-sends">
        <h2 id="lva-sends" className="ss-display text-[28px] sm:text-[32px]">
          Last alert per cap
        </h2>
        {sendsError ? (
          <p className="mt-6 text-sm text-ink-muted">
            The alert history could not be read. The settings above are not affected.
          </p>
        ) : sends.length === 0 ? (
          <p className="mt-6 text-sm text-ink-muted">
            No alert has been sent yet.
          </p>
        ) : (
          <ul role="list" className="mt-6">
            {sends.map((send) => (
              <li
                key={send.capKey}
                className="border-b border-line-soft py-4 text-sm last:border-b-0"
              >
                <p className="font-medium text-ink">{send.label}</p>
                <p className="mt-0.5 text-ink-muted">Last emailed {formatEastern(send.sentAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
