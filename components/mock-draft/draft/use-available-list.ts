"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  filterPool,
  orderPool,
  poolFilters,
  type ImportedBoard,
  type PoolFilter,
  type PoolViewRow,
} from "@/lib/mock-draft/orderings";
import { countRookiePicks } from "@/lib/mock-draft/rookie-picks";
import type { LineupSlots, OrderingSelection, PoolEntry, RoomPick } from "@/lib/mock-draft/types";
import { useRoomAnnouncer } from "../room-announcer";

/**
 * The available list: the member's order, the filter, the search and how many
 * rows show (design spec 6.3 and 6.4). The Draft view and the tray share it.
 */

export const FIRST_ROWS = 10;
export const MORE_ROWS = 25;
const SEARCH_SPEAK_MS = 400;

/** Null when every player on the board in use is in this room's pool. */
export function skippedBoardLine(count: number, boardName: string | null): string | null {
  if (count <= 0) return null;
  const who = count === 1 ? "1 player" : `${count} players`;
  return `${who} on ${boardName ?? "your board"} ${count === 1 ? "is" : "are"} not in this draft.`;
}

const FILTER_NOUNS: Record<PoolFilter, [string, string]> = {
  ALL: ["player", "players"],
  QB: ["quarterback", "quarterbacks"],
  RB: ["running back", "running backs"],
  WR: ["wide receiver", "wide receivers"],
  TE: ["tight end", "tight ends"],
  K: ["kicker", "kickers"],
  DEF: ["defense", "defenses"],
  ROOKIES: ["rookie", "rookies"],
  ROOKIE_PICKS: ["rookie pick", "rookie picks"],
};

export interface AvailableListInput {
  entries: readonly PoolEntry[];
  picks: readonly RoomPick[];
  teams: number;
  lineup: LineupSlots;
  rookiePicks: boolean;
  choice: OrderingSelection;
  board?: ImportedBoard | null;
  formatRanks?: ReadonlyMap<string, number> | null;
  /** Show only these entries. Left alone once none of them is on the board. */
  only?: ReadonlySet<string> | null;
}

const matchingRows = (
  rows: readonly PoolViewRow[],
  by: { search: string; filter: PoolFilter },
  only: ReadonlySet<string> | null,
) => {
  const found = filterPool(rows, { search: by.search, filter: by.filter });
  return only ? found.filter((row) => only.has(row.entry.entryId)) : found;
};

export function useAvailableList({
  entries,
  picks,
  teams,
  lineup,
  rookiePicks,
  choice,
  board,
  formatRanks,
  only: asked = null,
}: AvailableListInput) {
  const announcer = useRoomAnnouncer();
  const [search, setSearchText] = useState("");
  const [filter, setFilterChip] = useState<PoolFilter>("ALL");
  const [limit, setLimit] = useState(FIRST_ROWS);

  const { rows, fallback, skippedBoardPlayers } = useMemo(() => {
    const takenEntryIds = new Set<string>();
    for (const pick of picks) if (pick.kind === "player") takenEntryIds.add(pick.entryId);
    return orderPool(entries, choice, {
      teams,
      takenEntryIds,
      rookiePicksTaken: countRookiePicks(picks),
      board,
      formatRanks,
    });
  }, [entries, picks, teams, choice, board, formatRanks]);

  const only = useMemo(
    () => (asked && rows.some((row) => asked.has(row.entry.entryId)) ? asked : null),
    [asked, rows],
  );
  const matching = useMemo(() => matchingRows(rows, { search, filter }, only), [rows, search, filter, only]);
  const shown = useMemo<PoolViewRow[]>(() => matching.slice(0, limit), [matching, limit]);

  const statSeason = useMemo(() => {
    let season: number | null = null;
    for (const entry of entries) {
      const own = entry.kind === "player" ? (entry.stats?.season ?? null) : null;
      if (own !== null && (season === null || own > season)) season = own;
    }
    return season;
  }, [entries]);

  const latest = useRef({ rows, search, filter, only });
  latest.current = { rows, search, filter, only };
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopTimer = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => stopTimer, [stopTimer]);

  /** How many rows show with this search, filter or set in place of the one in use. */
  const count = useCallback((change: Partial<{ search: string; filter: PoolFilter; only: ReadonlySet<string> | null }>) => {
    const now = { ...latest.current, ...change };
    return matchingRows(now.rows, now, now.only).length;
  }, []);

  const setSearch = (value: string) => {
    setSearchText(value);
    setLimit(FIRST_ROWS);
    stopTimer();
    timer.current = setTimeout(() => {
      const found = count({ search: value });
      announcer.polite(
        found === 0 ? "No players match." : `${found} ${found === 1 ? "player matches" : "players match"}.`,
      );
    }, SEARCH_SPEAK_MS);
  };

  // The same function on each render, so the strip over the list is not drawn again.
  const setFilter = useCallback(
    (next: PoolFilter) => {
      setFilterChip(next);
      setLimit(FIRST_ROWS);
      const found = count({ filter: next });
      announcer.polite(`Showing ${found} ${FILTER_NOUNS[next][found === 1 ? 0 : 1]}.`);
    },
    [announcer, count],
  );

  const showMore = () => {
    const next = Math.min(limit + MORE_ROWS, matching.length);
    setLimit(limit + MORE_ROWS);
    announcer.polite(`Showing ${next} of ${matching.length}.`);
  };

  const clear = () => {
    stopTimer();
    setSearchText("");
    setFilterChip("ALL");
    setLimit(FIRST_ROWS);
  };

  return {
    /** Every remaining row in the member's order, ignoring filter and search. */
    rows,
    /** The first rows that match, as shown. */
    shown,
    total: matching.length,
    /** Every row that matches, shown or not. */
    matching,
    /** The set in use. Null when it was not asked for, or all of it has been drafted. */
    only,
    count,
    fallback,
    /** Players on the board in use who are not in this room. */
    skippedBoardPlayers,
    statSeason,
    filters: poolFilters(lineup, rookiePicks),
    filter,
    search,
    setSearch,
    setFilter,
    showMore,
    clear,
  };
}

export type AvailableList = ReturnType<typeof useAvailableList>;
