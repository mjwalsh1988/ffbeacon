import Link from "next/link";
import { LeagueNotFoundTitle } from "@/components/league-not-found-title";

export default function LeagueNotFound() {
  return (
    <main id="main">
      <LeagueNotFoundTitle />
      <div className="ss-page ss-page-y">
        <p className="ss-kicker mb-2">
          League Pulse
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">League not found</h1>
        <p className="mt-4 max-w-md text-sm text-ink-muted">
          We could not load this Sleeper league, or the page you asked for in it. The
          address may be wrong, the league may be private, or Sleeper may be
          temporarily unreachable.
        </p>
        <Link
          href="/tools/league-pulse"
          className="ss-btn ss-btn-violet mt-6"
        >
          Back to League Pulse
        </Link>
      </div>
    </main>
  );
}
