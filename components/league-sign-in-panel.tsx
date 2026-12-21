import Link from "next/link";
import { Panel } from "@/components/dashboard-panel";
import { leaguePath } from "@/lib/league-links";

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
  const returnTo = returnPath ?? leaguePath(sleeperLeagueId);
  return (
    <Panel
      eyebrow="Free account"
      title={title}
      headingLevel={headingLevel}
      className="border-line"
    >
      <p className="text-sm text-ink-muted">{body}</p>
      <Link
        href={`/login?next=${encodeURIComponent(returnTo)}`}
        prefetch={false}
        className="ss-btn ss-btn-violet mt-4"
      >
        Sign in or create a free account
      </Link>
    </Panel>
  );
}
