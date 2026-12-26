/**
 * Cross-league trade lookup for a player.
 *
 * league_transactions has no player_id column: players live only as Sleeper-id
 * string keys inside the adds/drops jsonb. To find every trade across all
 * synced leagues that involves a player, we resolve the player to their Sleeper
 * id and key-match the jsonb. Everything here reads public-readable tables, so a
 * normal (anon) server client is enough for the lookup and the minimal display.
 * Signal Check GRADING (trades tab) reads service-role-only config and is layered
 * on top of this by the trades tab.
 *
 * Sleeper sends "0" as an empty roster-slot placeholder; those are stripped.
 *
 * ANONYMOUS BY DESIGN. These trades are shown on player pages and in the Beacon
 * Breakdown, which are public pages about a PLAYER rather than about anybody's
 * league. Somebody reading them has no relationship to the managers involved and
 * no reason to be told who they are, so the sides are numbered and no team name,
 * handle, or owner id leaves this module. Every other surface on the site names
 * both halves (see lib/team-label.ts); this one deliberately names neither.
 *
 * Do not add an owner field here. If a surface genuinely needs to name the
 * managers, it is a league view and should read them from the league loaders.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { isNflTeamCode } from "@/lib/nfl-teams";
import { resolveSleeperPlayers } from "@/lib/sleeper-player-lookup";

type AnySupabase =
  | SupabaseClient<Database>
  | Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

export type TradeAsset = {
  sleeperPlayerId: string;
  name: string;
  position: string | null;
  team: string | null;
  slug: string | null;
};

export type TradePick = {
  season: number;
  round: number;
  pickPosition: string | null;
  label: string;
  /** The roster the pick first belonged to, which names what it became. */
  originalRosterId: number | null;
};

export type TradeSide = {
  rosterId: number;
  /**
   * "Team 1", "Team 2", numbered within this trade only. Deliberately not a
   * team name and deliberately not stable across trades: two trades in the same
   * league can put the same manager on different numbers, which is the point.
   */
  sideLabel: string;
  players: TradeAsset[];
  picks: TradePick[];
};

export type PlayerTrade = {
  transactionId: string;
  leagueRowId: string;
  sleeperLeagueId: string | null;
  leagueName: string | null;
  formatDisplay: string | null;
  season: number | null;
  week: number | null;
  createdAtSleeper: string | null;
  sides: TradeSide[];
  isTwoTeam: boolean;
  /** Roster that received the focus player, for highlighting. */
  focusRosterId: number | null;
  raw: {
    adds: Record<string, number>;
    drops: Record<string, number>;
    draftPicks: unknown[];
  };
};

const ORDINAL = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];

function pickLabel(season: number, round: number, position: string | null): string {
  const rd = ORDINAL[round] ?? `R${round}`;
  return position ? `${season} ${rd} (${position})` : `${season} ${rd}`;
}

function toInt(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Every trade across all leagues that includes the given Sleeper player id,
 * newest first. `limit` caps the number of trades returned.
 *
 * Throws when a read fails. An empty list means there are no trades, and the
 * cached wrapper (lib/player-profile-cache.ts) must never store a failure as one.
 */
export async function findPlayerTrades(
  supabase: AnySupabase,
  sleeperId: string,
  opts: { limit?: number } = {},
): Promise<PlayerTrade[]> {
  const db = supabase as SupabaseClient<Database>;
  const limit = Math.min(opts.limit ?? 50, 100);
  if (!/^\d+$/.test(sleeperId) && !isNflTeamCode(sleeperId)) return [];

  // adds/drops are jsonb maps keyed by the Sleeper player id; a row involves the
  // player when the key exists (its value is the receiving/leaving roster id).
  // We go through the find_player_trade_transactions RPC (migration 0143) whose
  // `adds ? id OR drops ? id` predicate is served by the jsonb_ops GIN indexes,
  // instead of the old `adds->>"id" is not null` expression filter that forced a
  // seq scan. The RPC already filters type='trade', orders newest-first, and caps
  // the limit. sleeperId is validated above: digits or an exact team code.
  const { data: txRows, error: txError } = await db.rpc("find_player_trade_transactions", {
    p_sleeper_id: sleeperId,
    p_limit: limit,
  });
  if (txError) throw new Error(`player trades read failed: ${txError.message}`);

  const trades = txRows ?? [];
  if (trades.length === 0) return [];

  const leagueIds = Array.from(new Set(trades.map((t) => t.league_id)));

  // Batch-load league metadata and player names for every league and player
  // referenced across the returned trades.
  //
  // league_users is NOT read here, and that is the whole privacy control: a
  // manager's name cannot leak onto a public player page through a field that
  // was never fetched. See the module header.
  const { data: leagueRows, error: leagueError } = await db
    .from("leagues")
    .select("id, sleeper_league_id, name, season, format_config_id")
    .in("id", leagueIds);
  if (leagueError) throw new Error(`trade leagues read failed: ${leagueError.message}`);

  const leagueById = new Map(
    (leagueRows ?? []).map((l) => [
      l.id,
      l as {
        id: string;
        sleeper_league_id: string | null;
        name: string | null;
        season: number | null;
        format_config_id: string | null;
      },
    ]),
  );

  // League format display, shown on the minimal sidebar trade cards.
  const formatIds = Array.from(
    new Set((leagueRows ?? []).map((l) => l.format_config_id).filter((id): id is string => Boolean(id))),
  );
  const formatById = new Map<string, string>();
  if (formatIds.length > 0) {
    const { data: fmts, error: fmtError } = await db
      .from("format_configs")
      .select("id, display_name")
      .in("id", formatIds);
    if (fmtError) throw new Error(`trade formats read failed: ${fmtError.message}`);
    for (const f of fmts ?? []) formatById.set(f.id, f.display_name);
  }

  // Resolve every referenced Sleeper player id to a name/position/team/slug.
  const allSleeperIds = new Set<string>();
  for (const t of trades) {
    for (const map of [t.adds, t.drops]) {
      if (map && typeof map === "object") {
        for (const id of Object.keys(map)) if (id && id !== "0") allSleeperIds.add(id);
      }
    }
  }
  const playerLookup = await resolveSleeperPlayers(supabase, Array.from(allSleeperIds), {
    throwOnError: true,
  });

  const asset = (sleeperPlayerId: string): TradeAsset => {
    const p = playerLookup[sleeperPlayerId];
    return {
      sleeperPlayerId,
      name: p?.name ?? `Player ${sleeperPlayerId}`,
      position: p?.position ?? null,
      team: p?.team ?? null,
      slug: p?.slug ?? null,
    };
  };

  const out: PlayerTrade[] = [];
  for (const t of trades) {
    const adds = (t.adds as Record<string, number> | null) ?? {};
    const drops = (t.drops as Record<string, number> | null) ?? {};
    const draftPicks = Array.isArray(t.draft_picks) ? (t.draft_picks as unknown[]) : [];
    // Group received players (adds) and received picks (owner_id) by roster.
    // The roster id is kept because the caller needs it to match the two halves
    // of a trade to each other; it is never shown.
    const sideMap = new Map<number, TradeSide>();
    const ensureSide = (rosterId: number): TradeSide => {
      let s = sideMap.get(rosterId);
      if (!s) {
        s = { rosterId, sideLabel: "", players: [], picks: [] };
        sideMap.set(rosterId, s);
      }
      return s;
    };

    for (const [pid, rosterId] of Object.entries(adds)) {
      if (!pid || pid === "0") continue;
      const rid = toInt(rosterId);
      if (rid == null) continue;
      ensureSide(rid).players.push(asset(pid));
    }

    for (const raw of draftPicks) {
      if (!raw || typeof raw !== "object") continue;
      const p = raw as Record<string, unknown>;
      const ownerId = toInt(p.owner_id);
      const season = toInt(p.season);
      const round = toInt(p.round);
      if (ownerId == null || season == null || round == null) continue;
      const position = typeof p.pick_position === "string" ? p.pick_position : null;
      ensureSide(ownerId).picks.push({
        season,
        round,
        pickPosition: position,
        label: pickLabel(season, round, position),
        originalRosterId: toInt(p.roster_id ?? p.previous_owner_id),
      });
    }

    // Numbered after sorting, so the same trade reads the same way on every
    // load without the number meaning anything outside this one trade.
    const sides = Array.from(sideMap.values())
      .sort((a, b) => a.rosterId - b.rosterId)
      .map((side, i) => ({ ...side, sideLabel: `Team ${i + 1}` }));
    const focusRosterId = toInt(adds[sleeperId]);
    const league = leagueById.get(t.league_id);

    out.push({
      transactionId: t.sleeper_transaction_id,
      leagueRowId: t.league_id,
      sleeperLeagueId: league?.sleeper_league_id ?? null,
      leagueName: league?.name ?? null,
      formatDisplay: league?.format_config_id ? formatById.get(league.format_config_id) ?? null : null,
      season: t.season ?? league?.season ?? null,
      week: t.week ?? null,
      createdAtSleeper: t.created_at_sleeper ?? null,
      sides,
      isTwoTeam: sides.length === 2,
      focusRosterId: focusRosterId ?? null,
      raw: { adds, drops, draftPicks },
    });
  }

  return out;
}
