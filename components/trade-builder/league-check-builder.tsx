"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LeagueOpenLink } from "@/components/league-open-link";
import type { Route } from "next";
import { Scale } from "lucide-react";
import {
  runLeagueSignalCheck,
  type LeagueSignalCheckInput,
  type LeagueSignalCheckResult,
} from "@/app/tools/trade-calculator/league-actions";
import { TradeResult } from "@/app/tools/trade-calculator/trade-result";
import { Panel } from "@/components/dashboard-panel";
import { ClosestMatchNote } from "@/components/faab/closest-match-note";
import { trackEvent } from "@/lib/analytics";
import { toReaderView } from "@/lib/signal-check/reader-sides";
import type { CalculatorLeague } from "@/lib/trade-builder/load-calculator-league";
import { useDecisionValuesSuffix } from "@/components/decision-values-announcement";
import { BuilderLiveRegion } from "./builder-live-region";
import { requestFocusHandoff, takeFocusHandoff } from "./focus-handoff";
import { LeagueAnalysisNotice } from "./league-analysis-notice";
import { LeagueTeamSelect } from "./league-team-select";
import { LeagueTotals } from "./league-totals";
import { tradeEvaluationHref } from "./league-trade-assets";
import { LeagueTradeSides } from "./league-trade-sides";
import { OpenResultLoading } from "./open-result-loading";
import { ResultFrame } from "./result-frame";
import { resultSentence } from "./result-sentence";
import { RunBar } from "./run-bar";
import { useLeagueTrade } from "./use-league-trade";

const FAILED_MESSAGE = "Something went wrong analyzing that trade. Please try again.";

type Checked = Extract<LeagueSignalCheckResult, { ok: true }>;

/**
 * The trade calculator with a league behind it: the league's two rosters, and
 * the Signal Check report in the league's own format. The full league analysis
 * stays in Trade Ideas, one link away.
 *
 * Render it with the league id as its key. Switching leagues must start over.
 */
export function LeagueCheckBuilder({
  league,
  signedIn,
  username,
  noLeagueHref,
  staleRosters = false,
}: {
  league: CalculatorLeague;
  signedIn: boolean;
  /** The Sleeper name to keep in links to the league. Null for a reader on
   *  their own saved handle. */
  username: string | null;
  /** Returns to the calculator with no league. */
  noLeagueHref: string;
  /** The reader's choice of this league could not refresh it from Sleeper. */
  staleRosters?: boolean;
}) {
  const noticeSuffix = useDecisionValuesSuffix();
  const baseId = useId();
  const [result, setResult] = useState<Checked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  // Bumped by every run and every change, so an answer that arrives after the
  // trade moved on is dropped.
  const latestRun = useRef(0);

  const teamKnown = league.teams.some((t) => t.rosterId === league.myRosterId);
  const trade = useLeagueTrade({
    teams: league.teams,
    myRosterId: teamKnown ? league.myRosterId : null,
    onTradeChange: () => {
      latestRun.current += 1;
      setResult(null);
      setChecking(false);
    },
  });
  const { myTeam, proposal } = trade;
  const canRun = proposal !== null && trade.incoming.length > 0 && trade.outgoing.length > 0;

  const staleId = `${baseId}-stale`;
  // The panel heading takes focus when the picker brought the reader here, and
  // carries the stale-rosters line so it is read with the league's name.
  useEffect(() => {
    const heading = document.getElementById("league-check-title");
    if (!heading) return;
    if (staleRosters) heading.setAttribute("aria-describedby", staleId);
    else heading.removeAttribute("aria-describedby");
    if (takeFocusHandoff("league")) heading.focus();
  }, [staleRosters, staleId]);

  async function runCheck() {
    if (!proposal || !canRun || checking) return;
    const run = ++latestRun.current;
    setError(null);
    setResult(null);
    setChecking(true);
    let res: LeagueSignalCheckResult;
    try {
      res = await runLeagueSignalCheck({
        sleeperLeagueId: league.sleeperLeagueId,
        myRosterId: proposal.myRosterId,
        theirRosterId: proposal.theirRosterId,
        // Every pick here came from the drawer, so it names its original owner.
        outgoing: proposal.outgoing as LeagueSignalCheckInput["outgoing"],
        incoming: proposal.incoming as LeagueSignalCheckInput["incoming"],
      });
    } catch {
      res = { ok: false, error: FAILED_MESSAGE };
    }
    if (res.ok) trackEvent("tool_use", { tool: "signal_check" });
    if (run !== latestRun.current) return;
    setChecking(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    // One copy for the announcement and the report, so they always agree.
    setResult({ ...res, view: toReaderView(res.view) });
    // Move focus to the result for screen-reader users.
    requestAnimationFrame(() => resultRef.current?.focus());
  }

  const { format } = league;
  // A plain anchor: a next/link transition to this same pathname fetched the
  // new page and never showed it.
  const noLeagueLink = (
    <a
      href={noLeagueHref}
      onClick={(e) => {
        // A new tab leaves this page as it is, so there is nothing to focus.
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey) requestFocusHandoff("picker");
      }}
      className="ss-btn ss-btn-outline min-h-11"
    >
      No league<span className="sr-only">, build without a league</span>
    </a>
  );

  if (!format || league.teams.length < 2) {
    return (
      <Panel
        id="league-check"
        eyebrow="League"
        title={league.leagueName}
        action={noLeagueLink}
        headingFocusable
      >
        <p role="status" className="text-base leading-relaxed text-ink">
          {format
            ? "We could not read the rosters in this league, so there is nothing to put on either side of a trade."
            : "FF Beacon does not publish values for this league's format yet."}
        </p>
      </Panel>
    );
  }

  return (
    <div className="space-y-6">
      {/* Quiet while the drawer is open, which announces each change itself. */}
      <BuilderLiveRegion message={trade.picker ? "" : trade.announcement} />

      {staleRosters && (
        <p id={staleId} className="text-sm leading-relaxed text-ink-muted">
          The rosters could not be refreshed just now. These are the rosters we last stored for
          this league, and they may be out of date.
        </p>
      )}

      <Panel
        id="league-check"
        eyebrow="League"
        title={league.leagueName}
        helper={`League scoring: ${format.closestMatch?.leagueFormatDisplay ?? format.display}. Player values from ${format.sourceDisplay}.`}
        action={noLeagueLink}
        headingFocusable
      >
        <ClosestMatchNote
          className="mb-6 text-base leading-normal text-ink-muted"
          board={{
            sourceDisplay: format.sourceDisplay,
            formatDisplay: format.display,
            closestMatch: format.closestMatch !== null,
          }}
        />

        {!teamKnown && (
          <div className="max-w-[420px]">
            <LeagueTeamSelect
              id={`${baseId}-my-team`}
              label="Your team"
              teams={league.teams}
              value={myTeam?.rosterId ?? null}
              placeholder="Choose your team"
              onChange={trade.changeMyTeam}
            />
          </div>
        )}

        {myTeam === null ? (
          <p className="mt-3 text-sm text-ink-muted">Choose your team to start the trade.</p>
        ) : (
          <>
            <LeagueTradeSides trade={trade} canAddPicks={league.isDynasty && league.allowPicks} />

            <div className="space-y-6">
              <LeagueTotals valueIn={trade.valueIn} valueOut={trade.valueOut} />

              <RunBar
                hintId={`${baseId}-run-hint`}
                hint={
                  canRun
                    ? "Ready to check. We weigh both sides with FF Beacon Values for this league's format."
                    : "Add at least one asset to each side to run the check."
                }
                action={{
                  kind: "button",
                  label: checking ? "Checking..." : "Run Signal Check",
                  icon: <Scale aria-hidden="true" className="h-4 w-4" />,
                  onClick: runCheck,
                  disabled: !checking && !canRun,
                  busy: checking,
                }}
              />
            </div>
          </>
        )}
      </Panel>

      {error && (
        <p role="alert" className="border border-flare-ink p-4 text-sm font-bold text-flare-ink">
          {error}
        </p>
      )}

      {/* A short summary of the result, since focus moves to the full one. */}
      <BuilderLiveRegion
        message={
          checking
            ? "Checking the trade."
            : result
              ? resultSentence(result.view) + noticeSuffix
              : ""
        }
      />

      <ResultFrame label="Signal Check result" ref={resultRef}>
        {checking ? (
          <OpenResultLoading />
        ) : result ? (
          <TradeResult
            view={result.view}
            shareUrl={null}
            copied={false}
            onCopy={() => {}}
            assetMeta={result.assetMeta}
            readerSides
          />
        ) : null}
      </ResultFrame>

      {result &&
        proposal &&
        (signedIn ? (
          <LeagueOpenLink
            href={
              tradeEvaluationHref(league.sleeperLeagueId, proposal, {
                searchedUsername: username,
              }) as Route
            }
            className="ss-btn ss-btn-outline min-h-11"
          >
            See the full league analysis
          </LeagueOpenLink>
        ) : (
          <LeagueAnalysisNotice
            sleeperLeagueId={league.sleeperLeagueId}
            leagueName={league.leagueName}
            proposal={proposal}
            username={username}
          />
        ))}
    </div>
  );
}
