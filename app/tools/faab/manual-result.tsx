"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Info, Loader2, Sparkles } from "lucide-react";
import { fetchMarketCell, fetchPlayerOutlook } from "./actions";
import { BidResult } from "@/components/faab/bid-result";
import { RESERVE_UNCHECKED, reserveHold } from "./reserve-hold";
import { analyticsBid, liveMessage, type BidView } from "@/components/faab/bid-view";
import { biddersFor, choppedPlatform, type ManualSetupState } from "./manual-setup";
import type { FaabPlayer } from "@/components/faab/player-combobox";
import { computeManualMarginal } from "@/lib/faab/manual";
import { isDefender } from "@/lib/site";
import { buildLadder, cannotBidSentence, upgradeStrengthOf } from "@/lib/faab/ladder";
import { buildMarket } from "@/lib/faab/market";
import { buildReasons } from "@/lib/faab/reasons";
import { combinedMultiplier } from "@/lib/faab/signals";
// From lib/chopped/price.ts, not lib/faab/league-chopped.ts: that one pulls
// the survival simulation into the browser to read four numbers.
import { priceByAliveFraction } from "@/lib/chopped/price";
import { choppedPhase, standardPhase } from "@/lib/faab/priors-build";
import { priorCdf, type PriorCell } from "@/lib/faab/priors-math";
import { trackEvent } from "@/lib/analytics";
import type { PlayerOutlook } from "@/lib/faab/outlook";
import type { FaabResult, FaabSettings, GoalKey } from "@/lib/faab/types";
import { endSentence } from "@/lib/end-sentence";

/**
 * The answer without a league connected.
 *
 * League mode asks the exact question because it has your roster. This asks
 * the closest one we can actually answer: what does he add over the best
 * player you could already start in a league this size, and what have leagues
 * like yours actually paid for that?
 *
 * TWO SERVER CALLS, BOTH CACHED HERE, AND NEITHER ON THE CONTROLS' CRITICAL
 * PATH. One reads the player's rest-of-season outlook, once per player. The
 * other reads ONE market cell for the reader's situation, once per distinct
 * situation: the whole set is about two thousand rows and the browser needs
 * exactly one of them. Everything else, the replacement level, the ladder,
 * the whole win curve, recomputes in the browser from the pure math in
 * lib/faab/priors-math.ts, so dragging the budget or flipping the bid style
 * is instant and the goal toggle never touches the network.
 *
 * When there is nothing to project (offseason, an unlisted player) it falls
 * back to the original rank-and-value calculator rather than showing nothing.
 */
export function ManualResult({
  player,
  formatSlug,
  formatName,
  setup,
  budgetValid,
  settings,
  fallbackResult,
}: {
  player: FaabPlayer | null;
  formatSlug: string;
  formatName: string;
  setup: ManualSetupState;
  budgetValid: boolean;
  settings: FaabSettings;
  /** The original rank-and-value answer, used when nothing is projected. */
  fallbackResult: FaabResult | null;
}) {
  const [outlook, setOutlook] = useState<PlayerOutlook | null>(null);
  // Kept with the player it was for, so it is never read against the next one.
  const [failure, setFailure] = useState<{ playerId: string; message: string } | null>(null);
  const [loading, startLoading] = useTransition();
  // "Try again" after a failed reserve check: the player it was pressed for.
  const [attempt, setAttempt] = useState(0);
  const [retriedFor, setRetriedFor] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const [goal, setGoal] = useState<GoalKey>(settings.goal.defaultGoal);
  const [announcement, setAnnouncement] = useState<string | null>(null);

  // A failed market read, kept with the situation it was for. The action writes
  // a perfectly good sentence for a refused claim or an unbuilt market, and
  // throwing it away left the chance and the chart simply missing with nothing
  // said about it.
  const [cellFailure, setCellFailure] = useState<{ key: string; message: string } | null>(null);
  // Raised when a read lands, so the cache below is looked at again.
  const [, setCellsRead] = useState(0);
  // "Try again" after a failed market read: the situation it was pressed for.
  const [marketAttempt, setMarketAttempt] = useState(0);
  const [retriedMarket, setRetriedMarket] = useState<string | null>(null);
  const cacheRef = useRef(new Map<string, { cell: PriorCell; fellBackTo: string | null }>());

  const playerId = player?.player_id ?? null;
  // No value source ranks a defender, so the rank-and-value fallback would
  // price him off a placeholder rank. He gets a sentence instead.
  const defender = player ? isDefender(player.position) : false;
  const error = failure && failure.playerId === playerId ? failure.message : null;
  // A reserve player gets no estimate until the server has answered for him.
  const hold = reserveHold({
    injuryStatus: player?.injury_status,
    answered: outlook !== null && outlook.playerId === playerId,
    failed: error !== null,
  });
  const fallback = defender || hold !== "none" ? null : fallbackResult;

  useEffect(() => {
    setOutlook(null);
    setFailure(null);
    if (!playerId) return;
    // A late answer for the last player must not land on this one.
    let current = true;
    startLoading(async () => {
      try {
        const result = await fetchPlayerOutlook({ playerId, formatSlug });
        if (!current) return;
        if (!result.ok) {
          setFailure({ playerId, message: result.error });
          return;
        }
        trackEvent("tool_use", { tool: "faab" });
        setOutlook(result.outlook);
      } catch {
        if (current) {
          setFailure({ playerId, message: "Something went wrong reading that player." });
        }
      }
    });
    return () => {
      current = false;
    };
  }, [playerId, formatSlug, attempt]);

  // The button goes once the answer is in. Focus moves to the answer unless the
  // reader has already gone somewhere else.
  useEffect(() => {
    if (!retriedFor || retriedFor !== playerId || hold !== "none") return;
    if (document.activeElement === document.body) resultRef.current?.focus();
    setRetriedFor(null);
  }, [retriedFor, playerId, hold]);

  const retrying = retriedFor !== null && retriedFor === playerId && hold === "checking";
  const reading = player ? endSentence(`Reading the rest-of-season outlook for ${player.name}`) : "";

  const isChopped = setup.leagueType === "chopped";
  const platform = choppedPlatform(setup.platform);
  const aliveFraction = isChopped
    ? Math.min(1, Math.max(0, setup.aliveCount / Math.max(1, setup.startCount)))
    : 1;

  // Replacement level moves with a second starting quarterback, so superflex
  // is applied to the admin's own shape rather than to a separate table.
  const replacementSettings = useMemo(() => {
    if (!setup.superflex) return settings.manualReplacement;
    return {
      ...settings.manualReplacement,
      startersPerTeam: {
        ...settings.manualReplacement.startersPerTeam,
        QB: settings.manualReplacement.superflexQbPerTeam,
      },
    };
  }, [setup.superflex, settings.manualReplacement]);

  const manual = useMemo(() => {
    if (!outlook) return null;
    return computeManualMarginal({
      position: outlook.position,
      projectedPointsPerWeek: outlook.projectedPointsPerWeek,
      positionCurve: outlook.positionCurve,
      teams: setup.teams,
      offensiveStarters: setup.starters,
      weeksRemaining: outlook.weeksRemaining,
      weeks: outlook.weeks,
      settings: replacementSettings,
    });
  }, [outlook, setup.teams, setup.starters, replacementSettings]);

  const upgradeStrength = useMemo(
    () => upgradeStrengthOf(manual?.marginal ?? null, settings.marginal),
    [manual, settings.marginal],
  );

  const bidders = biddersFor(
    setup.competition,
    upgradeStrength,
    isChopped ? { aliveFraction } : null,
  );

  // Which market cell describes this reader's situation. The key is the whole
  // request, so flipping a control back to where it was costs nothing.
  const cellKey = outlook
    ? [
        isChopped ? "chopped" : setup.leagueType,
        setup.superflex ? "sf" : "1qb",
        outlook.position,
        (isChopped ? choppedPhase(aliveFraction) : standardPhase(outlook.currentWeek)) ??
          "any",
        bidders,
      ].join("|")
    : null;

  // Only ever the price for the situation on screen. While it is still being
  // read there is no answer at all, so no bid is priced on the last one.
  const market = cellKey ? cacheRef.current.get(cellKey) : undefined;
  const cell = market?.cell ?? null;
  const cellFallback = market?.fellBackTo ?? null;
  const cellError = !market && cellFailure?.key === cellKey ? (cellFailure?.message ?? null) : null;
  const marketPending = cellKey !== null && !market && cellError === null;

  useEffect(() => {
    // A failure is retried the next time its situation comes up.
    setCellFailure(null);
    if (!cellKey || !outlook || cacheRef.current.has(cellKey)) return;
    let current = true;
    const [kind, sf, position, phase, biddersKey] = cellKey.split("|");
    void (async () => {
      try {
        const result = await fetchMarketCell({
          leagueKind: kind,
          superflex: sf === "sf",
          position,
          phase: phase === "any" ? null : phase,
          bidders: biddersKey,
        });
        if (!current) return;
        if (!result.ok) {
          setCellFailure({ key: cellKey, message: result.error });
          return;
        }
        cacheRef.current.set(cellKey, {
          cell: result.cell,
          fellBackTo: result.fellBackTo,
        });
        setCellsRead((n) => n + 1);
      } catch {
        if (current) setCellFailure({ key: cellKey, message: MARKET_UNREACHABLE });
      }
    })();
    return () => {
      current = false;
    };
  }, [cellKey, outlook, marketAttempt]);

  // A reader who cannot reach the league minimum is told so without a price.
  const cannotAfford =
    cannotBidSentence(
      isChopped ? platform.minBid : 0,
      Math.max(0, Math.round(setup.remainingBudget)),
    ) !== null;
  const awaitingMarket = marketPending && !cannotAfford;

  // Matched to the player on screen: the last player's outlook is still held for
  // one render after a new pick.
  const refusal = outlook && outlook.playerId === playerId ? outlook.refusal : null;

  const view = useMemo<BidView | null>(() => {
    if (refusal || hold !== "none" || !player || !outlook || !manual?.marginal || !budgetValid) {
      return null;
    }
    if (awaitingMarket) return null;

    const totalBudget = Math.max(1, Math.round(setup.leagueBudget));
    const remaining = Math.max(0, Math.round(setup.remainingBudget));
    const styleMultiplier = Math.max(
      0.01,
      settings.priors.styleMultipliers[setup.style] ?? 1,
    );

    const winChanceAt = cell
      ? (dollars: number) =>
          priorCdf(cell, ((dollars / totalBudget) * 100) / styleMultiplier)
      : null;

    // Without a league there are no rival wallets and no bid history to read.
    // The one market force that still applies is the calendar, so that is the
    // only market signal in play here.
    const market = buildMarket({
      yourBudget: remaining,
      rivalBudgets: [],
      interestedRivals: null,
      rivalsChecked: null,
      rivalsOut: 0,
      rivalsUnsure: false,
      comparable: null,
      currentWeek: outlook.currentWeek,
      lastRegularWeek: outlook.lastRegularWeek,
      // No league, so no published allowance to compare wallets against.
      leagueTotalBudget: null,
      aliveCount: isChopped ? setup.aliveCount : null,
      settings: settings.market,
    });

    // A chopped league is a different game, so its worth is built here rather
    // than from playoff odds it does not have: the size of the upgrade, what
    // a shrinking field does to prices, and how much danger the reader says
    // they are in this week.
    const worthPctOverride = isChopped
      ? clamp(
          upgradeStrength *
            settings.chopped.maxPctFromUpgrade *
            (settings.needMultipliers[setup.need] ?? 1) *
            combinedMultiplier(outlook.signals) *
            priceByAliveFraction(aliveFraction, settings.chopped) *
            settings.chopped.manualDangerMultipliers[setup.danger],
          0,
          100,
        )
      : null;

    const inDanger = isChopped && (setup.danger === "bottomTwo" || setup.danger === "nearCut");

    const built = buildLadder({
      marginal: manual.marginal,
      playerSignals: outlook.signals,
      marketSignals: market.signals,
      market: market.read,
      remainingBudget: remaining,
      totalBudget,
      minBid: isChopped ? platform.minBid : 0,
      needLevel: setup.need,
      mode: "manual",
      settings,
      confidence: outlook.confidence,
      goal,
      winChanceAt,
      worthPctOverride,
      choppedHeadline: inDanger ? "Survive this week" : null,
    });

    const reasons = buildReasons({
      interestedRivals: null,
      netPointsPerWeek: manual.marginal.netPointsPerWeek,
      calendarMultiplier: market.read.calendarMultiplier,
      currentWeek: outlook.currentWeek,
      aliveCount: isChopped ? setup.aliveCount : null,
    });

    // A failed market read is said above the card, not in here.
    const notices = [...outlook.notices, ...built.notices];

    return {
      mode: "manual",
      leagueKind: isChopped ? "chopped" : "standard",
      title: player.name,
      subtitle: `${setup.teams}-team, start ${setup.starters}, ${defender ? "Sleeper default IDP scoring" : formatName}${setup.superflex ? ", superflex" : ""}`,
      headline: built.headline,
      explanation: built.explanation,
      oneBid: built.cannotBidNote !== null,
      cannotBid: built.cannotBidNote,
      confidence: outlook.confidence,
      ladder: built.ladder,
      goalDefault: inDanger ? "sure" : settings.goal.defaultGoal,
      isDumpCandidate: built.isDumpCandidate,
      marginal: manual.marginal,
      signals: [...outlook.signals, ...market.signals],
      market: null,
      notices: built.cannotBidNote ? [] : notices,
      replacement:
        manual.replacementRank !== null && manual.replacementPointsPerWeek !== null
          ? {
              rank: manual.replacementRank,
              pointsPerWeek: manual.replacementPointsPerWeek,
            }
          : null,
      reasons: built.cannotBidNote ? [] : reasons,
      rivals: [],
      rivalsNotInterested: 0,
      injuredStarters: [],
      positionalWar: null,
      chopped: null,
      heat: null,
      priorsFallback: cellFallback,
      remainingBudget: remaining,
      totalBudget,
      sleeperId: player.sleeper_id ?? null,
    };
  }, [
    player,
    outlook,
    manual,
    budgetValid,
    setup,
    settings,
    formatName,
    goal,
    cell,
    cellFallback,
    isChopped,
    aliveFraction,
    upgradeStrength,
    platform,
    defender,
    refusal,
    hold,
    awaitingMarket,
  ]);

  // The default goal is the calculator's opinion about this player, so it
  // reapplies when the player or the situation changes, and a reader's own
  // choice survives everything else.
  // Held while the market is read, so the wait does not undo the reader's choice.
  const inDangerNow = isChopped && (setup.danger === "bottomTwo" || setup.danger === "nearCut");
  const goalDefault =
    view?.goalDefault ?? (awaitingMarket && inDangerNow ? "sure" : settings.goal.defaultGoal);
  useEffect(() => {
    setGoal(goalDefault);
    setAnnouncement(null);
  }, [goalDefault, playerId]);

  const changeGoal = useCallback((next: GoalKey) => {
    setAnnouncement(null);
    setGoal(next);
  }, []);

  // One event per ANSWER, not per render and not per goal switch: the
  // signature is the two priced bids for this player, so dragging a control
  // that does not move the number reports nothing. The toggle has its own
  // event, fired where the toggle lives.
  const reportedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!view) return;
    const signature = [
      playerId,
      view.leagueKind,
      view.ladder.bidsByGoal.value.dollars,
      view.ladder.bidsByGoal.sure.dollars,
    ].join("|");
    if (reportedRef.current === signature) return;
    reportedRef.current = signature;
    trackEvent("faab_result", {
      mode: "manual",
      league_kind: view.leagueKind,
      goal,
      ...analyticsBid(view.ladder, goal),
    });
  }, [view, goal, playerId]);

  // "No bid" is only true once the server has answered for this player.
  const answered = error !== null || (outlook !== null && outlook.playerId === playerId);
  // Nothing left to project is a different answer from a player nobody projects.
  const seasonOver =
    outlook !== null && outlook.playerId === playerId && outlook.weeksRemaining === 0;
  const unpriced =
    error ?? (defender ? (seasonOver ? DEFENDER_SEASON_OVER : DEFENDER_NO_PROJECTION) : null);

  // The rank and value estimate answers to the same league minimum.
  const fallbackCannotBid =
    fallback && budgetValid
      ? cannotBidSentence(isChopped ? platform.minBid : 0, Math.round(setup.remainingBudget))
      : null;

  // There is an upgrade to price and its market price is still on the way.
  const readingMarket = awaitingMarket && Boolean(manual?.marginal);
  const marketFailure =
    cellError !== null && view !== null && view.cannotBid === null
      ? `${NO_MARKET_PRICE} ${cellError}`
      : null;
  const retryingMarket = readingMarket && retriedMarket !== null && retriedMarket === cellKey;

  // The button goes once the price is in. Focus moves to the answer unless the
  // reader has already gone somewhere else.
  useEffect(() => {
    if (retriedMarket === null) return;
    if (retriedMarket !== cellKey) {
      setRetriedMarket(null);
      return;
    }
    if (marketPending || cellError !== null) return;
    if (document.activeElement === document.body) resultRef.current?.focus();
    setRetriedMarket(null);
  }, [retriedMarket, cellKey, marketPending, cellError]);

  // The one place a result or an error is announced from. The copies on screen
  // carry no live role of their own.
  const liveSummary = !player
    ? ""
    : refusal
      ? refusal
      : !budgetValid
      ? "Enter your remaining FAAB budget to see a bid."
      : hold === "failed"
        ? RESERVE_UNCHECKED
        : loading || hold === "checking"
        ? reading
        : readingMarket
        ? READING_MARKET
        : view
          ? [liveMessage(view, goal), marketFailure].filter(Boolean).join(" ")
          : fallbackCannotBid
            ? `Not enough FAAB left. ${fallbackCannotBid}`
            : fallback
            ? `Recommended bid ${fallback.lowBid} to ${fallback.highBid} FAAB.${error ? ` ${error}` : seasonOver ? ` ${SEASON_OVER}` : ""}`
            : answered
              ? (unpriced ?? UNPRICED)
              : "";

  // A copy message holds the region only until the answer changes. Left there,
  // it would silence the next bid, refusal or error. Keyed on the summary
  // alone, so setting the message does not clear it.
  useEffect(() => {
    setAnnouncement(null);
  }, [liveSummary]);

  return (
    // Named, because focus is moved here after "Try again".
    <div ref={resultRef} tabIndex={-1} role="group" aria-label="Bid result" className="space-y-3">
      <p className="sr-only" role="status" aria-live="polite">
        {announcement ?? liveSummary}
      </p>

      {(marketFailure !== null || retryingMarket) && (
        <div className="space-y-3 border-t border-line pt-6">
          <p className="text-base text-ink">{retryingMarket ? READING_MARKET : marketFailure}</p>
          {/* Stays mounted and focusable while the request runs. */}
          <button
            type="button"
            className="ss-btn min-h-11"
            aria-disabled={retryingMarket}
            onClick={() => {
              if (retryingMarket) return;
              setRetriedMarket(cellKey);
              setMarketAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      {!player ? (
        <EmptyState />
      ) : refusal ? (
        <p className="border-t border-line pt-6 text-base text-ink">{refusal}</p>
      ) : !budgetValid ? (
        <p className="border-t border-line pt-6 text-base text-ink-muted">
          Enter your remaining FAAB budget to see a bid.
        </p>
      ) : hold === "failed" || retrying ? (
        <div className="space-y-3 border-t border-line pt-6">
          <p className="text-base text-ink">{retrying ? reading : RESERVE_UNCHECKED}</p>
          {/* Stays mounted and focusable while the request runs. */}
          <button
            type="button"
            className="ss-btn min-h-11"
            aria-disabled={retrying}
            onClick={() => {
              if (retrying) return;
              setRetriedFor(playerId);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : retryingMarket ? null : loading || hold === "checking" || readingMarket ? (
        <p className="flex items-center gap-2 border-t border-line pt-6 text-base text-ink-muted">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" />
          {loading || hold === "checking" ? reading : READING_MARKET}
        </p>
      ) : view ? (
        <BidResult
          view={view}
          goal={goal}
          onGoalChange={changeGoal}
          onAnnounce={setAnnouncement}
        />
      ) : fallbackCannotBid ? (
        <p className="border-t border-line pt-6 text-base text-ink">
          Not enough FAAB left. {fallbackCannotBid}
        </p>
      ) : (
        <FallbackResult result={fallback} error={unpriced} seasonOver={seasonOver} />
      )}

      <p className="border-t border-line pt-3 text-base leading-normal text-ink-muted">
        <Info aria-hidden="true" className="mr-1.5 inline h-4 w-4 align-[-3px]" />
        {settings.copy.economyNotice}
      </p>
    </div>
  );
}

const DEFENDER_NO_PROJECTION =
  "No weekly projections are published for this defender right now, and no value source ranks defenders, so there is no bid to show.";

const SEASON_OVER =
  "The NFL regular season is over, so there are no weeks left to project. This is priced on ranking and market value, and there is no chance-to-win figure.";

const DEFENDER_SEASON_OVER =
  "The NFL regular season is over, so there are no weeks left to project. No value source ranks defenders, so there is no bid to show.";

const UNPRICED = "We could not price this player right now.";

const READING_MARKET = "Reading the market price for this situation.";

const NO_MARKET_PRICE =
  "We could not read a market price for this situation, so there is no chance-to-win figure here.";

const MARKET_UNREACHABLE = "We could not reach the server. Check your connection and try again.";

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/**
 * The original rank-and-value answer, still here for the cases the projection
 * path cannot cover: the offseason, a player nobody publishes weekly numbers
 * for, or a failed lookup. Showing the older, simpler number beats showing none.
 */
function FallbackResult({
  result,
  error,
  seasonOver,
}: {
  result: FaabResult | null;
  error: string | null;
  /** No weeks are left to project for anybody. */
  seasonOver: boolean;
}) {
  if (!result) {
    return (
      <p className="border-t border-line pt-6 text-base text-ink-muted">{error ?? UNPRICED}</p>
    );
  }

  return (
    <div className="band px-5 py-6 sm:px-7">
      <p className="ss-kicker flex items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
        Rough estimate, no projections available
      </p>
      <p className="ss-display mt-2 text-[clamp(48px,8vw,88px)] text-ink">
        {result.lowBid === result.highBid
          ? `${result.highBid} FAAB`
          : `${result.lowBid} to ${result.highBid} FAAB`}
      </p>
      <p className="mt-2 text-sm text-ink-subtle">
        {result.lowPct === result.highPct
          ? `${result.highPct}%`
          : `${result.lowPct}% to ${result.highPct}%`}{" "}
        of budget, {result.tierLabel.toLowerCase()}.
      </p>
      <p className="mt-3 text-base leading-normal text-ink">{result.explanation}</p>
      <p className="mt-3 text-base leading-normal text-ink-muted">
        {error
          ? error
          : seasonOver
            ? SEASON_OVER
            : "No weekly projections for this player right now, so this is priced on ranking and market value, and there is no chance-to-win figure."}
      </p>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex items-start gap-3 border-t border-line pt-6">
      <Sparkles aria-hidden="true" className="mt-1 h-5 w-5 shrink-0" />
      <div>
        <p className="ss-display text-[28px] text-ink">Pick a player to get a bid.</p>
        <p className="mt-2 text-base leading-normal text-ink-muted">
          Set your league type, size, budget and need above, then search a name.
        </p>
      </div>
    </div>
  );
}
