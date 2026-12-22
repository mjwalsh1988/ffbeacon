/**
 * The season gate for one stored league, from the values both the trade finder
 * (lib/trade-finder-data.ts) and the Team Blueprint fingerprint
 * (lib/league-blueprint/cache.ts) hold, so the two cannot disagree. Pure.
 */

import { choppedOutWeek } from "@/lib/chopped/team-state";
import { eliminatedWeek, isChoppedLeague } from "@/lib/chopped/league";
import { categorizeLeague } from "@/lib/league-category";
import { resolveLeagueOutcome } from "@/lib/league-season/phase";
import type { SleeperLeague } from "@/lib/sleeper";
import { tradeSeasonGate, type TradeSeasonGate } from "./season-gate";
import { tradeLeagueKindOf } from "./types";

export function leagueTradeGate(input: {
  sleeperLeague: SleeperLeague;
  status: string | null;
  isDynasty: boolean;
  rosters: ReadonlyArray<{ sleeperRosterId: number; eliminated: unknown }>;
  myRosterId: number | null;
  /** The NFL week now, never clamped to the regular season. */
  week: number;
}): { gate: TradeSeasonGate; seasonComplete: boolean } {
  const league = input.sleeperLeague;
  const settings = (league.settings ?? null) as Record<string, unknown> | null;
  const outcomeRosters = input.rosters.map((r) => ({
    sleeperRosterId: r.sleeperRosterId,
    settings: { eliminated: r.eliminated },
  }));
  const outWeeks = outcomeRosters.map((r) => eliminatedWeek(r.settings));
  const myIndex = outcomeRosters.findIndex((r) => r.sleeperRosterId === input.myRosterId);
  const seasonComplete =
    resolveLeagueOutcome({
      status: input.status,
      settings,
      winnersBracket: (league as unknown as { brackets?: { winners?: unknown } }).brackets?.winners,
      rosters: outcomeRosters,
    }).phase === "complete";
  const gate = tradeSeasonGate({
    outWeek: choppedOutWeek(isChoppedLeague(settings, outWeeks), outWeeks[myIndex]),
    carriesOver:
      tradeLeagueKindOf(categorizeLeague(league), input.isDynasty) === "dynasty" ||
      Number(settings?.type) === 1,
    complete: seasonComplete,
    week: input.week,
    tradeDeadline: settings?.trade_deadline,
  });
  return { gate, seasonComplete };
}
