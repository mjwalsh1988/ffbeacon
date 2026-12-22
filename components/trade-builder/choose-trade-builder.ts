import { SignalCheckWorkspace } from "@/app/tools/trade-calculator/signal-check-workspace";
import { TradeBuilder } from "@/components/trade-ideas/trade-builder";
import { LeagueTradeBuilder } from "./league-trade-builder";
import { OpenTradeWorkspace } from "./open-trade-workspace";

/**
 * Which builder a page renders, decided by cockpit.oneBuilder. Only an explicit
 * on picks the shared one: a missing switch keeps what the page rendered before.
 */
export function openWorkspaceFor(oneBuilder: boolean | undefined) {
  return oneBuilder === true ? OpenTradeWorkspace : SignalCheckWorkspace;
}

export function leagueBuilderFor(oneBuilder: boolean | undefined) {
  return oneBuilder === true ? LeagueTradeBuilder : TradeBuilder;
}
