/**
 * Trades tab: every trade across all synced leagues that includes this player,
 * each rendered with its FULL Signal Check grade (verdict, value margin,
 * confidence, trade shape, plain-language read) via the same pipeline the League
 * Pulse transactions feed uses. The grading and its short cache are in
 * lib/player-trade-grades.ts. A trade that cannot be
 * graded (not two-team, unmatched player, picks in a redraft format) falls back
 * to the minimal what-for-what card so nothing is dropped.
 *
 * Note: each trade is graded in ITS OWN league's format (that is the format the
 * trade actually happened in), not the profile's global header format. Values are
 * always FF Beacon, as for in-league transactions.
 *
 * ANONYMOUS. No league id or transaction id reaches the page, keys and element
 * ids included: either one leads to the managers' names.
 * Async server component.
 */

import { ArrowLeftRight, AlertTriangle } from "lucide-react";
import { PageBody } from "@/components/app-shell/page-body";
import { Panel } from "@/components/dashboard-panel";
import { SignalCheckTradeCard } from "@/components/signal-check-trade-card";
import { MiniTrade } from "@/components/player-profile/mini-trade";
import { findPlayerTradesCached } from "@/lib/player-profile-cache";
import { loadPlayerTradeGradesCached } from "@/lib/player-trade-grades";
import { formatEastern } from "@/lib/datetime";
import { DecisionValuesNotice } from "@/components/decision-values-notice";
import { loadDecisionValuesNames } from "@/lib/decision-values-names";
import type { PlayerContext, PlayerRow } from "@/lib/player-profile";

function Shell({ children }: { children: React.ReactNode }) {
  return <PageBody>{children}</PageBody>;
}

export async function TradesTab({
  player,
  sleeperId,
  context,
  source,
}: {
  /** The `source` address parameter, for the grading notice. */
  source?: string;
  player: PlayerRow;
  sleeperId: string | null;
  context: PlayerContext;
}) {
  void player;
  void context;

  if (!sleeperId) {
    return (
      <Shell>
        <Panel eyebrow="Market" title="Trades">
          <EmptyState message="We could not resolve this player to a Sleeper id, so trades cannot be looked up." />
        </Panel>
      </Shell>
    );
  }

  try {
    // Cached lookup (public tables only).
    const trades = await findPlayerTradesCached(sleeperId, 30);
    if (trades.length === 0) {
      return (
        <Shell>
          <Panel eyebrow="Market" title="Trades">
            <EmptyState message="No trades in our system include this player yet." />
          </Panel>
        </Shell>
      );
    }

    const { graded, pickOutcomes, failedLeagues } = await loadPlayerTradeGradesCached(
      sleeperId,
      trades,
    );

    const gradedCount = trades.filter((t) => graded.has(t.transactionId)).length;
    const decisionNames = gradedCount > 0 ? await loadDecisionValuesNames(source) : null;

    return (
      <Shell>
        <Panel
          eyebrow="Market"
          title="Trades across the ecosystem"
          helper={
            gradedCount > 0
              ? "Each trade is graded by Signal Check in its own league's format using FF Beacon values."
              : "Trades involving this player from every synced league."
          }
          bodyClassName="p-0"
        >
          <ol className="space-y-8" role="list" aria-label={`Trades involving this player`}>
            {trades.map((t, i) => {
              const view = graded.get(t.transactionId);
              return (
                // Position, never the trade's ids (see the header).
                <li key={i}>
                  {/* Format and season only. Naming the league would put the
                      managers back on the page by another route. */}
                  <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed text-ink-subtle">
                    <span className="font-medium text-ink-muted">
                      {t.formatDisplay ?? "Unmatched format"}
                    </span>
                    {t.season != null && <span>{t.season} season</span>}
                  </div>
                  {view ? (
                    <SignalCheckTradeCard
                      view={view.view}
                      assetMeta={view.assetMeta}
                      anonymousId={`player-trade-${i + 1}`}
                      week={t.week}
                      createdAtSleeper={t.createdAtSleeper}
                      status={null}
                      startup={view.startup}
                      pickOutcomes={pickOutcomes.get(t.transactionId)}
                    />
                  ) : (
                    <div>
                      <p className="mb-2 flex items-center gap-2 text-xs font-medium text-ink-subtle">
                        <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                        {failedLeagues.has(t.leagueRowId)
                          ? "We could not load the grade for this trade"
                          : `Full grade unavailable for this trade${t.isTwoTeam ? "" : " (not a two-team trade)"}`}
                        {t.createdAtSleeper ? `, ${formatEastern(t.createdAtSleeper)}` : ""}
                      </p>
                      <MiniTrade
                        trade={t}
                        focusSleeperId={sleeperId}
                        nowMs={Date.now()}
                        pickOutcomes={pickOutcomes.get(t.transactionId)}
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {decisionNames ? <DecisionValuesNotice {...decisionNames} className="mt-6" /> : null}
        </Panel>
      </Shell>
    );
  } catch (err) {
    console.error("[player trades] tab failed", err);
    return (
      <Shell>
        <Panel eyebrow="Market" title="Trades">
          <div
            role="alert"
            className="flex items-start gap-3 border-l-2 border-flare-ink pl-4 text-sm text-signal-danger"
          >
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <p>We could not load trades for this player right now. Please try again shortly.</p>
          </div>
        </Panel>
      </Shell>
    );
  }
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-3 py-12">
      <ArrowLeftRight aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-ink" />
      <p className="text-sm leading-relaxed text-ink-muted">{message}</p>
    </div>
  );
}
