import Link from "next/link";
import { safeRedirectPath } from "@/lib/safe-redirect";
import { proposalHref } from "@/lib/trade-impact/proposal-url";
import type { TradeProposal } from "@/lib/trade-impact/types";
import { tradeEvaluationHref } from "./league-trade-assets";

/** What components/trade-ideas/trade-verdict.tsx shows for one trade. */
const HIGHLIGHTS = [
  "A call on whether to take this trade, with the reason for it",
  "Your weekly lineup points, projected wins and playoff odds, before and after the trade",
  "What the trade does for the other team, and why they might say yes",
];

/**
 * What a signed-out reader sees under a league Signal Check: what the league
 * analysis adds, and the two ways in. Same design as
 * components/league-sign-in-notice.tsx, which is a whole server-rendered page.
 *
 * The login page has no parameter that opens it on the create-account form, so
 * both buttons go to the same address.
 */
export function LeagueAnalysisNotice({
  sleeperLeagueId,
  leagueName,
  proposal,
  username,
}: {
  sleeperLeagueId: string;
  leagueName: string;
  proposal: TradeProposal;
  /** Kept in the return address so the league still knows the reader. */
  username: string | null;
}) {
  const context = { searchedUsername: username };
  const tradePath = tradeEvaluationHref(sleeperLeagueId, proposal, context);
  // Sign in refuses a return address over its length limit and would drop the
  // reader on My Beacon. A full trade fits, but a very long username could
  // still pass it, so that trade returns to the same builder with both sides
  // empty, and the notice says so.
  const keepsTrade = safeRedirectPath(tradePath, "") !== "";
  const returnTo = keepsTrade
    ? tradePath
    : proposalHref(sleeperLeagueId, { ...proposal, incoming: [], outgoing: [] }, context);
  const loginHref = `/login?next=${encodeURIComponent(returnTo)}` as const;

  return (
    <section
      aria-labelledby="league-analysis-title"
      className="w-full max-w-[720px] border-2 border-ink px-5 py-6 sm:px-7"
    >
      <p className="ss-kicker mb-2">Free account needed</p>
      <h3
        id="league-analysis-title"
        className="ss-display break-words text-[clamp(28px,4vw,40px)] text-ink"
      >
        The full analysis of this trade in {leagueName}
      </h3>
      <ul role="list" className="mt-5 border-t border-line">
        {HIGHLIGHTS.map((line) => (
          <li
            key={line}
            className="border-b border-line py-3 text-[16px] leading-snug text-ink"
          >
            {line}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link href={loginHref} prefetch={false} className="ss-btn ss-btn-violet min-h-11">
          Create a free account
        </Link>
        <Link href={loginHref} prefetch={false} className="ss-btn ss-btn-outline min-h-11">
          Sign in
        </Link>
      </div>
      <p className="mt-4 text-[15px] leading-relaxed text-ink-muted">
        {keepsTrade
          ? "It is free. You come straight back to this trade in your league."
          : "It is free. You come back to this league's trade builder. This trade has too many pieces to carry through sign in, so you will need to add them again."}
      </p>
    </section>
  );
}
