/**
 * Trades tab: every trade across all synced leagues that includes this player,
 * each rendered with its FULL Signal Check grade (verdict, value margin,
 * confidence, trade shape, plain-language read) via the same pipeline the League
 * Pulse transactions feed uses. Trades are grouped by league and graded once per
 * league (analyzeLeagueTrades grades two-team trades). A trade that cannot be
 * graded (not two-team, unmatched player, picks in a redraft format) falls back
 * to the minimal what-for-what card so nothing is dropped.
 *
 * Note: each trade is graded in ITS OWN league's format (that is the format the
 * trade actually happened in), not the profile's global header format. Values are
 * always FF Beacon, as for in-league transactions.
 * Async server component.
 */

import { ArrowLeftRight, AlertTriangle } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/server";
import { PageBody } from "@/components/app-shell/page-body";
import { Panel } from "@/components/dashboard-panel";
import { SignalCheckTradeCard } from "@/components/signal-check-trade-card";
import { MiniTrade } from "@/components/player-profile/mini-trade";
import { type PlayerTrade } from "@/lib/player-trades";
import { findPlayerTradesCached } from "@/lib/player-profile-cache";
import { analyzeLeagueTrades, type LeagueTradeSignalCheck } from "@/lib/league-signal-check";
import type { SleeperLeague } from "@/lib/sleeper";
import { loadPickOutcomes, type TradePickOutcomes } from "@/lib/pick-outcomes";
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
    const admin = createAdminClient();

    // Cached lookup (public tables only). The Signal Check grading below reads
    // service-role config per request and stays uncached.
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

    // Group by league so each league is graded in a single batched pass.
    const byLeague = new Map<string, PlayerTrade[]>();
    for (const t of trades) {
      const list = byLeague.get(t.leagueRowId);
      if (list) list.push(t);
      else byLeague.set(t.leagueRowId, [t]);
    }

    // Raw Sleeper league objects (leagues.metadata) drive format derivation.
    const { data: leagueRows, error: leagueError } = await admin
      .from("leagues")
      .select("id, metadata")
      .in("id", Array.from(byLeague.keys()));
    if (leagueError) throw new Error(`leagues read failed: ${leagueError.message}`);
    const metaById = new Map((leagueRows ?? []).map((l) => [l.id, l.metadata]));

    // Grade every league group. A single failing league never blocks the others.
    const graded = new Map<string, LeagueTradeSignalCheck>();
    const pickOutcomes = new Map<string, TradePickOutcomes>();
    const failedLeagues = new Set<string>();
    await Promise.all(
      Array.from(byLeague.entries()).map(async ([leagueRowId, group]) => {
        const meta = metaById.get(leagueRowId);
        if (!meta) return;
        const rosterLabels: Record<number, string> = {};
        // Numbered, never named. Signal Check prints these labels on the graded
        // card, and this page is public and about a player, so the managers stay
        // anonymous here even though the same card names them inside a league.
        for (const t of group) {
          for (const s of t.sides) rosterLabels[s.rosterId] = s.sideLabel;
        }
        try {
          const analysis = await analyzeLeagueTrades(admin, {
            sleeperLeague: meta as unknown as SleeperLeague,
            trades: group.map((t) => ({
              sleeperTransactionId: t.transactionId,
              adds: t.raw.adds,
              draftPicks: t.raw.draftPicks,
              createdAtSleeper: t.createdAtSleeper,
            })),
            rosterLabels,
            leagueRowId,
          });
          for (const [txId, view] of analysis.results) graded.set(txId, view);
        } catch (err) {
          failedLeagues.add(leagueRowId);
          console.error("[player trades] league grade failed", leagueRowId, err);
        }
        // Graded or not, a used pick says what it became. It reports its own
        // failed reads in words and never throws.
        const outcomes = await loadPickOutcomes(admin, {
          leagueRowId,
          trades: group.map((t) => ({
            sleeperTransactionId: t.transactionId,
            createdAtSleeper: t.createdAtSleeper,
            draftPicks: t.raw.draftPicks,
          })),
        });
        for (const [txId, map] of outcomes) pickOutcomes.set(txId, map);
      }),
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
            {trades.map((t) => {
              const view = graded.get(t.transactionId);
              return (
                <li key={`${t.leagueRowId}-${t.transactionId}`}>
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
                      sleeperLeagueId={t.sleeperLeagueId ?? ""}
                      sleeperTransactionId={t.transactionId}
                      week={t.week}
                      createdAtSleeper={t.createdAtSleeper}
                      status={null}
                      startup={view.startup}
                      pickOutcomes={pickOutcomes.get(t.transactionId)}
                      noOutcomeLinks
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
        <div
          role="alert"
          className="flex items-start gap-3 border-l-2 border-flare-ink pl-4 text-sm text-signal-danger"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
          <p>We could not load trades for this player right now. Please try again shortly.</p>
        </div>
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
