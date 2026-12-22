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
          We could not load this Sleeper league. The league id may be wrong, the league
          may be private, or Sleeper may be temporarily unreachable.
        </p>
        <Link
          href="/tools/league-pulse"
          className="mt-6 inline-block min-h-11 bg-violet px-5 py-3 text-sm font-semibold text-on-violet hover:bg-wash"
        >
          Back to League Pulse
        </Link>
      </div>
    </main>
  );
}
