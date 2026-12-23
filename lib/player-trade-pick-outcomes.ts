/**
 * What the used picks in a short list of one player's trades became. The trades
 * come from different leagues, so this is one stored-row lookup per league shown
 * and never one per pick.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { loadPickOutcomes, type TradePickOutcomes } from "@/lib/pick-outcomes";
import type { PlayerTrade } from "@/lib/player-trades";

export async function loadPlayerTradePickOutcomes(
  admin: SupabaseClient<Database>,
  trades: PlayerTrade[],
): Promise<Map<string, TradePickOutcomes>> {
  const byLeague = new Map<string, PlayerTrade[]>();
  for (const trade of trades) {
    const list = byLeague.get(trade.leagueRowId);
    if (list) list.push(trade);
    else byLeague.set(trade.leagueRowId, [trade]);
  }
  const perLeague = await Promise.all(
    Array.from(byLeague, ([leagueRowId, group]) =>
      loadPickOutcomes(admin, {
        leagueRowId,
        trades: group.map((t) => ({
          sleeperTransactionId: t.transactionId,
          createdAtSleeper: t.createdAtSleeper,
          draftPicks: t.raw.draftPicks,
        })),
      }),
    ),
  );
  return new Map(perLeague.flatMap((outcomes) => [...outcomes]));
}
