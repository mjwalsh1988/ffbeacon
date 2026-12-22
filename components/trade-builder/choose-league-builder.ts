import { TradeBuilder } from "@/components/trade-ideas/trade-builder";
import { LeagueTradeBuilder } from "./league-trade-builder";

/**
 * Which builder Trade Ideas renders, decided by cockpit.oneBuilder. Only an
 * explicit on picks the shared one: a missing switch keeps what the page
 * rendered before.
 */
export function leagueBuilderFor(oneBuilder: boolean | undefined) {
  return oneBuilder === true ? LeagueTradeBuilder : TradeBuilder;
}
