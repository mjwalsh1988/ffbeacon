/**
 * A member's own view of the mock draft list (plan section 10).
 *
 * Owns the orderings (FF Beacon rankings, Sleeper ADP, A to Z, an imported
 * ranking board), where the remaining rookie picks sit in each, the list filters
 * and the queue. It never changes what others see or how the computer drafts.
 * Pure and safe in the browser: no database, no React, no fetch, no clock.
 *
 * The Order number is a player's place among all the players in the pool under
 * the chosen order. Rookie picks are not counted, and it does not move when
 * others are drafted, so gaps appear. A rookie pick row has an approximate place
 * instead, for an "about Nth" label. Taken entries are dropped after numbering:
 * players by entry id, rookie picks by how many are taken.
 *
 * orderPool keeps every remaining rookie pick. Show its rows through filterPool,
 * which lists only the next one outside the "Rookie picks" chip.
 */

import { searchKey } from "@/lib/draft-tracker/order";
import { tierRanges } from "@/lib/ranking-boards";

import { remainingRookiePicks, rookiePickLabel } from "./rookie-picks";
import {
  poolEntryKey,
  type LineupSlots,
  type OrderingSelection,
  type PlayerEntry,
  type PoolEntry,
  type RookiePickEntry,
} from "./types";

/** A ranking board as copied into a member's view of one room. */
export interface ImportedBoard {
  /** players.id, in board order. */
  playerIds: readonly string[];
  /** Board ranks (from 1) after which a tier line is drawn. */
  tierBreaks: readonly number[];
}

export interface OrderingContext {
  teams: number;
  /** Entry ids of drafted players. */
  takenEntryIds?: ReadonlySet<string>;
  /** How many rookie picks have been drafted. */
  rookiePicksTaken?: number;
  /** Needed for my_board and staff_board. Without it see OrderedPool.fallback. */
  board?: ImportedBoard | null;
  /**
   * Ranks by players.id, needed when "values" names a format (a null format is
   * the room's own, and this is ignored). Players missing from it follow in the room's FF Beacon order.
   */
  formatRanks?: ReadonlyMap<string, number> | null;
}

export interface PoolViewRow {
  /** Unique within the list. */
  key: string;
  entry: PoolEntry;
  /** The player's name, or the rookie pick's number ("2027 1.01"). */
  name: string;
  /** The "Order" column. Null on a rookie pick row. */
  order: number | null;
  /**
   * A rookie pick's "about Nth overall" figure: one more than the players ahead
   * of it in the chosen order (in FF Beacon order for A to Z). Null on a player
   * row, and on a pick with no market value.
   */
  approxPlace: number | null;
  /** The imported board's tier, from 1. Null off the board and in other orders. */
  boardTier: number | null;
  /** False only for a rookie pick that is not the next one on offer. */
  draftable: boolean;
}

/** Why the list is in the room's FF Beacon order instead of the one chosen. */
export type OrderingFallback = "board_missing" | "format_ranks_missing";

export interface OrderedPool {
  rows: PoolViewRow[];
  /** Board players who are not in this room's pool (plan 10.3). */
  skippedBoardPlayers: number;
  /** Null when the chosen order was applied. Say it in words otherwise. */
  fallback: OrderingFallback | null;
}

/** Where rookie picks are filed in A to Z. */
const ROOKIE_PICKS_SORT_KEY = "rookie pick";

/** Plain comparison, not localeCompare, so server and browser agree. */
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** FF Beacon order: overall rank, then name. Value is never a sort key. */
function compareRank(a: PlayerEntry, b: PlayerEntry): number {
  return a.overallRank - b.overallRank || compareText(a.sortName, b.sortName);
}

/** Ascending, with a missing key after every present one, in FF Beacon order. */
function sortByKey(players: readonly PlayerEntry[], keyOf: (p: PlayerEntry) => number | null): PlayerEntry[] {
  return [...players].sort((a, b) => {
    const av = keyOf(a);
    const bv = keyOf(b);
    if (av === null || bv === null) {
      if (av !== bv) return av === null ? 1 : -1;
      return compareRank(a, b);
    }
    return av - bv || compareRank(a, b);
  });
}

interface Item {
  entry: PoolEntry;
  boardTier: number | null;
}

/**
 * The number of players ahead of the slot that leaves the fewest out of place:
 * players ahead worth less than the pick, plus players behind worth as much or
 * more. Equal totals take the earliest slot. Players with no value count on
 * neither side.
 */
function bestSlot(players: readonly PlayerEntry[], pickValue: number): number {
  let misplaced = players.filter((p) => p.value !== null && p.value >= pickValue).length;
  let fewest = misplaced;
  let slot = 0;
  players.forEach(({ value }, index) => {
    if (value !== null) misplaced += value >= pickValue ? -1 : 1;
    if (misplaced < fewest) {
      fewest = misplaced;
      slot = index + 1;
    }
  });
  return slot;
}

/**
 * Where each rookie pick goes, as the number of players ahead of it. Picks never
 * pass each other. A pick with no value follows the previous pick.
 */
function rookiePickSlots(players: readonly PlayerEntry[], picks: readonly RookiePickEntry[]): number[] {
  const own = picks.map(({ estimatedValue }) =>
    estimatedValue === null ? null : bestSlot(players, estimatedValue),
  );
  // Picks ahead of the first valued one have no pick to follow, so they sit with
  // it. With no values at all they go to the end.
  let previous = own.find((slot) => slot !== null) ?? players.length;
  return own.map((slot) => {
    previous = Math.max(previous, slot ?? previous);
    return previous;
  });
}

function mergeRookiePicks(
  players: readonly (Item & { entry: PlayerEntry })[],
  picks: readonly RookiePickEntry[],
): Item[] {
  const slots = rookiePickSlots(
    players.map((item) => item.entry),
    picks,
  );
  const out: Item[] = [];
  let next = 0;
  for (let ahead = 0; ahead <= players.length; ahead += 1) {
    for (; next < picks.length && slots[next] === ahead; next += 1) {
      // A pick takes the tier around it, so it never draws a tier line itself.
      const neighbor = players[ahead - 1] ?? players[ahead];
      out.push({ entry: picks[next], boardTier: neighbor?.boardTier ?? null });
    }
    if (ahead < players.length) out.push(players[ahead]);
  }
  return out;
}

function orderByBoard(
  players: readonly PlayerEntry[],
  board: ImportedBoard,
): { items: (Item & { entry: PlayerEntry })[]; skipped: number } {
  const byId = new Map(players.map((p) => [p.playerId, p]));
  const ids = [...new Set(board.playerIds)];
  const tiers = tierRanges(board.tierBreaks, ids.length);
  const items: (Item & { entry: PlayerEntry })[] = [];
  let skipped = 0;
  ids.forEach((id, index) => {
    const entry = byId.get(id);
    if (!entry) {
      skipped += 1;
      return;
    }
    const rank = index + 1;
    const range = tiers.find((t) => rank >= t.start && rank <= t.end);
    items.push({ entry, boardTier: range?.tier ?? null });
    byId.delete(id);
  });
  const rest = [...byId.values()].sort(compareRank);
  items.push(...rest.map((entry) => ({ entry, boardTier: null })));
  return { items, skipped };
}

function orderByName(players: readonly PlayerEntry[], picks: readonly RookiePickEntry[]): Item[] {
  // Each search key is built once, not on every comparison.
  const sorted = players
    .map((entry) => ({ entry, key: searchKey(entry.sortName) }))
    .sort((a, b) => compareText(a.key, b.key) || compareRank(a.entry, b.entry));
  const found = sorted.findIndex(({ key }) => compareText(key, ROOKIE_PICKS_SORT_KEY) > 0);
  const at = found === -1 ? sorted.length : found;
  const names: PoolEntry[] = sorted.map(({ entry }) => entry);
  const entries = [...names.slice(0, at), ...picks, ...names.slice(at)];
  return entries.map((entry) => ({ entry, boardTier: null }));
}

/** Each pick's "about Nth" figure, from the list the picks were merged into. */
function placesInList(items: readonly Item[]): Map<PoolEntry, number> {
  const places = new Map<PoolEntry, number>();
  let ahead = 0;
  for (const { entry } of items) {
    if (entry.kind === "player") ahead += 1;
    else places.set(entry, ahead + 1);
  }
  return places;
}

/** The list in the member's chosen order, without what has been drafted. */
export function orderPool(
  entries: readonly PoolEntry[],
  choice: OrderingSelection,
  context: OrderingContext,
): OrderedPool {
  const players = entries.filter((e) => e.kind === "player");
  const picks = remainingRookiePicks(entries, 0, context.teams);
  const wantsBoard = choice.id === "my_board" || choice.id === "staff_board";
  const board = wantsBoard ? context.board : null;
  const wantsRanks = choice.id === "values" && choice.formatSlug !== null;
  const ranks = wantsRanks && context.formatRanks?.size ? context.formatRanks : null;
  const fallback: OrderingFallback | null =
    wantsBoard && !board ? "board_missing" : wantsRanks && !ranks ? "format_ranks_missing" : null;

  let items: Item[];
  let places: Map<PoolEntry, number>;
  let skippedBoardPlayers = 0;
  if (choice.id === "name") {
    items = orderByName(players, picks);
    // Alphabetical neighbors say nothing about where a pick ranks.
    const ranked = [...players].sort(compareRank).map((entry) => ({ entry, boardTier: null }));
    places = placesInList(mergeRookiePicks(ranked, picks));
  } else {
    let ordered: (Item & { entry: PlayerEntry })[];
    if (board) {
      const result = orderByBoard(players, board);
      ordered = result.items;
      skippedBoardPlayers = result.skipped;
    } else {
      const sorted =
        choice.id === "adp"
          ? sortByKey(players, (p) => p.adp)
          : ranks
            ? sortByKey(players, (p) => ranks.get(p.playerId) ?? null)
            : [...players].sort(compareRank);
      ordered = sorted.map((entry) => ({ entry, boardTier: null }));
    }
    items = mergeRookiePicks(ordered, picks);
    places = placesInList(items);
  }

  const remaining = remainingRookiePicks(entries, context.rookiePicksTaken ?? 0, context.teams);
  const onOffer = new Set(remaining.map(poolEntryKey));
  const nextPick = remaining.length > 0 ? poolEntryKey(remaining[0]) : null;

  const rows: PoolViewRow[] = [];
  let playerPlace = 0;
  for (const { entry, boardTier } of items) {
    const key = poolEntryKey(entry);
    const isPick = entry.kind === "rookie_pick";
    // Counted before taken players are dropped, so the numbers never move.
    if (!isPick) playerPlace += 1;
    if (isPick ? !onOffer.has(key) : context.takenEntryIds?.has(entry.entryId)) continue;
    rows.push({
      key,
      entry,
      name: entry.kind === "player" ? entry.name : rookiePickLabel(entry.classYear, entry),
      order: isPick ? null : playerPlace,
      approxPlace: isPick && entry.estimatedValue !== null ? (places.get(entry) ?? null) : null,
      boardTier,
      draftable: !isPick || key === nextPick,
    });
  }
  return { rows, skippedBoardPlayers, fallback };
}

// ---------------------------------------------------------------------------
// Filters and search (plan 10.5)
// ---------------------------------------------------------------------------

export type PoolFilter = "ALL" | "QB" | "RB" | "WR" | "TE" | "K" | "DEF" | "ROOKIE_PICKS" | "ROOKIES";

/** The chips a room offers, in order. */
export function poolFilters(lineup: LineupSlots, rookiePicks: boolean): PoolFilter[] {
  const chips: PoolFilter[] = ["ALL", "QB", "RB", "WR", "TE"];
  if (lineup.K > 0) chips.push("K");
  if (lineup.DEF > 0) chips.push("DEF");
  if (rookiePicks) chips.push("ROOKIE_PICKS");
  chips.push("ROOKIES");
  return chips;
}

function matchesFilter(entry: PoolEntry, filter: PoolFilter): boolean {
  if (filter === "ALL") return true;
  if (filter === "ROOKIE_PICKS") return entry.kind === "rookie_pick";
  if (entry.kind !== "player") return false;
  return filter === "ROOKIES" ? entry.isRookie : entry.position === filter;
}

/** What typed text is matched against. A pick also answers to "rookie pick". */
function searchTexts({ entry, name }: PoolViewRow): string[] {
  if (entry.kind === "player") return [name];
  return [name, name.replace(" ", " rookie pick ")];
}

/**
 * Narrows the rows by chip and typed name, ignoring case and accents. Only the
 * "Rookie picks" chip lists the picks that cannot be drafted yet.
 */
export function filterPool(
  rows: readonly PoolViewRow[],
  options: { search?: string; filter?: PoolFilter },
): PoolViewRow[] {
  const term = searchKey(options.search?.trim() ?? "");
  const filter = options.filter ?? "ALL";
  // Picks are in pick order in every ordering, so the picks chip needs no sort.
  return rows.filter(
    (row) =>
      (row.draftable || filter === "ROOKIE_PICKS") &&
      matchesFilter(row.entry, filter) &&
      (!term || searchTexts(row).some((text) => searchKey(text).includes(term))),
  );
}

// ---------------------------------------------------------------------------
// Queue (plan 10.2). A queue is a list of entry ids. The rookie pick id means
// "the next rookie pick", so it can be queued once.
// ---------------------------------------------------------------------------

export function addToQueue(queue: readonly string[], entryId: string): string[] {
  return queue.includes(entryId) ? [...queue] : [...queue, entryId];
}

export function removeFromQueue(queue: readonly string[], entryId: string): string[] {
  return queue.filter((id) => id !== entryId);
}

function moveInQueue(queue: readonly string[], entryId: string, step: -1 | 1): string[] {
  const out = [...queue];
  const from = out.indexOf(entryId);
  const to = from + step;
  if (from === -1 || to < 0 || to >= out.length) return out;
  [out[from], out[to]] = [out[to], out[from]];
  return out;
}

export function moveUpInQueue(queue: readonly string[], entryId: string): string[] {
  return moveInQueue(queue, entryId, -1);
}

export function moveDownInQueue(queue: readonly string[], entryId: string): string[] {
  return moveInQueue(queue, entryId, 1);
}
