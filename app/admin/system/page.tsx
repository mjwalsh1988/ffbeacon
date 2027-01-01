import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { requireAdmin } from "@/lib/admin-auth";

export const metadata: Metadata = { title: "System Settings" };
export const dynamic = "force-dynamic";

const SECTIONS: Array<{ href: string; title: string; description: string }> = [
  {
    href: "/admin/system/webhooks",
    title: "Webhooks",
    description:
      "Discord incoming-webhook endpoints the site posts through, and which one the Beacon Brief uses.",
  },
  {
    href: "/admin/system/league-health",
    title: "League health",
    description:
      "Power Pulse and Positional WAR refresh status across every league: errors, stale successes, and counts by status.",
  },
  {
    href: "/admin/system/league-view-alerts",
    title: "League view alerts",
    description:
      "The email sent when a league page cap turns readers away many times in an hour: threshold, cooldown and recipient.",
  },
  {
    href: "/admin/system/accounts",
    title: "Accounts",
    description:
      "Sign-up and sign-in records for every account, the signals that make one look fake or abusive, and suspending an account from league pages.",
  },
  {
    href: "/admin/system/roles",
    title: "Roles",
    description: "Staff and member roles, what each one may do, and the badge it shows.",
  },
];

// System Settings landing. Lists every sub-area; each owns its own page and
// its own H1.
export default async function SystemSettingsPage() {
  await requireAdmin("/admin/system");

  return (
    <div className="space-y-6">
      <div>
        <p className="ss-kicker">
          Admin
        </p>
        <h1 className="ss-display text-[clamp(40px,5vw,64px)] mt-2">
          System Settings
        </h1>
        <p className="mt-4 max-w-3xl text-sm text-ink-muted">
          Operational configuration and health for FF Beacon.
        </p>
      </div>

      <ul role="list" className="grid gap-3 sm:grid-cols-2">
        {SECTIONS.map((section) => (
          <li key={section.href}>
            <Link
              href={section.href}
              className="group flex h-full flex-col justify-between gap-3 focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus border-t border-line-soft pt-4"
            >
              <div>
                <p className="font-semibold text-ink">{section.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">
                  {section.description}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-sm font-semibold text-accent group-hover:text-violet-ink">
                Open
                <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
