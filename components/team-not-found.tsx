import Link from "next/link";

/** The team page's body when the league exists and the team does not. */
export function TeamNotFound({ leagueId }: { leagueId: string }) {
  return (
    <main id="main">
      <div className="ss-page ss-page-y">
        <p className="ss-kicker mb-2">League Pulse</p>
        <h1 className="text-3xl font-semibold tracking-tight">Team not found</h1>
        <p className="mt-4 max-w-md text-sm text-ink-muted">
          This league has no team at this address.
        </p>
        <Link href={`/leagues/${leagueId}`} className="ss-btn ss-btn-violet mt-6">
          Back to the league
        </Link>
      </div>
    </main>
  );
}
