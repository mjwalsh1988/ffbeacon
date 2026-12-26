"use client";

import { useId } from "react";
import { Scale } from "lucide-react";
import { Panel } from "@/components/dashboard-panel";
import type { TradeProposal } from "@/lib/trade-impact/types";
import { BuilderLiveRegion } from "./builder-live-region";
import type { BuilderTeam } from "./builder-types";
import { LeagueTotals } from "./league-totals";
import { tradeEvaluationHref } from "./league-trade-assets";
import { LeagueTradeSides } from "./league-trade-sides";
import { RunBar } from "./run-bar";
import { useLeagueTrade } from "./use-league-trade";

export interface LeagueTradeBuilderProps {
  sleeperLeagueId: string;
  /** The Sleeper name and value source to keep in the address. */
  linkUsername: string | null;
  linkSource: string | null;
  myRosterId: number;
  teams: BuilderTeam[];
  isDynasty: boolean;
  allowPicks: boolean;
  /** The trade in the address, or null for an empty builder. */
  initialProposal: TradeProposal | null;
}

/**
 * The trade builder inside a league: two real rosters, priced by the values the
 * page hands down. describeLeagueBuilder in components/trade-ideas holds it to
 * how it behaves.
 *
 * Evaluate is a link, not a fetch. The deal is encoded in the address and the
 * page grades it on the server, so a trade can be shared, bookmarked and reached
 * with the back button, and one code path turns a proposal into a verdict.
 */
export function LeagueTradeBuilder({
  sleeperLeagueId,
  linkUsername,
  linkSource,
  myRosterId,
  teams,
  isDynasty,
  allowPicks,
  initialProposal,
}: LeagueTradeBuilderProps) {
  const baseId = useId();
  const trade = useLeagueTrade({ teams, myRosterId, initialProposal });

  if (trade.myTeam === null || trade.otherTeams.length === 0) {
    return (
      <Panel eyebrow="Not ready" title="Nothing to build with">
        <p className="text-sm leading-relaxed text-ink-muted">
          We could not read the rosters in this league, so there is nothing to put on
          either side of a deal. See the Overview tab.
        </p>
      </Panel>
    );
  }

  const evaluateHref = trade.proposal
    ? tradeEvaluationHref(sleeperLeagueId, trade.proposal, {
        searchedUsername: linkUsername,
        source: linkSource,
      })
    : null;
  const evaluateIcon = <Scale aria-hidden="true" className="h-4 w-4" />;

  return (
    <Panel
      eyebrow="Build"
      title="Build a trade"
      helper="Put anything on either side. Graded the same as a suggestion."
    >
      {/* Quiet while the drawer is open, which announces each change itself. */}
      <BuilderLiveRegion message={trade.picker ? "" : trade.announcement} />

      <LeagueTradeSides trade={trade} canAddPicks={isDynasty && allowPicks} />

      <div className="space-y-6">
        <LeagueTotals valueIn={trade.valueIn} valueOut={trade.valueOut} />

        <RunBar
          hintId={`${baseId}-run-hint`}
          hint={
            evaluateHref
              ? "The review appears below, at its own address, so you can send it to whoever you are trading with."
              : "Add at least one player or pick to either side first."
          }
          action={
            evaluateHref
              ? { kind: "link", label: "Evaluate trade", icon: evaluateIcon, href: evaluateHref }
              : { kind: "button", label: "Evaluate trade", icon: evaluateIcon, disabled: true }
          }
        />
      </div>
    </Panel>
  );
}
