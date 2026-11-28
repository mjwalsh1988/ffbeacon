import Link from "next/link";
import { Panel } from "@/components/dashboard-panel";

/**
 * The sign-in notice that stands in for the computed panels on the league
 * overview when the reader is signed out (lib/league-locked-pages.ts). One
 * panel for all of them, so the overview says it once.
 */
export function LeagueSignInPanel({
  sleeperLeagueId,
  title = "Sign in for rankings and projections",
  body = "Power rankings, Power Pulse playoff odds, Positional WAR, weekly leaders and trade values for this league need a free FF Beacon account. The standings, rosters and activity on this page are open to everyone.",
  returnPath,
  headingLevel = 2,
}: {
  /** 3 when the panel sits under a section that already has an h2. */
  headingLevel?: 2 | 3;
  sleeperLeagueId: string;
  title?: string;
  body?: string;
  /** Where sign in returns to. The league overview when omitted. */
  returnPath?: string;
}) {
  const returnTo = returnPath ?? `/leagues/${sleeperLeagueId}`;
  return (
    <Panel
      eyebrow="Free account"
      title={title}
      headingLevel={headingLevel}
      className="border-line-accent"
    >
      <p className="text-sm text-ink-muted">{body}</p>
      <Link
        href={`/login?next=${encodeURIComponent(returnTo)}`}
        prefetch={false}
        className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-card bg-beacon px-5 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-cyan"
      >
        Sign in or create a free account
      </Link>
    </Panel>
  );
}
