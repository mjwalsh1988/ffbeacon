"use client";

import { useCallback, useMemo, useState } from "react";
import { MAX_COMPARE } from "@/lib/mock-draft/compare-rows";
import { teamNameOf } from "@/lib/mock-draft/room-store";
import type { PlayerEntry, PoolEntry, RoomPick, Seat } from "@/lib/mock-draft/types";

/**
 * The players the reader is comparing. It lives above the player card, so it is still there
 * when the next card opens. It is for this visit only and is never sent anywhere.
 */

export interface CompareList {
  /** In the order they were added. A player who has been drafted stays until taken out. */
  entries: PlayerEntry[];
  /** True when three players who can still be drafted are on it. */
  full: boolean;
  /**
   * Adds him, or takes him out. Adding to a full list does nothing unless a player on it
   * has been drafted, who then makes room. His name is returned so it can be said.
   */
  toggle: (entryId: string) => string | null;
  /** "Drafted by Team 7, pick 18", or null while he is available. */
  draftedWords: (entryId: string) => string | null;
}

export function useCompare(
  byId: ReadonlyMap<string, PoolEntry>,
  picks: readonly RoomPick[],
  seats: readonly Seat[],
): CompareList {
  const [ids, setIds] = useState<readonly string[]>([]);
  const taken = useMemo(() => new Set(picks.map((pick) => pick.entryId)), [picks]);

  const toggle = useCallback(
    (entryId: string) => {
      if (ids.includes(entryId)) {
        setIds(ids.filter((id) => id !== entryId));
        return null;
      }
      if (ids.length < MAX_COMPARE) {
        setIds([...ids, entryId]);
        return null;
      }
      // Room is made by the first player on the list who has been drafted.
      const gone = ids.find((id) => taken.has(id));
      if (gone === undefined) return null;
      setIds([...ids.filter((id) => id !== gone), entryId]);
      const entry = byId.get(gone);
      return entry?.kind === "player" ? entry.name : null;
    },
    [ids, taken, byId],
  );
  const draftedWords = useCallback(
    (entryId: string) => {
      const pick = picks.find((made) => made.entryId === entryId);
      return pick ? `Drafted by ${teamNameOf(seats, pick.seat)}, pick ${pick.pickNo}` : null;
    },
    [picks, seats],
  );
  return useMemo(
    () => ({
      entries: ids.flatMap((id) => {
        const entry = byId.get(id);
        return entry?.kind === "player" ? [entry] : [];
      }),
      full: ids.length >= MAX_COMPARE && ids.every((id) => !taken.has(id)),
      toggle,
      draftedWords,
    }),
    [ids, byId, taken, toggle, draftedWords],
  );
}
