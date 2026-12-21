import Link from "next/link";
import { Panel } from "@/components/dashboard-panel";
import { leaguePath } from "@/lib/league-links";

const FREE_LINE =
  "It is free. You come straight back to this page, and you never type your Sleeper name again.";

/**
 * The sign-in notice that stands in for the computed panels on the league
 * overview when the reader is signed out (lib/league-locked-pages.ts). One
 * panel for all of them, so the overview says it once.
 *
 * The login page has no create-account parameter, so both buttons share one
 * address.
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
  const loginHref = `/login?next=${encodeURIComponent(returnTo)}`;
  return (
    <Panel
      eyebrow="Free account needed"
      title={title}
      headingLevel={headingLevel}
      className="border-2 border-ink"
    >
      <p className="text-sm text-ink-muted">{body}</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link href={loginHref} prefetch={false} className="ss-btn ss-btn-violet min-h-11">
          Create a free account
        </Link>
        <Link href={loginHref} prefetch={false} className="ss-btn ss-btn-outline min-h-11">
          Sign in
        </Link>
      </div>
      <p className="mt-3 text-sm text-ink-muted">{FREE_LINE}</p>
    </Panel>
  );
}
