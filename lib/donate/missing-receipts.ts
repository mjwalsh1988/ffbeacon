import type { SupabaseClient } from "@supabase/supabase-js";
import { stripeRequest, type StripeResult } from "@/lib/stripe/client";

/**
 * Paid donations Stripe knows about and the ledger does not. That happens when
 * the webhook never got through, which leaves no row for anything else to find.
 */

type ListedSession = {
  id: string;
  created: number;
  amount_total: number | null;
  currency?: string | null;
  payment_status: string | null;
  metadata?: Record<string, string> | null;
};

type SessionPage = { data?: ListedSession[]; has_more?: boolean };

const PAGE = 100;

/** Throws when Stripe or the database cannot be read: that is not "none". */
export async function findDonationsWithoutRow(
  admin: unknown,
  sinceUnix: number,
): Promise<
  Array<{ id: string; created: number; amountCents: number | null; currency: string }>
> {
  const db = admin as SupabaseClient;
  const missing: Array<{
    id: string;
    created: number;
    amountCents: number | null;
    currency: string;
  }> = [];
  let after: string | null = null;

  for (;;) {
    const page: StripeResult<SessionPage> = await stripeRequest<SessionPage>(
      `/checkout/sessions?limit=${PAGE}&created%5Bgte%5D=${sinceUnix}` +
        (after ? `&starting_after=${encodeURIComponent(after)}` : ""),
      { method: "GET" },
    );
    if (!page.ok)
      throw new Error("Stripe's list of sessions could not be read.");
    const sessions: ListedSession[] = page.data.data ?? [];

    // Only our own donation tag, so an order's session is never included.
    const donations = sessions.filter(
      (s) =>
        s.metadata?.product === "ffbeacon_donation" &&
        s.payment_status === "paid",
    );
    if (donations.length > 0) {
      const { data, error } = await db
        .from("donation_receipts")
        .select("stripe_session_id")
        .in(
          "stripe_session_id",
          donations.map((s) => s.id),
        );
      if (error)
        throw new Error(
          `The donation ledger could not be read: ${error.message}`,
        );
      const known = new Set(
        ((data ?? []) as Array<{ stripe_session_id: string }>).map(
          (r) => r.stripe_session_id,
        ),
      );
      for (const s of donations) {
        if (!known.has(s.id)) {
          missing.push({
            id: s.id,
            created: s.created,
            amountCents: s.amount_total,
            currency: s.currency ?? "usd",
          });
        }
      }
    }

    if (!page.data.has_more || sessions.length === 0) return missing;
    after = sessions[sessions.length - 1].id;
  }
}
