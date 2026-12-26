/**
 * What a used draft pick became, for the trade cards.
 *
 * A trade keeps showing and grading the pick that moved. Once that pick's draft
 * has happened, the reader also wants to know where it ended up: the player the
 * receiving team drafted with it, or what that team got when it traded the pick
 * on. Only stored rows are read (league_drafts, draft_selections,
 * league_transactions, players). No Sleeper request and no sync.
 *
 * A league is a new row each season, and a pick traded in one season is drafted
 * (and often traded again) in a later one, so the lookup follows
 * previous_league_id across the stored rows.
 *
 * A failed read is never "no result": it has its own sentence, and nothing here
 * caches it. A caller that caches the outcomes (lib/player-trade-grades.ts)
 * must not store a result that holds a failed read.
 *
 * draft_selections is service role only, so callers pass the admin client.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { fetchAllRows, fetchAllRowsInChunks } from "@/lib/supabase/fetch-all";
import { resolveSleeperPlayers } from "@/lib/sleeper-player-lookup";
import { normalizeDraftPicks } from "@/lib/sleeper-draft-picks";
import { isPickSeasonSpent } from "@/lib/league-pick-position";
import { currentNflSeason } from "@/lib/nfl-season";
import { ROOKIE_DRAFT_MAX_ROUNDS } from "@/lib/on-the-clock/draft-derive";
import { leaguePath } from "@/lib/league-links";

/** Rows per page of the transactions feed, so a link can name the right page. */
export const TRANSACTIONS_PAGE_SIZE = 25;

/** Seasons walked forward or back to find the league row that held a draft. */
const MAX_SEASON_HOPS = 6;

export type OutcomePlayer = {
  name: string;
  position: string | null;
  team: string | null;
  slug: string | null;
  sleeperId: string | null;
};

export type PickOutcome =
  | { kind: "drafted"; player: OutcomePlayer }
  | {
      kind: "traded";
      tradedAt: string | null;
      href: string;
      players: OutcomePlayer[];
      picks: string[];
      faab: number;
    }
  | { kind: "unknown"; reason: "no-result" | "no-trade-record" | "read-failed" };

/** Outcomes for one trade, keyed by pickOutcomeKey. Only used picks appear. */
export type TradePickOutcomes = Map<string, PickOutcome>;

export function pickOutcomeKey(
  season: number,
  round: number,
  originalRosterId: number,
  ownerRosterId: number,
): string {
  return `${season}:${round}:${originalRosterId}:${ownerRosterId}`;
}

type MovedPick = {
  season: number;
  round: number;
  original: number;
  owner: number;
  previousOwner: number | null;
};

function movedPicks(raw: unknown): MovedPick[] {
  const out: MovedPick[] = [];
  for (const item of normalizeDraftPicks(raw)) {
    if (!item || typeof item !== "object") continue;
    const p = item as Record<string, unknown>;
    const season = Number(p.season);
    const round = Number(p.round);
    const owner = Number(p.owner_id);
    const previousOwner = p.previous_owner_id == null ? null : Number(p.previous_owner_id);
    const original = Number(p.roster_id ?? p.previous_owner_id);
    if (![season, round, owner, original].every((n) => Number.isInteger(n) && n > 0)) continue;
    out.push({ season, round, original, owner, previousOwner });
  }
  return out;
}

/**
 * Used beyond doubt from the calendar alone, for when no league row can say:
 * an earlier season, or this one once the NFL season is under way.
 */
function certainlyUsed(season: number, now: Date): boolean {
  const current = Number(currentNflSeason());
  if (season < current) return true;
  return season === current && (now.getMonth() >= 8 || now.getMonth() < 2);
}

type LeagueSeason = {
  id: string;
  sleeperLeagueId: string;
  season: number;
  status: string | null;
  previousId: string | null;
};

const LEAGUE_COLUMNS = "id, sleeper_league_id, season, status, previous:metadata->>previous_league_id";

function toLeagueSeason(row: {
  id: string;
  sleeper_league_id: string;
  season: string | number;
  status: string | null;
  previous: unknown;
}): LeagueSeason {
  return {
    id: row.id,
    sleeperLeagueId: row.sleeper_league_id,
    season: Number(row.season),
    status: row.status,
    previousId: typeof row.previous === "string" && row.previous !== "0" ? row.previous : null,
  };
}

/** This league's stored rows from the earliest pick season to the latest. */
async function loadLeagueChain(
  db: SupabaseClient<Database>,
  leagueRowId: string,
  minSeason: number,
  maxSeason: number,
): Promise<LeagueSeason[]> {
  const own = await db.from("leagues").select(LEAGUE_COLUMNS).eq("id", leagueRowId).maybeSingle();
  if (own.error) throw new Error(`leagues read failed: ${own.error.message}`);
  if (!own.data) return [];
  const start = toLeagueSeason(own.data as unknown as Parameters<typeof toLeagueSeason>[0]);
  const chain = [start];

  let newest = start;
  for (let hop = 0; hop < MAX_SEASON_HOPS && newest.season < maxSeason; hop += 1) {
    const next = await db
      .from("leagues")
      .select(LEAGUE_COLUMNS)
      .eq("metadata->>previous_league_id", newest.sleeperLeagueId)
      .order("sleeper_league_id", { ascending: true })
      .limit(1);
    if (next.error) throw new Error(`leagues read failed: ${next.error.message}`);
    if (!next.data?.length) break;
    newest = toLeagueSeason(next.data[0] as unknown as Parameters<typeof toLeagueSeason>[0]);
    chain.push(newest);
  }

  let oldest = start;
  for (let hop = 0; hop < MAX_SEASON_HOPS && oldest.season > minSeason; hop += 1) {
    if (!oldest.previousId) break;
    const prev = await db
      .from("leagues")
      .select(LEAGUE_COLUMNS)
      .eq("sleeper_league_id", oldest.previousId)
      .maybeSingle();
    if (prev.error) throw new Error(`leagues read failed: ${prev.error.message}`);
    if (!prev.data) break;
    oldest = toLeagueSeason(prev.data as unknown as Parameters<typeof toLeagueSeason>[0]);
    chain.push(oldest);
  }
  return chain;
}

type Draft = {
  leagueRowId: string;
  draftId: string;
  season: number;
  status: string;
  type: string;
  rounds: number;
  startedAt: string;
  lastPickedMs: number | null;
  seatByRoster: Map<number, number>;
};

function latestDraft(drafts: Draft[]): Draft | null {
  return (
    [...drafts].sort(
      (a, b) => b.startedAt.localeCompare(a.startedAt) || b.draftId.localeCompare(a.draftId),
    )[0] ?? null
  );
}

/**
 * The draft a pick belongs to, and the last moment a later trade can still mean
 * that same draft's pick.
 *
 * A season that ran both a startup and a rookie draft uses the startup index's
 * rule (lib/league-startup-picks.ts): a round past the rookie draft is a startup
 * pick, and otherwise a pick traded by the startup's last pick is a startup pick
 * and one traded after it is a rookie pick. With no trade time or no last pick
 * time we cannot say which, so no draft is named.
 */
function draftForPick(
  drafts: Draft[],
  round: number,
  tradedAt: string | null,
): { draft: Draft | null; until: number | null; ambiguous: boolean } {
  const sized = drafts.filter((d) => d.rounds >= round);
  // An auction assigns no seats, so it never decides between the other two.
  const seated = sized.filter((d) => d.type !== "auction");
  const pool = seated.length > 0 ? seated : sized;
  const rookies = pool.filter((d) => d.rounds <= ROOKIE_DRAFT_MAX_ROUNDS);
  const startup = latestDraft(pool.filter((d) => d.rounds > ROOKIE_DRAFT_MAX_ROUNDS));
  if (rookies.length === 0 || !startup) {
    return { draft: latestDraft(pool.length > 0 ? pool : drafts), until: null, ambiguous: false };
  }
  const traded = tradedAt ? Date.parse(tradedAt) : NaN;
  const finished = startup.lastPickedMs;
  if (finished === null || !Number.isFinite(traded)) {
    return { draft: null, until: null, ambiguous: true };
  }
  return traded <= finished
    ? { draft: startup, until: finished, ambiguous: false }
    : { draft: latestDraft(rookies), until: null, ambiguous: false };
}

async function loadDrafts(
  db: SupabaseClient<Database>,
  leagueRowIds: string[],
): Promise<Draft[]> {
  const rows = await fetchAllRows("pick outcome drafts", (from, to) =>
    db
      .from("league_drafts")
      .select(
        "league_id, sleeper_draft_id, season, status, type, settings, start_time, slot_to_roster_id, last_picked:metadata->>last_picked",
      )
      .in("league_id", leagueRowIds)
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.map((row) => {
    const seatByRoster = new Map<number, number>();
    for (const [seat, roster] of Object.entries(
      (row.slot_to_roster_id ?? {}) as Record<string, unknown>,
    )) {
      if (Number(seat) > 0 && Number(roster) > 0) seatByRoster.set(Number(roster), Number(seat));
    }
    return {
      leagueRowId: row.league_id,
      draftId: row.sleeper_draft_id,
      season: Number(row.season),
      status: (row.status ?? "").toLowerCase(),
      type: (row.type ?? "").toLowerCase(),
      rounds: Number((row.settings as Record<string, unknown> | null)?.rounds ?? 0),
      startedAt: row.start_time ?? "",
      lastPickedMs: Number(row.last_picked) > 0 ? Number(row.last_picked) : null,
      seatByRoster,
    };
  });
}

type StoredTrade = {
  leagueRowId: string;
  transactionId: string;
  status: string;
  createdAt: string | null;
  adds: Record<string, unknown>;
  picks: MovedPick[];
  waiverBudget: Array<{ receiver?: unknown; amount?: unknown }>;
};

/** Every stored trade of these leagues, in the order the feed lists them. */
async function loadTrades(
  db: SupabaseClient<Database>,
  leagueRowIds: string[],
): Promise<StoredTrade[]> {
  const rows = await fetchAllRows("pick outcome trades", (from, to) =>
    db
      .from("league_transactions")
      .select("league_id, sleeper_transaction_id, status, created_at_sleeper, adds, draft_picks, waiver_budget")
      .in("league_id", leagueRowIds)
      .eq("type", "trade")
      .order("created_at_sleeper", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return rows.map((row) => ({
    leagueRowId: row.league_id,
    transactionId: row.sleeper_transaction_id,
    status: (row.status ?? "").toLowerCase(),
    createdAt: row.created_at_sleeper,
    adds: (row.adds ?? {}) as Record<string, unknown>,
    picks: movedPicks(row.draft_picks),
    waiverBudget: Array.isArray(row.waiver_budget)
      ? (row.waiver_budget as StoredTrade["waiverBudget"])
      : [],
  }));
}

/** The first completed trade after `after` in which the team sends this pick on. */
function nextHop(
  trades: StoredTrade[],
  pick: MovedPick,
  after: string | null,
  until: number | null,
): StoredTrade | null {
  if (!after) return null;
  const since = Date.parse(after);
  let found: StoredTrade | null = null;
  for (const t of trades) {
    if (t.status !== "complete" || !t.createdAt || !(Date.parse(t.createdAt) > since)) continue;
    // Past the startup, the same season and round names the rookie draft's pick.
    if (until !== null && Date.parse(t.createdAt) > until) continue;
    const sends = t.picks.some(
      (p) =>
        p.season === pick.season &&
        p.round === pick.round &&
        p.original === pick.original &&
        p.previousOwner === pick.owner &&
        p.owner !== pick.owner,
    );
    if (sends && (!found || Date.parse(t.createdAt) < Date.parse(found.createdAt!))) found = t;
  }
  return found;
}

function ordinal(n: number): string {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? 0 : n % 10;
  return `${n}${tail === 1 ? "st" : tail === 2 ? "nd" : tail === 3 ? "rd" : "th"}`;
}

export async function loadPickOutcomes(
  admin: SupabaseClient<Database>,
  params: {
    leagueRowId: string;
    trades: Array<{
      sleeperTransactionId: string;
      createdAtSleeper: string | null;
      draftPicks: unknown;
    }>;
    /** Trades on the page being drawn, which a link can reach without a load. */
    onPageIds?: ReadonlySet<string>;
    now?: Date;
  },
): Promise<Map<string, TradePickOutcomes>> {
  const out = new Map<string, TradePickOutcomes>();
  const now = params.now ?? new Date();
  const current = Number(currentNflSeason());
  const candidates = params.trades.flatMap((trade) =>
    movedPicks(trade.draftPicks)
      .filter((pick) => pick.season <= current)
      .map((pick) => ({ trade, pick })),
  );
  if (candidates.length === 0) return out;

  const put = (txId: string, pick: MovedPick, outcome: PickOutcome) => {
    let map = out.get(txId);
    if (!map) out.set(txId, (map = new Map()));
    map.set(pickOutcomeKey(pick.season, pick.round, pick.original, pick.owner), outcome);
  };
  const failed: PickOutcome = { kind: "unknown", reason: "read-failed" };
  const read = async <T>(work: () => Promise<T>): Promise<T | null> => {
    try {
      return await work();
    } catch (err) {
      console.error("[pick-outcomes] read failed", params.leagueRowId, err);
      return null;
    }
  };

  const seasons = candidates.map((c) => c.pick.season);
  const chain = await read(() =>
    loadLeagueChain(admin, params.leagueRowId, Math.min(...seasons), Math.max(...seasons)),
  );
  const ids = chain?.map((l) => l.id) ?? [];
  const [drafts, trades] = chain
    ? await Promise.all([
        read(() => loadDrafts(admin, ids)),
        read(() => loadTrades(admin, ids)),
      ])
    : [null, null];

  const used: Array<(typeof candidates)[number] & { draft: Draft | null; hop: StoredTrade | null }> =
    [];
  for (const candidate of candidates) {
    const { pick, trade } = candidate;
    const league = chain?.find((l) => l.season === pick.season) ?? null;
    const { draft, until, ambiguous } =
      league && drafts
        ? draftForPick(
            drafts.filter((d) => d.leagueRowId === league.id && d.season === pick.season),
            pick.round,
            trade.createdAtSleeper,
          )
        : { draft: null, until: null, ambiguous: false };
    // A draft that is scheduled or running has not spent the pick, whatever the
    // league's own status says.
    const spent = league
      ? draft?.status === "complete" ||
        (isPickSeasonSpent(pick.season, league) &&
          league.status !== "drafting" &&
          !["pre_draft", "drafting", "paused"].includes(draft?.status ?? ""))
      : certainlyUsed(pick.season, now);
    if (!spent) continue;
    used.push({
      ...candidate,
      draft: draft?.status === "complete" ? draft : null,
      hop: trades && !ambiguous ? nextHop(trades, pick, trade.createdAtSleeper, until) : null,
    });
  }
  if (used.length === 0) return out;

  const draftIds = [...new Set(used.flatMap((u) => (!u.hop && u.draft ? [u.draft.draftId] : [])))];
  const selections = await read(async () =>
    draftIds.length === 0
      ? []
      : fetchAllRows("pick outcome selections", (from, to) =>
          admin
            .from("draft_selections")
            .select("sleeper_draft_id, round, draft_slot, roster_id, player_id")
            .in("sleeper_draft_id", draftIds)
            .in("round", [...new Set(used.map((u) => u.pick.round))])
            .order("sleeper_draft_id", { ascending: true })
            .order("pick_no", { ascending: true })
            .range(from, to),
        ),
  );
  const selectionFor = (u: (typeof used)[number]) => {
    const draft = u.draft;
    // An auction has no slot that a traded pick maps onto.
    if (!draft || draft.type === "auction") return null;
    const seat = draft.seatByRoster.get(u.pick.original);
    return (
      selections?.find(
        (s) =>
          s.sleeper_draft_id === draft.draftId && s.round === u.pick.round && s.draft_slot === seat,
      ) ?? null
    );
  };

  const playerIds = [
    ...new Set(
      used.flatMap((u) => {
        const id = u.hop ? null : selectionFor(u)?.player_id;
        return id ? [id] : [];
      }),
    ),
  ];
  const drafted = await read(async () =>
    fetchAllRowsInChunks("pick outcome players", playerIds, (chunk, from, to) =>
      admin
        .from("players")
        .select("id, slug, full_name, first_name, last_name, position, team, external_ids")
        .in("id", chunk)
        .order("id", { ascending: true })
        .range(from, to),
    ),
  );

  const receivedBy = (hop: StoredTrade, rosterId: number) =>
    Object.entries(hop.adds)
      .filter(([, roster]) => Number(roster) === rosterId)
      .map(([sleeperId]) => sleeperId);
  const received = await read(() =>
    resolveSleeperPlayers(
      admin,
      used.flatMap((u) => (u.hop ? receivedBy(u.hop, u.pick.owner) : [])),
      { throwOnError: true },
    ),
  );

  const sleeperLeagueOf = new Map(chain?.map((l) => [l.id, l.sleeperLeagueId]));

  for (const u of used) {
    const txId = u.trade.sleeperTransactionId;
    const { pick, hop } = u;
    if (!chain || !trades) {
      put(txId, pick, failed);
      continue;
    }
    if (hop) {
      if (!received) {
        put(txId, pick, failed);
        continue;
      }
      const position = trades
        .filter((t) => t.leagueRowId === hop.leagueRowId)
        .findIndex((t) => t.transactionId === hop.transactionId);
      const offset = Math.floor(position / TRANSACTIONS_PAGE_SIZE) * TRANSACTIONS_PAGE_SIZE;
      const anchor = `#tx-${hop.transactionId}`;
      put(txId, pick, {
        kind: "traded",
        tradedAt: hop.createdAt,
        href: params.onPageIds?.has(hop.transactionId)
          ? anchor
          : `${leaguePath(sleeperLeagueOf.get(hop.leagueRowId)!, "/transactions")}${
              offset > 0 ? `?offset=${offset}` : ""
            }${anchor}`,
        players: receivedBy(hop, pick.owner).map((sleeperId) => {
          const p = received[sleeperId];
          return {
            name: p?.name ?? "A player we cannot name",
            position: p?.position ?? null,
            team: p?.team ?? null,
            slug: p?.slug ?? null,
            sleeperId,
          };
        }),
        picks: hop.picks
          .filter((p) => p.owner === pick.owner)
          .map((p) => `${p.season} ${ordinal(p.round)} round pick`),
        faab: hop.waiverBudget
          .filter((b) => Number(b.receiver) === pick.owner)
          .reduce((sum, b) => sum + (Number(b.amount) || 0), 0),
      });
      continue;
    }
    if (!drafts || !selections || !drafted) {
      put(txId, pick, failed);
      continue;
    }
    const selection = selectionFor(u);
    const player = drafted.find((p) => p.id === selection?.player_id);
    if (!selection || !player) {
      put(txId, pick, { kind: "unknown", reason: "no-result" });
    } else if (selection.roster_id !== pick.owner) {
      put(txId, pick, { kind: "unknown", reason: "no-trade-record" });
    } else {
      const sleeper = (player.external_ids as Record<string, unknown> | null)?.sleeper;
      put(txId, pick, {
        kind: "drafted",
        player: {
          name:
            player.full_name ?? `${player.first_name ?? ""} ${player.last_name ?? ""}`.trim(),
          position: player.position,
          team: player.team,
          slug: player.slug,
          sleeperId: typeof sleeper === "string" ? sleeper : null,
        },
      });
    }
  }
  return out;
}
