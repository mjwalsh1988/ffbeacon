import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { recordCronRun } from "@/lib/cron-runs";
import { runOrderMaintenance } from "@/lib/commerce/maintenance";
import { loadCommerceSettings } from "@/lib/commerce/settings";
import { adminEmailFor } from "@/lib/commerce/notify";
import { alertStuckReceipts } from "@/lib/donate/receipt-alerts";
import { runMembershipMaintenance } from "@/lib/membership/maintenance";
import { deleteExpiredSubmissions } from "@/lib/guide/retention";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;

/**
 * No membership row is started after this. The rest of maxDuration is for the last
 * one: a renewal can take several Stripe calls and emails of up to 10 seconds each.
 * The order housekeeping before it has a budget of 45 seconds of its own.
 */
const MEMBERSHIP_DEADLINE_MS = 90_000;

/**
 * GET /api/cron/order-maintenance
 *
 * Hourly at minute 40. Expires unpaid orders, sends the one PayPal and Venmo
 * reminder, retries a receipt that did not go out, emails the owner about work
 * near or past its due date, clears abandoned uploads and prunes the webhook
 * ledger (lib/commerce/maintenance.ts). Bounded by limits, it
 * iterates orders rather than leagues and recomputes nothing.
 *
 * The Beacon Plus housekeeping (lib/membership/maintenance.ts) runs after it, in
 * the same ledger row. Either one failing does not stop the other.
 *
 * Last, the owner is emailed once about each donation receipt still unsent after
 * an hour (lib/donate/receipt-alerts.ts). It is its own settled step too.
 *
 * So is the last step: contact messages handled, and guide questions published or
 * denied, 12 months ago are deleted (lib/guide/retention.ts), and the run's
 * result holds how many. When only that
 * step fails, the run lists it in failedSteps, so the alert does not read as a
 * failure of the billing work.
 *
 * Auth: `Authorization: Bearer <CRON_SECRET>` only.
 */
export async function GET(req: Request) {
  const cronAuth = verifyCronRequest(req);
  if (!cronAuth.ok) {
    return NextResponse.json({ error: cronAuth.error }, { status: cronAuth.status });
  }

  const admin = createAdminClient();
  const membershipDeadline = Date.now() + MEMBERSHIP_DEADLINE_MS;
  try {
    const result = await recordCronRun(admin, "order-maintenance", async () => {
      const [orders] = await Promise.allSettled([
        loadCommerceSettings(admin).then((settings) => runOrderMaintenance(admin, settings)),
      ]);
      const [membership] = await Promise.allSettled([
        runMembershipMaintenance(admin, new Date(), membershipDeadline),
      ]);
      const [donations] = await Promise.allSettled([
        loadCommerceSettings(admin).then((settings) =>
          alertStuckReceipts(admin, adminEmailFor(settings)),
        ),
      ]);
      const [submissions] = await Promise.allSettled([deleteExpiredSubmissions(admin)]);
      if (
        orders.status === "rejected" ||
        membership.status === "rejected" ||
        donations.status === "rejected"
      ) {
        const reasons = [orders, membership, donations, submissions].flatMap((r) =>
          r.status === "rejected"
            ? [r.reason instanceof Error ? r.reason.message : String(r.reason)]
            : [],
        );
        throw new Error(reasons.join("; "));
      }
      return {
        ...orders.value,
        membership: membership.value,
        donationReceipts: donations.value,
        ...(submissions.status === "fulfilled"
          ? { guideSubmissions: submissions.value }
          : {
              failedSteps: [
                `Old questions and messages could not be deleted. Orders, memberships and receipts were handled. ${
                  submissions.reason instanceof Error
                    ? submissions.reason.message
                    : String(submissions.reason)
                }`,
              ],
            }),
      };
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cron/order-maintenance] failed", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
