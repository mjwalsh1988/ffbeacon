import { pickPrice, pricesAnyPick, type PickPricing, type PickSource } from "@/lib/pick-price";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isDefender } from "@/lib/site";
import { assessPartialGrade } from "@/lib/trade-grading/partial";
import type { Database } from "@/lib/database.types";
import type { LeagueDraftSlotIndex } from "@/lib/league-pick-slots";
import { positionFromDraftSlot, type PickPositionResolver } from "@/lib/league-pick-position";
import { placePick } from "@/lib/pick-pricing";
import type { StartupPickIndex } from "@/lib/league-startup-picks";
import { describeUnresolved } from "@/lib/startup-draft";
import { resolveSleeperPlayers } from "@/lib/sleeper-player-lookup";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

type AnySupabase =
  | SupabaseClient<Database>
  | Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>;

/**
 * Trade analyzer.
 *
 * Given a Sleeper-style trade transaction and a league context (resolved
 * format + source), compute what each team received and its value total. It
 * never names a winner: only Signal Check grades a trade (FF Beacon values), and
 * this runs for the trades it did not take, on the reader's source.
 *
 * Player values come from player_value_trends for the (format, source).
 * Draft pick values come from draft_pick_values, pick by pick: the reader's
 * source when it prices that pick, else the backup source, which the screen
 * says (lib/pick-pricing.ts). A pick neither prices has no market value.
 * Sleeper never says where in a round a traded pick lands, so it is placed from
 * the original owner's draft slot or projected finish.
 *
 * A DYNASTY STARTUP PICK IS NOT PRICED FROM THAT TABLE.
 * `draft_pick_values` holds ROOKIE pick values and only rounds 1 to 4, so a
 * startup pick read from it came back either as a rookie price (wrong by
 * thousands of points) or as nothing at all (every startup pick past round 4).
 * When the caller supplies a startup index, a startup pick is instead valued as
 * the player who was actually taken at that seat. One that cannot be resolved is
 * marked noValue with a reason, never handed back to the rookie table.
 */

export type TradePlayer = {
  /** Sleeper player id (string). */
  sleeperId: string;
  /** Our internal player_id (uuid). null when we can't resolve the player. */
  playerId: string | null;
  name: string;
  position: string | null;
  team: string | null;
  /** Numeric value in the league's resolved format from the user's source.
   * 0 when we have no value row (e.g. retired player, off-season acquisition
   * with sparse history). UI may want to call out "no value" separately. */
  value: number;
  /** True when value === 0 because we couldn't find a trend row. UI uses
   * this to draw a muted/dashed chip instead of pretending the player is
   * worth literally zero. */
  noValue: boolean;
  /**
   * True for an individual defensive player (DL, LB, DB) with no value: no
   * value source prices defenders (plan R-19). He is named and left out of the
   * totals, and the grade says so, rather than reading as worth zero.
   */
  unpriced: boolean;
  /** True when the Sleeper id matched no player row at all. */
  unresolved: boolean;
};

export type TradePick = {
  season: number;
  round: number;
  /** "early" | "mid" | "late" | "unknown". Placed from the original owner when
   * Sleeper doesn't supply it; "unknown" only on a startup pick. */
  pickPosition: "early" | "mid" | "late" | "unknown";
  /** True when pickPosition is an estimate, so no label states it as fact. */
  positionEstimated?: boolean;
  /** Sleeper roster_id of the team that owns the original draft slot
   * (used for "via Team X" labels). */
  originalRosterId: number | null;
  /** Resolved draft slot (1..N) when the season's draft is scheduled. Null
   * for future-season picks where Sleeper hasn't published slot_to_roster_id. */
  slot: number | null;
  /** "{round}.{slot padded}" label (e.g. "1.04"). Null when slot unknown. */
  pickLabel: string | null;
  /** Numeric value via the pick source (KTC). 0 when we have no row. */
  value: number;
  noValue: boolean;
  /**
   * Set when this pick belongs to a dynasty STARTUP draft, in which case its
   * value above came from the player at that seat rather than from the rookie
   * pick table. The UI renders the player so a reader can see what the pick
   * actually became.
   */
  startup?: {
    /** The player the seat produced. Null when the pick could not be resolved. */
    playerName: string | null;
    playerSleeperId: string | null;
    position: string | null;
    /** True when the player came from the ADP simulation rather than a selection. */
    simulated: boolean;
    /** Reader-facing reason, set only when the pick could not be resolved. */
    unresolvedNote: string | null;
  };
};

export type TradeSide = {
  rosterId: number;
  teamName: string;
  ownerHandle: string | null;
  players: TradePlayer[];
  picks: TradePick[];
  /** Sum of all received values (player + pick). */
  totalValue: number;
};

export type TradeAnalysis = {
  /** Two-or-more-sided breakdown of who got what. */
  sides: TradeSide[];
  /** Sum of every side's totalValue. Useful for context. */
  combinedValue: number;
  /** A side with no priced piece and a defender on it. */
  noPricedSide: boolean;
  /** A pick moved in a league that is not dynasty, where no pick has a value. */
  unvaluedPicks?: boolean;
  /** True when at least one player or pick lacked a value row. Tells the
   * UI to render a "Some values missing, analysis may be incomplete" note. */
  hasMissingValues: boolean;
  /** Defensive players left out of the totals (plan R-19). */
  partial: boolean;
  unpricedCount: number;
  /** Sleeper ids we could not match to a player. Counted apart from unpriced. */
  unresolvedCount: number;
  /** Snapshot of the inputs used so the OG image route can re-render
   * identical content without re-querying. */
  context: {
    formatSlug: string;
    formatDisplay: string;
    sourceSlug: string;
    sourceDisplay: string;
    /** Set only when a pick here was priced by another source than the values. */
    pickSourceSlug: string | null;
    pickSourceDisplay: string | null;
    /** The reader's source prices some picks, just not every one. */
    pickSourcePartial?: boolean;
  };
};

type SleeperAdds = Record<string, number | string> | null | undefined;
type SleeperPickRaw = {
  season?: number | string;
  round?: number;
  roster_id?: number;
  owner_id?: number;
  previous_owner_id?: number;
  pick_position?: string;
};

type RosterIdentity = {
  teamName: string;
  ownerHandle: string | null;
  avatarId?: string | null;
};

export type TradeAnalyzerInputs = {
  /** League row id (leagues.id uuid). */
  leagueRowId: string;
  adds: SleeperAdds;
  draftPicks: unknown;
  /** Identity map from sleeper_roster_id → display label. Sourced from
   * league_users.team_name / display_name. */
  rosterIdentities: Record<number, RosterIdentity>;
  /** Optional pre-loaded slot index. When supplied, every TradePick gets a
   * concrete slot/pickLabel for scheduled drafts; otherwise both stay null. */
  slotIndex?: LeagueDraftSlotIndex | null;
  /**
   * Places a pick from its original owner (lib/league-pick-position.ts).
   * Without it a pick with no known slot is priced mid, marked as an estimate.
   */
  pickPositions?: PickPositionResolver | null;
  /**
   * Optional startup-pick index. When supplied, a pick belonging to a dynasty
   * startup draft is valued as the player at that seat instead of from the
   * rookie pick table. Without it every pick keeps the old behavior, so callers
   * that have not been migrated are unaffected.
   */
  startupIndex?: StartupPickIndex | null;
  /**
   * When Sleeper recorded this trade, ISO. Needed only when the pick's season
   * ran BOTH a startup and a rookie draft, where the round number alone cannot
   * say which one a "2026 round 1" belongs to.
   */
  tradedAtSleeper?: string | null;
  /** Resolved league context (from lib/league-format-resolution). */
  context: {
    formatConfigId: string;
    formatSlug: string;
    formatDisplay: string;
    sourceSlug: string;
    sourceDisplay: string;
    /** Who prices a pick the value source has no value for, else null. */
    pickSourceSlug: string | null;
    pickSourceDisplay: string | null;
  };
};

export async function analyzeTrade(
  supabase: AnySupabase,
  inputs: TradeAnalyzerInputs,
): Promise<TradeAnalysis | null> {
  const {
    adds,
    draftPicks,
    rosterIdentities,
    slotIndex = null,
    pickPositions = null,
    startupIndex = null,
    tradedAtSleeper = null,
    context,
  } = inputs;
  const addEntries = parseAdds(adds);
  const pickEntries = parsePicks(draftPicks);
  const parsedTradedAt = tradedAtSleeper ? Date.parse(tradedAtSleeper) : NaN;
  const tradedAtMs = Number.isFinite(parsedTradedAt) ? parsedTradedAt : null;

  // No usable content, surface a null analysis so the UI can render a
  // simple "no players or picks" placeholder.
  if (addEntries.length === 0 && pickEntries.length === 0) return null;

  // Resolve every startup pick first. This is pure (the index is already built)
  // so it costs nothing and it tells us which extra players the value query has
  // to cover, which lets the reads below run in two waves instead of four.
  const startupByPick = new Map<
    number,
    ReturnType<StartupPickIndex["resolve"]>
  >();
  const startupPlayerIds = new Set<string>();
  if (startupIndex) {
    pickEntries.forEach((entry, i) => {
      const resolved = startupIndex.resolve({
        season: entry.season,
        round: entry.round,
        originalRosterId: entry.originalRosterId,
        tradedAtMs,
      });
      if (!resolved) return;
      startupByPick.set(i, resolved);
      if (resolved.substitution.kind === "player") {
        startupPlayerIds.add(resolved.substitution.playerId);
      }
    });
  }

  // Wave one: reads that depend on nothing but the inputs.
  const sleeperIds = Array.from(new Set(addEntries.map((e) => e.sleeperId)));
  const backupSlug =
    context.pickSourceSlug !== context.sourceSlug ? context.pickSourceSlug : null;
  const [playerMeta, startupMeta, ownPicks, backupPicks] = await Promise.all([
    // sleeper_id -> (player_id, name, position, team)
    loadPlayerMeta(supabase, sleeperIds),
    // player_id -> meta, for the players startup picks resolved into.
    loadPlayerMetaByIds(supabase, Array.from(startupPlayerIds)),
    loadPickValues(supabase, context.formatConfigId, context.sourceSlug),
    backupSlug
      ? loadPickValues(supabase, context.formatConfigId, backupSlug)
      : new Map<string, number>(),
  ]);
  // Pick by pick (lib/pick-pricing.ts): the value source, else the backup.
  const pricing: PickPricing = {
    own: Object.fromEntries(ownPicks),
    backup: Object.fromEntries(backupPicks),
    backupSource: backupSlug
      ? { slug: backupSlug, display: context.pickSourceDisplay ?? "" }
      : null,
  };
  let substitute: PickSource | null = null;

  // Wave two: values, which need the player ids wave one resolved.
  const playerIds = Array.from(
    new Set([
      ...Array.from(playerMeta.values())
        .map((p) => p.playerId)
        .filter((id): id is string => Boolean(id)),
      ...startupPlayerIds,
    ]),
  );
  const playerValues = await loadPlayerValues(
    supabase,
    playerIds,
    context.formatConfigId,
    context.sourceSlug,
  );

  // A trade made AFTER the draft can move the drafted player AND the spent pick
  // that produced him. Counting both would add one player's value twice to one
  // side. The player is the real asset, so the pick defers to him.
  //
  // Tracked PER SIDE and per player, so a pick that resolves to a player the
  // OTHER side received is still worth something, and two pick descriptors
  // landing on the same seat cannot both be paid.
  const countedPlayerBySide = new Map<number, Set<string>>();
  for (const entry of addEntries) {
    const playerId = playerMeta.get(entry.sleeperId)?.playerId;
    if (!playerId) continue;
    const seen = countedPlayerBySide.get(entry.rosterId) ?? new Set<string>();
    seen.add(playerId);
    countedPlayerBySide.set(entry.rosterId, seen);
  }

  // Group adds and picks by receiving roster.
  const sideByRoster = new Map<number, TradeSide>();
  let combinedValue = 0;
  let hasMissingValues = false;

  for (const entry of addEntries) {
    const rosterId = entry.rosterId;
    const meta = playerMeta.get(entry.sleeperId);
    const playerId = meta?.playerId ?? null;
    const value = playerId ? (playerValues.get(playerId) ?? 0) : 0;
    const noValue = value === 0;
    if (noValue) hasMissingValues = true;

    const player: TradePlayer = {
      sleeperId: entry.sleeperId,
      playerId,
      name: meta?.name ?? entry.sleeperId,
      position: meta?.position ?? null,
      team: meta?.team ?? null,
      value,
      noValue,
      unpriced: noValue && isDefender(meta?.position ?? null),
      unresolved: playerId === null,
    };

    const side = ensureSide(sideByRoster, rosterId, rosterIdentities);
    side.players.push(player);
    side.totalValue += value;
    combinedValue += value;
  }

  for (const [i, pickEntry] of pickEntries.entries()) {
    const ownerId = pickEntry.ownerId;
    if (ownerId == null) continue; // unattributed picks skip the analysis

    const startup = startupByPick.get(i) ?? null;

    const slot =
      startup?.seat ??
      (slotIndex && pickEntry.originalRosterId != null
        ? slotIndex.slotFor(pickEntry.season, pickEntry.originalRosterId)
        : null);
    const pickLabel =
      slot != null
        ? `${pickEntry.round}.${String(slot).padStart(2, "0")}`
        : null;

    let value: number;
    let noValue: boolean;
    let startupDetail: TradePick["startup"];
    let pickPosition: TradePick["pickPosition"] = pickEntry.storedPosition ?? "unknown";
    let positionEstimated = false;

    if (startup) {
      // A startup pick is worth the player at its seat. It is never priced from
      // draft_pick_values, which publishes rookie picks only.
      if (startup.substitution.kind === "player") {
        const { playerId, simulated } = startup.substitution;
        const meta = startupMeta.get(playerId) ?? null;

        // The player this pick became is already counted on THIS side, either
        // because he moved in the same trade or because an earlier pick resolved
        // to the same seat. The pick conveys nothing further. Priced at zero but
        // NOT marked noValue: this is a deliberate zero, and flagging it as a
        // missing value would put a "some values are missing" caveat on a trade
        // whose values are all present.
        const seen = countedPlayerBySide.get(ownerId) ?? new Set<string>();
        const duplicate = seen.has(playerId);
        seen.add(playerId);
        countedPlayerBySide.set(ownerId, seen);

        value = duplicate ? 0 : (playerValues.get(playerId) ?? 0);
        noValue = !duplicate && value === 0;
        startupDetail = {
          playerName: meta?.name ?? null,
          playerSleeperId: meta?.sleeperId ?? null,
          position: meta?.position ?? null,
          simulated,
          unresolvedNote: duplicate
            ? "Counted once, this player is already on this side of the trade"
            : null,
        };
      } else {
        value = 0;
        noValue = true;
        startupDetail = {
          playerName: null,
          playerSleeperId: null,
          position: null,
          simulated: false,
          unresolvedNote: describeUnresolved(startup.substitution.reason),
        };
      }
    } else {
      // A published slot is a fact; anything else is placed from the original
      // owner, the same way the finder and the calculator do it.
      const teamCount = slotIndex?.rosterToSlotBySeason.get(pickEntry.season)?.size ?? 0;
      const exact = slot != null ? positionFromDraftSlot(slot, teamCount) : null;
      const placement = exact
        ? { pickPosition: exact, positionEstimated: false }
        : placePick(
            pickEntry.storedPosition,
            pickEntry.originalRosterId != null
              ? (pickPositions?.resolve(pickEntry.originalRosterId, pickEntry.season) ?? null)
              : null,
          );
      pickPosition = placement.pickPosition;
      positionEstimated = placement.positionEstimated;
      const price = pickPrice(pricing, pickEntry.season, pickEntry.round, pickPosition);
      value = price?.value ?? 0;
      if (price?.substitute) substitute = price.substitute;
      noValue = value === 0;
      startupDetail = undefined;
    }

    if (noValue) hasMissingValues = true;

    const pick: TradePick = {
      season: pickEntry.season,
      round: pickEntry.round,
      pickPosition,
      positionEstimated,
      originalRosterId: pickEntry.originalRosterId,
      slot,
      pickLabel,
      value,
      noValue,
      ...(startupDetail ? { startup: startupDetail } : {}),
    };

    const side = ensureSide(sideByRoster, ownerId, rosterIdentities);
    side.picks.push(pick);
    side.totalValue += value;
    combinedValue += value;
  }

  const sides = Array.from(sideByRoster.values()).sort(
    (a, b) => b.totalValue - a.totalValue,
  );

  for (const side of sides) {
    side.totalValue = round2(side.totalValue);
  }
  combinedValue = round2(combinedValue);

  const grade = assessPartialGrade(
    sides.map((side) => [
      ...side.players.map((p) => ({
        noValue: p.noValue,
        position: p.position,
        resolved: !p.unresolved,
      })),
      ...side.picks.map((p) => ({ noValue: p.noValue, position: null })),
    ]),
  );

  return {
    sides,
    combinedValue,
    noPricedSide: !grade.graded,
    unvaluedPicks:
      !context.formatSlug.includes("dynasty") &&
      sides.some((side) => side.picks.some((p) => p.noValue)),
    hasMissingValues,
    partial: grade.partial,
    unpricedCount: grade.unpricedCount,
    unresolvedCount: grade.unresolvedCount,
    context: {
      formatSlug: context.formatSlug,
      formatDisplay: context.formatDisplay,
      sourceSlug: context.sourceSlug,
      sourceDisplay: context.sourceDisplay,
      pickSourceSlug: substitute?.slug ?? null,
      pickSourceDisplay: substitute?.display ?? null,
      ...(substitute ? { pickSourcePartial: pricesAnyPick(pricing) } : {}),
    },
  };
}

function ensureSide(
  map: Map<number, TradeSide>,
  rosterId: number,
  identities: Record<number, RosterIdentity>,
): TradeSide {
  const existing = map.get(rosterId);
  if (existing) return existing;
  const id = identities[rosterId];
  const side: TradeSide = {
    rosterId,
    teamName: id?.teamName ?? `Team ${rosterId}`,
    ownerHandle: id?.ownerHandle ?? null,
    players: [],
    picks: [],
    totalValue: 0,
  };
  map.set(rosterId, side);
  return side;
}

function parseAdds(adds: SleeperAdds): Array<{ sleeperId: string; rosterId: number }> {
  if (!adds || typeof adds !== "object") return [];
  const out: Array<{ sleeperId: string; rosterId: number }> = [];
  for (const [sleeperId, rosterIdVal] of Object.entries(adds)) {
    const rosterId =
      typeof rosterIdVal === "number"
        ? rosterIdVal
        : typeof rosterIdVal === "string"
          ? Number.parseInt(rosterIdVal, 10)
          : NaN;
    if (Number.isNaN(rosterId)) continue;
    if (!sleeperId || sleeperId === "0") continue;
    out.push({ sleeperId, rosterId });
  }
  return out;
}

function parsePicks(input: unknown): Array<{
  season: number;
  round: number;
  storedPosition: "early" | "mid" | "late" | null;
  ownerId: number | null;
  originalRosterId: number | null;
}> {
  const arr = normalizePickArray(input);
  const out: Array<{
    season: number;
    round: number;
    storedPosition: "early" | "mid" | "late" | null;
    ownerId: number | null;
    originalRosterId: number | null;
  }> = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== "object") continue;
    const p = raw as SleeperPickRaw;
    const season = typeof p.season === "number" ? p.season : Number.parseInt(String(p.season ?? ""), 10);
    const round = typeof p.round === "number" ? p.round : NaN;
    if (!Number.isFinite(season) || !Number.isFinite(round)) continue;
    const storedPosition = parsePickPosition(p.pick_position);
    const ownerId = typeof p.owner_id === "number" ? p.owner_id : null;
    const originalRosterId =
      typeof p.roster_id === "number"
        ? p.roster_id
        : typeof p.previous_owner_id === "number"
          ? p.previous_owner_id
          : null;
    out.push({ season, round, storedPosition, ownerId, originalRosterId });
  }
  return out;
}

function normalizePickArray(input: unknown): unknown[] {
  if (input == null) return [];
  if (Array.isArray(input)) return input;
  if (typeof input === "object") return Object.values(input as Record<string, unknown>);
  if (typeof input === "string") {
    try {
      const parsed = JSON.parse(input);
      return Array.isArray(parsed) ? parsed : Object.values(parsed ?? {});
    } catch {
      return [];
    }
  }
  return [];
}

/** Null when Sleeper did not say, which is every stored traded pick. */
function parsePickPosition(raw: string | undefined): "early" | "mid" | "late" | null {
  if (raw === "early" || raw === "mid" || raw === "late") return raw;
  return null;
}

function pickKey(season: number, round: number, pos: string): string {
  return `${season}|${round}|${pos}`;
}

async function loadPlayerMeta(
  supabase: AnySupabase,
  sleeperIds: string[],
): Promise<
  Map<
    string,
    {
      playerId: string | null;
      name: string;
      position: string | null;
      team: string | null;
    }
  >
> {
  const out = new Map<
    string,
    { playerId: string | null; name: string; position: string | null; team: string | null }
  >();
  if (sleeperIds.length === 0) return out;

  // A thin adapter over the shared lookup. This had its own copy, and the copy
  // put the indexed `external_ids->>sleeper` predicate and an unindexable
  // `slug.like.*-<id>` in the same `or()`, which makes the whole filter
  // unindexable and scans `players` end to end, once per set of transaction
  // rows (site-speed-audit-and-plan.md, 4.1). The helper also carries the id
  // safety filter this function used to do for itself.
  const lookup = await resolveSleeperPlayers(supabase, sleeperIds, { throwOnError: true });
  for (const [sid, p] of Object.entries(lookup)) {
    out.set(sid, {
      playerId: p.id,
      name: p.name,
      position: p.position,
      team: p.team,
    });
  }

  // Anything still unresolved becomes a placeholder so the UI can render
  // the sleeper id rather than throwing.
  for (const sid of sleeperIds) {
    if (!out.has(sid)) {
      out.set(sid, { playerId: null, name: sid, position: null, team: null });
    }
  }
  return out;
}

/**
 * Player meta keyed by FF Beacon player id.
 *
 * Startup picks arrive already resolved to a player id (draft_selections stores
 * the uuid), so they need the reverse of loadPlayerMeta's sleeper-id lookup.
 *
 * `.in()` is NOT parameterized: PostgREST builds a quoted list and does not
 * escape an embedded quote. It is safe here only because the ids are uuids read
 * from `draft_selections.player_id`, a typed uuid column with a foreign key to
 * `players`. A caller passing anything looser would need the same filtering
 * loadPlayerMeta applies to sleeper ids.
 */
async function loadPlayerMetaByIds(
  supabase: AnySupabase,
  playerIds: string[],
): Promise<
  Map<string, { name: string; position: string | null; team: string | null; sleeperId: string | null }>
> {
  const out = new Map<
    string,
    { name: string; position: string | null; team: string | null; sleeperId: string | null }
  >();
  if (playerIds.length === 0) return out;
  const CHUNK = 200;
  for (let i = 0; i < playerIds.length; i += CHUNK) {
    const chunk = playerIds.slice(i, i + CHUNK);
    const { data, error } = await (supabase as SupabaseClient<Database>)
      .from("players")
      .select("id, full_name, first_name, last_name, position, team, external_ids")
      .in("id", chunk);
    if (error) throw new Error(`players read: ${error.message}`);
    for (const row of data ?? []) {
      const ext = (row.external_ids as Record<string, unknown>) ?? {};
      const rawSleeper = ext.sleeper;
      out.set(row.id, {
        name:
          row.full_name ?? (`${row.first_name ?? ""} ${row.last_name ?? ""}`.trim() || "Unknown player"),
        position: row.position ?? null,
        team: row.team ?? null,
        sleeperId:
          typeof rawSleeper === "string" || typeof rawSleeper === "number"
            ? String(rawSleeper)
            : null,
      });
    }
  }
  return out;
}

async function loadPlayerValues(
  supabase: AnySupabase,
  playerIds: string[],
  formatConfigId: string,
  source: string,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (playerIds.length === 0) return map;
  const CHUNK = 300;
  for (let i = 0; i < playerIds.length; i += CHUNK) {
    const chunk = playerIds.slice(i, i + CHUNK);
    const { data, error } = await (supabase as SupabaseClient<Database>)
      .from("player_value_trends")
      .select("player_id, current_value")
      .eq("format_config_id", formatConfigId)
      .eq("source", source)
      .in("player_id", chunk);
    // A failed read is not "no market value".
    if (error) throw new Error(`player_value_trends read: ${error.message}`);
    for (const row of data ?? []) {
      map.set(row.player_id, Number(row.current_value));
    }
  }
  return map;
}

async function loadPickValues(
  supabase: AnySupabase,
  formatConfigId: string,
  source: string,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  // A failed read throws. An empty map would read as "this source prices no
  // picks", and the backup would price them all under a false notice.
  const rows = await loadLatestPickSnapshots(supabase as SupabaseClient<Database>, {
    formatConfigId,
    source,
  });
  for (const row of rows) {
    const key = pickKey(Number(row.season), Number(row.round), String(row.pick_position));
    if (!map.has(key)) map.set(key, Number(row.value));
  }
  return map;
}

export type PickSnapshotRow = {
  season: number;
  round: number;
  pick_position: string;
  value: number;
  captured_at: string;
};

/**
 * How far back from a source's newest pick snapshot the read reaches. The
 * sync writes every pick daily, so only the newest row per key is used; the
 * window rides out a skipped key without reading the whole diary.
 */
export const PICK_SNAPSHOT_WINDOW_DAYS = 14;

/**
 * draft_pick_values rows for one (format, source), newest first, from the
 * newest snapshot back PICK_SNAPSHOT_WINDOW_DAYS. The table is a daily diary
 * (about 36 rows a day per pair), so an unpaged read of the whole history
 * returned only the newest 1000 rows. Anchored on the newest captured_at
 * rather than on now, so a stalled sync still prices every pick. Paged, and
 * throws on a failed read.
 */
export async function loadLatestPickSnapshots(
  supabase: SupabaseClient<Database>,
  opts: { formatConfigId: string; source: string; seasons?: number[]; rounds?: number[] },
): Promise<PickSnapshotRow[]> {
  let anchor = supabase
    .from("draft_pick_values")
    .select("captured_at")
    .eq("format_config_id", opts.formatConfigId)
    .eq("source", opts.source);
  if (opts.seasons) anchor = anchor.in("season", opts.seasons);
  if (opts.rounds) anchor = anchor.in("round", opts.rounds);
  const { data: newest, error } = await anchor
    .order("captured_at", { ascending: false })
    .limit(1);
  if (error) throw new Error(`draft_pick_values newest snapshot: ${error.message}`);
  const newestAt = newest?.[0]?.captured_at;
  if (!newestAt) return [];
  const since = new Date(
    new Date(newestAt).getTime() - PICK_SNAPSHOT_WINDOW_DAYS * 86_400_000,
  ).toISOString();
  const rows = await fetchAllRows(
    `draft_pick_values ${opts.source}/${opts.formatConfigId}`,
    (from, to) => {
      let q = supabase
        .from("draft_pick_values")
        .select("season, round, pick_position, value, captured_at")
        .eq("format_config_id", opts.formatConfigId)
        .eq("source", opts.source)
        .gte("captured_at", since);
      if (opts.seasons) q = q.in("season", opts.seasons);
      if (opts.rounds) q = q.in("round", opts.rounds);
      return q
        .order("captured_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to);
    },
  );
  return rows as PickSnapshotRow[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
