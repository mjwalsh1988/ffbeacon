/**
 * Reading a past week's saved board (migration 0412). The writer is
 * ./save-boards.ts.
 *
 * A saved board is the record of how the week's wire stood on `savedAt`, so
 * its figures are shown as stored. Only what depends on today changes: the
 * live week, and each row's sentence, which is rewritten in the past tense.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { buildReason } from "./reasons";
import type { WaiverBoard } from "./types";

export type BoardKey = {
  season: number;
  week: number;
  formatConfigId: string;
  source: string;
};

/**
 * Stored inside each saved board. Raise it when WaiverBoard changes in a way a
 * stored copy cannot be rendered with: the first save of a week is kept for
 * good, and a copy of an unknown version is treated as no copy.
 */
export const BOARD_SHAPE_VERSION = 1;

/** The table is not in the generated types yet. */
export function boardTable(supabase: SupabaseClient<Database>) {
  return (supabase as unknown as SupabaseClient).from("waiver_wire_boards");
}

type StoredBoard = WaiverBoard & { shapeVersion?: number };

export function restoreSavedBoard(
  board: WaiverBoard,
  currentWeek: number,
  savedAt: string,
): WaiverBoard {
  return {
    ...board,
    currentWeek,
    savedAt,
    rows: board.rows.map((row) => ({
      ...row,
      reason: buildReason({
        position: row.position,
        opportunity: row.opportunity,
        rosterRate: row.rosterRate,
        projectedPoints: row.projection?.points ?? null,
        pointsAboveReplacement: row.pointsAboveReplacement,
        opponent: row.opponent,
        isPast: true,
      }),
    })),
  };
}

/** `failed` keeps a read that did not work apart from a week with no copy. */
export type SavedBoardRead = { board: WaiverBoard | null; failed: boolean };

/**
 * The saved board. With none to show, the page rebuilds the week and says that
 * it uses today's rosters and rankings, so a rebuild is never presented as the
 * record.
 */
export async function readSavedBoard(
  supabase: SupabaseClient<Database>,
  key: BoardKey,
  currentWeek: number,
): Promise<SavedBoardRead> {
  const none = { board: null, failed: false };
  try {
    const { data, error } = await boardTable(supabase)
      .select("board, saved_at")
      .eq("season", key.season)
      .eq("week", key.week)
      .eq("format_config_id", key.formatConfigId)
      .eq("source", key.source)
      .limit(1);
    if (error) {
      // Before migration 0412 there is no table, so there is no copy either.
      if (error.code === "PGRST205" || error.code === "42P01") return none;
      throw new Error(error.message);
    }
    const row = (data as { board: StoredBoard; saved_at: string }[] | null)?.[0];
    if (row?.board?.shapeVersion !== BOARD_SHAPE_VERSION) return none;
    return { board: restoreSavedBoard(row.board, currentWeek, row.saved_at), failed: false };
  } catch (error) {
    console.warn("[waiver-wire] saved board read failed", error);
    return { board: null, failed: true };
  }
}
