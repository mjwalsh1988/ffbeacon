import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";
import { createAdminClient } from "@/lib/supabase/server";
import { getRecomputeStatus } from "@/lib/beacon-admin";
import { BEACON_SUBPAGES } from "@/lib/beacon-admin-nav";

export const metadata: Metadata = { title: "Values, Rankings, & Sources" };
export const dynamic = "force-dynamic";

/** Parent landing: a short list of clear destinations, no controls. */
export default async function BeaconOverviewPage() {
  await requireAdmin("/admin/beacon");
  const admin = createAdminClient();
  const { stale, lastRunLabel } = await getRecomputeStatus(admin, Date.now());

  return (
    <div className="space-y-8">
      <header>
        <p className="ss-kicker">Overview</p>
        <h2 className="ss-display text-[clamp(24px,3vw,32px)] mt-2">Values, Rankings, & Sources</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Control surface for the FF Beacon proprietary value engine. Choose a section below.
          {" "}Last recompute: {lastRunLabel}.{" "}
          {stale && <span className="font-semibold text-signal-warning">Settings changed since then; recompute on any settings page.</span>}
        </p>
      </header>

      <nav aria-label="Values, Rankings, and Sources sections">
        <ul role="list" className="grid gap-3 sm:grid-cols-2">
          {BEACON_SUBPAGES.map((p) => (
            <li key={p.href}>
              <Link
                href={p.href}
                className="group flex h-full items-start justify-between gap-4 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus border-t border-line-soft pt-3"
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">{p.label}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-ink-muted">{p.description}</span>
                </span>
                <ArrowRight aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-ink-subtle transition-colors group-hover:text-accent" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
